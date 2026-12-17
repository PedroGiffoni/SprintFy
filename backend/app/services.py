import re
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from fastapi import HTTPException
from sqlalchemy import select
from .audit_trail import notify_task_watchers, record_task_changes
from .models import (
    Task,
    Board,
    BoardMember,
    Supplier,
    Rate,
    Assignment,
    Sprint,
    SprintTask,
    SchemaVersion,
    Audit,
    Approval,
    User,
    Attachment,
    KanbanColumn,
    TaskRelease,
    TaskComponent,
    TaskDependency,
    WorkflowTransition,
    Hours,
)
from .security import active_internal_user, allowed, supplier_for
from .workflows import apply_transition_actions, conditions_match, transition_policy

STATUSES = ["backlog", "backlog_sprint", "todo", "production", "review", "done"]
_SPRINT_LABEL_NUM_RE = re.compile(r"^\s*sprint\s*[-#:]?\s*0*(\d+)\b", re.IGNORECASE)


def extract_sprint_number(text: str | None) -> str | None:
    match = _SPRINT_LABEL_NUM_RE.match(str(text or ""))
    return match.group(1) if match else None


def sprint_matches_label(sprint_name: str | None, label_text: str | None) -> bool:
    s = (sprint_name or "").strip()
    l = (label_text or "").strip()
    if not s or not l:
        return False
    if s.casefold() == l.casefold():
        return True
    sn = extract_sprint_number(s)
    ln = extract_sprint_number(l)
    return bool(sn and ln and sn == ln)


def resolve_sprint_ids_from_labels(db, labels) -> list[int]:
    texts = []
    for lbl in labels or []:
        text = lbl.get("text") if isinstance(lbl, dict) else getattr(lbl, "text", None)
        if isinstance(text, str) and text.strip():
            texts.append(text.strip())
    if not texts:
        return []
    sprints = list(
        db.scalars(
            select(Sprint)
            .execution_options(skip_board_scope=True)
            .where(Sprint.archived.is_(False))
            .order_by(Sprint.starts, Sprint.id)
        )
    )
    matched: list[int] = []
    for sprint in sprints:
        if any(sprint_matches_label(sprint.name, text) for text in texts):
            if sprint.id not in matched:
                matched.append(sprint.id)
    return matched


def fail(message, status=422, code="BUSINESS_RULE"):
    raise HTTPException(status, {"code": code, "message": message})


def audit(db, actor, entity, identity, action, *, timestamp=None, **details):
    details["actor_name"] = actor.username
    audit_row = Audit(
        board_id=identity if entity == "board" else db.info.get("board_id"),
        actor_id=actor.id,
        entity=entity,
        entity_id=identity,
        action=action,
        details=details,
        **({"created_at": timestamp} if timestamp else {}),
    )
    db.add(audit_row)
    record_task_changes(db, audit_row, entity, action, details)
    if entity == "task":
        notify_task_watchers(db, actor, identity, action, timestamp)


def blocking_path_exists(db, start_task_id: int, target_task_id: int) -> bool:
    """Return whether a directed `blocks` path already connects two tasks."""
    if start_task_id == target_task_id:
        return True
    edges = db.execute(
        select(TaskDependency.source_task_id, TaskDependency.target_task_id).where(
            TaskDependency.link_type == "blocks"
        )
    ).all()
    graph = {}
    for source_id, target_id in edges:
        graph.setdefault(source_id, []).append(target_id)
    pending = [start_task_id]
    visited = set()
    while pending:
        current = pending.pop()
        if current in visited:
            continue
        visited.add(current)
        for neighbor in graph.get(current, ()):
            if neighbor == target_task_id:
                return True
            if neighbor not in visited:
                pending.append(neighbor)
    return False


def version(row, expected):
    if row.version != expected:
        fail(
            "Registro alterado por outra sessão. Atualize e tente novamente.",
            409,
            "CONFLICT",
        )


def get_column(db, key):
    return db.scalar(select(KanbanColumn).where(KanbanColumn.key == key))


def scoped_tasks(db, user):
    query = select(Task).where(Task.archived.is_(False))
    if user.role == "supplier":
        supplier = supplier_for(db, user)
        query = query.where(Task.supplier_id == (supplier.id if supplier else -1))
    return query


def get_task(db, user, identity, writable=False, *, for_update=False):
    query = scoped_tasks(db, user).where(Task.id == identity)
    if for_update:
        query = query.with_for_update()
    task = db.scalar(query)
    if not task:
        fail("Atividade não encontrada.", 404, "NOT_FOUND")
    return task


def current_schema(db, task):
    return db.scalar(
        select(SchemaVersion)
        .where(SchemaVersion.task_id == task.id)
        .order_by(SchemaVersion.version.desc())
    )


def assignment(db, task):
    return db.scalar(
        select(Assignment).where(Assignment.task_id == task.id, Assignment.active_key == "active")
    )


def validate_board_order(db, code):
    board = db.get(Board, db.info.get("board_id", 1))
    if not board or not board.order_code:
        fail("Vincule uma O.S. ao quadro antes de criar tarefas.")
    if board.order_code.strip().casefold() != code.strip().casefold():
        fail("A O.S. da tarefa deve ser a mesma vinculada ao quadro.")


def assignable_board_supplier(db, board, supplier):
    if not board or not board.order_code or not supplier.active or not supplier.user_id:
        return False
    matches_order = any(code and code.strip().casefold() == board.order_code.strip().casefold() for code in (supplier.order_codes or []))
    return matches_order and db.scalar(select(BoardMember.user_id).where(
        BoardMember.board_id == board.id, BoardMember.user_id == supplier.user_id,
        BoardMember.user_id.in_(select(User.id).where(User.active.is_(True))),
    )) is not None


def set_supplier(db, user, task, identity):
    if task.supplier_id == identity:
        return
    if task.status == "done" or task.used_minutes or task.hours_version:
        fail(
            "Troca de profissional permitida apenas antes de apontamentos e conclusão.",
            409,
        )
    previous = assignment(db, task)
    if previous:
        previous.active_key = None
        db.flush()
    if identity is not None:
        supplier = db.get(Supplier, identity)
        if not supplier or not supplier.active:
            fail("Profissional indisponível.")
        board = db.get(Board, task.board_id or db.info.get("board_id", 1))
        if not assignable_board_supplier(db, board, supplier):
            fail("Selecione um profissional ativo vinculado à O.S. e ao quadro.")
        rate = db.scalar(select(Rate).where(Rate.supplier_id == identity).order_by(Rate.id.desc()))
        if not rate:
            fail("Profissional sem tarifa vigente.")
        db.add(
            Assignment(
                task_id=task.id,
                supplier_id=identity,
                rate_id=rate.id,
                rate_cents=rate.cents,
            )
        )
    old_supplier = task.supplier_id
    task.supplier_id = identity
    audit(
        db,
        user,
        "task",
        task.id,
        "assignment_changed",
        supplier_id=identity,
        previous_supplier_id=old_supplier,
    )


def set_internal_assignee(db, actor, task, identity):
    active_internal_user(db, identity)
    if task.assignee_user_id == identity:
        return
    previous = task.assignee_user_id
    task.assignee_user_id = identity
    audit(
        db,
        actor,
        "task",
        task.id,
        "internal_assignee_changed",
        previous_user_id=previous,
        user_id=identity,
    )


def cost_cents(db, task, sprint_id=None):
    if task.approval != "approved":
        return 0
    approval = db.scalar(
        select(Approval).where(
            Approval.task_id == task.id,
            Approval.hours_version == task.hours_version,
            Approval.approved.is_(True),
        )
    )
    if not approval or (sprint_id is not None and approval.sprint_id != sprint_id):
        return 0
    snapshot = db.get(Assignment, approval.assignment_id)
    if not snapshot:
        return 0
    return int(
        (Decimal(approval.used_minutes) * Decimal(snapshot.rate_cents) / Decimal(60)).quantize(
            Decimal("1"), rounding=ROUND_HALF_UP
        )
    )


def responsible_photo_query(task):
    if task.supplier_id is not None:
        return select(User).join(Supplier, Supplier.user_id == User.id).where(Supplier.id == task.supplier_id)
    return select(User).where(User.id == task.assignee_user_id)


def task_payload(db, user, task):
    result = {
        key: getattr(task, key)
        for key in (
            "id",
            "activity_number",
            "title",
            "description",
            "report_os",
            "report_project",
            "project_id",
            "report_service",
            "work_type",
            "parent_id",
            "labels",
            "checklist",
            "status",
            "resolution",
            "priority",
            "due",
            "planned_start",
            "supplier_id",
            "sprint_id",
            "sprint_ids",
            "estimated_minutes",
            "used_minutes",
            "hours_version",
            "approval",
            "version",
            "created_at",
        )
    }
    result["can_delete"] = (
        user.role in {"admin", "manager", "supplier"}
        and (user.role != "manager" or allowed(user, "create_tasks"))
        and task.status != "done"
        and task.approval != "approved"
    )
    if task.parent_id:
        parent_query = scoped_tasks(db, user) if user.role == "supplier" else select(Task)
        parent = db.scalar(parent_query.where(Task.id == task.parent_id))
        if parent is not None:
            result["parent_activity_number"] = parent.activity_number
        elif user.role == "supplier":
            result["parent_id"] = None
    if user.role != "supplier":
        result["assignee_user_id"] = task.assignee_user_id
    if task.supplier_id is not None or task.assignee_user_id is not None:
        photo_version = db.scalar(
            responsible_photo_query(task).with_only_columns(User.profile_photo_version)
            .where(User.profile_photo.is_not(None), User.profile_photo_type.is_not(None))
        )
        if photo_version is not None:
            result["responsible_photo_url"] = f"/api/v1/tasks/{task.id}/responsible-photo?v={photo_version}"
    status_column = get_column(db, task.status)
    result["status_title"] = status_column.title if status_column else task.status
    result["release_ids"] = list(
        db.scalars(select(TaskRelease.release_id).where(TaskRelease.task_id == task.id))
    )
    result["component_ids"] = list(
        db.scalars(select(TaskComponent.component_id).where(TaskComponent.task_id == task.id))
    )
    if user.role != "supplier":
        result["links"] = [
            {
                "id": link.id,
                "task_id": link.target_task_id if link.source_task_id == task.id else link.source_task_id,
                "direction": "outgoing" if link.source_task_id == task.id else "incoming",
                "type": link.link_type,
            }
            for link in db.scalars(
                select(TaskDependency).where(
                    (TaskDependency.source_task_id == task.id)
                    | (TaskDependency.target_task_id == task.id)
                )
            )
        ]
    if result.get("links"):
        linked_numbers = dict(db.execute(
            select(Task.id, Task.activity_number).where(
                Task.id.in_([link["task_id"] for link in result["links"]])
            )
        ).all())
        for link in result["links"]:
            link["activity_number"] = linked_numbers.get(link["task_id"])
    decision = db.scalar(
        select(Approval).where(Approval.task_id == task.id).order_by(Approval.id.desc())
    )
    result["approval_reason"] = decision.reason if decision and not decision.approved else ""
    current_hours = db.scalar(
        select(Hours).where(Hours.task_id == task.id, Hours.version == task.hours_version)
    ) if task.hours_version else None
    result["worklog_comment"] = current_hours.comment if current_hours else ""
    if user.role == "supplier" and current_hours and current_hours.author_id != user.id:
        result["worklog_comment"] = ""
    schema = current_schema(db, task)
    visible = (
        [field for field in schema.fields if user.role in field["visible_to"]] if schema else []
    )
    result["fields"] = visible
    result["values"] = (
        {field["id"]: field_value(task, schema, field) for field in visible} if schema else {}
    )
    if allowed(user, "view_financial") and user.role in {"admin", "manager"}:
        snapshot = assignment(db, task)
        result["rate_cents"] = snapshot.rate_cents if snapshot else None
        result["cost_cents"] = cost_cents(db, task)
    return result


def task_payloads_batch(db, user, tasks):
    """Batch-load task relations to eliminate N+1 queries on Kanban and list endpoints."""
    if not tasks:
        return []
    if len(tasks) == 1:
        single_board = tasks[0].board_id == db.info.get("board_id")
        if single_board:
            return [task_payload(db, user, tasks[0])]

    task_ids = [t.id for t in tasks]
    is_supplier = user.role == "supplier"
    can_view_financial = allowed(user, "view_financial") and user.role in {"admin", "manager"}
    multi_board = len({t.board_id for t in tasks}) > 1 or any(
        t.board_id != db.info.get("board_id") for t in tasks
    )

    # 1. Parent activity numbers
    parent_ids = {t.parent_id for t in tasks if t.parent_id}
    parent_numbers = {}
    if parent_ids:
        parent_query = scoped_tasks(db, user) if is_supplier else select(Task)
        if multi_board:
            parent_query = parent_query.execution_options(skip_board_scope=True)
        parent_numbers = dict(
            db.execute(
                parent_query.with_only_columns(Task.id, Task.activity_number).where(Task.id.in_(parent_ids))
            ).all()
        )

    # 2. Responsible photos (by supplier_id and assignee_user_id)
    supplier_ids = {t.supplier_id for t in tasks if t.supplier_id is not None}
    assignee_ids = {t.assignee_user_id for t in tasks if t.supplier_id is None and t.assignee_user_id is not None}
    supplier_photo_versions = {}
    if supplier_ids:
        supplier_photo_versions = dict(
            db.execute(
                select(Supplier.id, User.profile_photo_version)
                .join(User, Supplier.user_id == User.id)
                .where(
                    Supplier.id.in_(supplier_ids),
                    User.profile_photo.is_not(None),
                    User.profile_photo_type.is_not(None),
                )
            ).all()
        )
    user_photo_versions = {}
    if assignee_ids:
        user_photo_versions = dict(
            db.execute(
                select(User.id, User.profile_photo_version).where(
                    User.id.in_(assignee_ids),
                    User.profile_photo.is_not(None),
                    User.profile_photo_type.is_not(None),
                )
            ).all()
        )

    # 3. Kanban column titles
    col_query = select(KanbanColumn)
    if multi_board:
        col_query = col_query.execution_options(skip_board_scope=True)
    columns_by_board_key: dict[tuple[int, str], str] = {}
    columns_by_key: dict[str, str] = {}
    for col in db.scalars(col_query):
        columns_by_board_key[(col.board_id, col.key)] = col.title
        columns_by_key.setdefault(col.key, col.title)

    # 4. Releases & Components
    releases_by_task: dict[int, list[int]] = {tid: [] for tid in task_ids}
    for tid, rid in db.execute(
        select(TaskRelease.task_id, TaskRelease.release_id).where(TaskRelease.task_id.in_(task_ids))
    ).all():
        releases_by_task[tid].append(rid)

    components_by_task: dict[int, list[int]] = {tid: [] for tid in task_ids}
    for tid, cid in db.execute(
        select(TaskComponent.task_id, TaskComponent.component_id).where(TaskComponent.task_id.in_(task_ids))
    ).all():
        components_by_task[tid].append(cid)

    # 5. Links (dependencies)
    links_by_task: dict[int, list[dict]] = {tid: [] for tid in task_ids}
    if not is_supplier:
        dep_rows = list(
            db.scalars(
                select(TaskDependency).where(
                    TaskDependency.source_task_id.in_(task_ids) | TaskDependency.target_task_id.in_(task_ids)
                )
            )
        )
        linked_task_ids = set()
        for link in dep_rows:
            if link.source_task_id in links_by_task:
                links_by_task[link.source_task_id].append(
                    {"id": link.id, "task_id": link.target_task_id, "direction": "outgoing", "type": link.link_type}
                )
                linked_task_ids.add(link.target_task_id)
            if link.target_task_id in links_by_task:
                links_by_task[link.target_task_id].append(
                    {"id": link.id, "task_id": link.source_task_id, "direction": "incoming", "type": link.link_type}
                )
                linked_task_ids.add(link.source_task_id)
        if linked_task_ids:
            linked_stmt = select(Task.id, Task.activity_number).where(Task.id.in_(linked_task_ids))
            if multi_board:
                linked_stmt = linked_stmt.execution_options(skip_board_scope=True)
            linked_numbers = dict(db.execute(linked_stmt).all())
            for entries in links_by_task.values():
                for entry in entries:
                    entry["activity_number"] = linked_numbers.get(entry["task_id"])

    # 6. Latest Approval & approved approval for cost_cents
    approvals_by_task: dict[int, list[Approval]] = {tid: [] for tid in task_ids}
    for appr in db.scalars(
        select(Approval).where(Approval.task_id.in_(task_ids)).order_by(Approval.task_id, Approval.id.desc())
    ):
        approvals_by_task[appr.task_id].append(appr)

    # 7. Current Hours (matching task.hours_version)
    hours_by_key: dict[tuple[int, int], Hours] = {}
    tasks_with_hours = [t.id for t in tasks if t.hours_version]
    if tasks_with_hours:
        for h in db.scalars(select(Hours).where(Hours.task_id.in_(tasks_with_hours))):
            hours_by_key[(h.task_id, h.version)] = h

    # 8. Latest SchemaVersion per task
    latest_schema_by_task: dict[int, SchemaVersion] = {}
    for sv in db.scalars(
        select(SchemaVersion)
        .where(SchemaVersion.task_id.in_(task_ids))
        .order_by(SchemaVersion.task_id, SchemaVersion.version.desc())
    ):
        if sv.task_id not in latest_schema_by_task:
            latest_schema_by_task[sv.task_id] = sv

    # 9. Active Assignments & Assignment snapshots for approved cost_cents
    active_assignment_by_task: dict[int, Assignment] = {}
    assignment_by_id: dict[int, Assignment] = {}
    if can_view_financial:
        approval_assignment_ids = set()
        for t in tasks:
            if t.approval == "approved":
                for appr in approvals_by_task[t.id]:
                    if appr.hours_version == t.hours_version and appr.approved:
                        approval_assignment_ids.add(appr.assignment_id)
                        break
        assign_rows = list(
            db.scalars(
                select(Assignment).where(
                    ((Assignment.task_id.in_(task_ids)) & (Assignment.active_key == "active"))
                    | (Assignment.id.in_(approval_assignment_ids) if approval_assignment_ids else False)
                )
            )
        )
        for assign in assign_rows:
            assignment_by_id[assign.id] = assign
            if assign.active_key == "active":
                active_assignment_by_task[assign.task_id] = assign

    payloads = []
    for task in tasks:
        result = {
            key: getattr(task, key)
            for key in (
                "id",
                "activity_number",
                "title",
                "description",
                "report_os",
                "report_project",
                "project_id",
                "report_service",
                "work_type",
                "parent_id",
                "labels",
                "checklist",
                "status",
                "resolution",
                "priority",
                "due",
                "planned_start",
                "supplier_id",
                "sprint_id",
                "sprint_ids",
                "estimated_minutes",
                "used_minutes",
                "hours_version",
                "approval",
                "version",
                "created_at",
            )
        }
        result["can_delete"] = (
            user.role in {"admin", "manager", "supplier"}
            and (user.role != "manager" or allowed(user, "create_tasks"))
            and task.status != "done"
            and task.approval != "approved"
        )
        if task.parent_id:
            if task.parent_id in parent_numbers:
                result["parent_activity_number"] = parent_numbers[task.parent_id]
            elif is_supplier:
                result["parent_id"] = None
        if not is_supplier:
            result["assignee_user_id"] = task.assignee_user_id
        photo_version = (
            supplier_photo_versions.get(task.supplier_id)
            if task.supplier_id is not None
            else user_photo_versions.get(task.assignee_user_id)
        )
        if photo_version is not None:
            result["responsible_photo_url"] = f"/api/v1/tasks/{task.id}/responsible-photo?v={photo_version}"
        result["status_title"] = columns_by_board_key.get(
            (task.board_id, task.status),
            columns_by_key.get(task.status, task.status),
        )
        result["release_ids"] = releases_by_task[task.id]
        result["component_ids"] = components_by_task[task.id]
        if not is_supplier:
            result["links"] = links_by_task[task.id]
        task_approvals = approvals_by_task[task.id]
        latest_decision = task_approvals[0] if task_approvals else None
        result["approval_reason"] = latest_decision.reason if latest_decision and not latest_decision.approved else ""
        current_hours = hours_by_key.get((task.id, task.hours_version)) if task.hours_version else None
        result["worklog_comment"] = current_hours.comment if current_hours else ""
        if is_supplier and current_hours and current_hours.author_id != user.id:
            result["worklog_comment"] = ""
        schema = latest_schema_by_task.get(task.id)
        visible = [field for field in schema.fields if user.role in field["visible_to"]] if schema else []
        result["fields"] = visible
        result["values"] = {field["id"]: field_value(task, schema, field) for field in visible} if schema else {}
        if can_view_financial:
            snap = active_assignment_by_task.get(task.id)
            result["rate_cents"] = snap.rate_cents if snap else None
            computed_cost = 0
            if task.approval == "approved":
                matched_appr = next(
                    (a for a in task_approvals if a.hours_version == task.hours_version and a.approved),
                    None,
                )
                if matched_appr:
                    cost_snap = assignment_by_id.get(matched_appr.assignment_id)
                    if cost_snap:
                        computed_cost = int(
                            (Decimal(matched_appr.used_minutes) * Decimal(cost_snap.rate_cents) / Decimal(60)).quantize(
                                Decimal("1"), rounding=ROUND_HALF_UP
                            )
                        )
            result["cost_cents"] = computed_cost
        payloads.append(result)
    return payloads


def validate_fields(fields, values):
    ids = {field["id"] for field in fields}
    if len(ids) != len(fields) or set(values) - ids:
        fail("Campos duplicados ou valores sem definição.")
    for field in fields:
        kind, value = field["type"], values.get(field["id"])
        if kind not in {
            "short_text",
            "long_text",
            "number",
            "date",
            "select",
            "checkbox",
            "user",
            "supplier",
            "attachment",
            "native",
        }:
            fail("Tipo de campo indisponível nesta versão.")
        if set(field["required_for"]) - set(STATUSES):
            fail("Etapa inválida na obrigatoriedade.")
        roles = {"admin", "manager", "supplier"}
        if set(field["visible_to"]) - roles or set(field["editable_by"]) - roles:
            fail("Perfil inválido no campo.")
        if kind == "native":
            if field.get("native_key") not in {
                "id",
                "title",
                "status",
                "supplier_id",
                "sprint_id",
                "estimated_minutes",
                "used_minutes",
                "approval",
            }:
                fail("Campo nativo inválido.")
            if value is not None and value != "":
                fail("Campos nativos são alterados apenas pelos endpoints estruturais.")
            continue
        if value is None or value == "":
            continue
        if kind in {"short_text", "long_text", "select", "date"} and not isinstance(value, str):
            fail("Valor deve ser texto: " + field["label"])
        if kind == "number":
            try:
                number = Decimal(str(value))
                if not number.is_finite():
                    raise ValueError()
            except Exception:
                fail("Número inválido: " + field["label"])
        if kind == "checkbox" and not isinstance(value, bool):
            fail("Checkbox deve ser booleano.")
        if kind == "select" and value not in field["options"]:
            fail("Opção inválida: " + field["label"])
        if kind == "date":
            try:
                date.fromisoformat(value)
            except ValueError:
                fail("Data inválida.")
        if isinstance(value, str) and len(value) > 10000:
            fail("Valor de campo excede o limite.")


def estimate_required(db, task, status):
    schema = current_schema(db, task)
    return bool(
        schema
        and any(
            field["type"] == "native"
            and field.get("native_key") == "estimated_minutes"
            and status in field["required_for"]
            for field in schema.fields
        )
    )


def move_task(db, user, task, data):
    version(task, data.version)
    columns = list(db.scalars(select(KanbanColumn).order_by(KanbanColumn.workflow_order)))
    statuses = [column.key for column in columns] or STATUSES
    columns_by_key = {column.key: column for column in columns}
    if data.status not in statuses:
        fail("Etapa inválida.")
    destination_is_done = data.status == "done" or (
        data.status in columns_by_key and columns_by_key[data.status].category == "done"
    )
    manager = user.role in {"admin", "manager"}
    supplier = supplier_for(db, user)
    if not manager and not (
        user.role == "supplier" and supplier and supplier.id == task.supplier_id
    ):
        fail("Sem autorização para mover esta atividade.", 403)
    origin = task.status
    resolution_before = task.resolution
    origin_is_done = origin == "done" or (
        origin in columns_by_key and columns_by_key[origin].category == "done"
    )
    configured = transition_policy(
        db.scalars(
            select(WorkflowTransition).where(
                WorkflowTransition.source == origin,
                WorkflowTransition.target == data.status,
            )
        ),
        task.work_type,
    )
    if configured:
        if not configured.enabled:
            fail("Esta transição está desativada no fluxo configurado.", 409)
        if configured.allowed_roles is not None and user.role not in configured.allowed_roles:
            fail("Seu perfil não pode executar esta transição.", 403)
    if not manager and (origin not in STATUSES or data.status not in STATUSES):
        fail("Somente gestor pode mover atividades em colunas adicionais.", 403)
    if origin_is_done and data.status == origin:
        fail("Reabra a atividade antes de alterar um card concluído.", 409)
    if data.status == origin:
        previous_priority = task.priority
        task.priority = data.priority
        task.version += 1
        audit(
            db,
            user,
            "task",
            task.id,
            "reordered",
            priority=data.priority,
            previous_priority=previous_priority,
        )
        return
    if configured and not conditions_match(configured.conditions, task, db):
        fail("As condições configuradas para esta transição não foram atendidas.", 409)
    if origin_is_done:
        reopen_target = "review" if origin == "done" else (task.board_origin_status or "review")
        default_reopen = data.status == reopen_target
        configured_reopen = configured is not None and configured.enabled
        if (
            not manager
            or destination_is_done
            or not (default_reopen or configured_reopen)
            or not data.reason
        ):
            fail(
                "Reabertura exige gestor, justificativa e retorno à revisão ou uma transição de reabertura configurada.",
                403,
            )
        audit(
            db,
            user,
            "task",
            task.id,
            "reopened",
            reason=data.reason,
            previous_cost_cents=cost_cents(db, task),
            hours_version=task.hours_version,
        )
        task.approval = "pending"
        task.hours_version += 1
        task.board_origin_status = None
        task.resolution = None
    else:
        if origin in STATUSES and data.status in STATUSES:
            distance = STATUSES.index(data.status) - STATUSES.index(origin)
            if distance > 1:
                fail("Avanços devem seguir a próxima etapa.")
        elif origin in STATUSES and data.status not in STATUSES:
            if not manager:
                fail("Somente gestor pode mover atividades para colunas adicionais.", 403)
            if origin == "review" and task.approval != "approved":
                fail("Aguarde a aprovação ou corrija as horas antes de avançar.")
            task.board_origin_status = origin
        elif origin not in STATUSES and data.status not in STATUSES:
            if not manager:
                fail("Somente gestor pode reorganizar atividades em colunas adicionais.", 403)
        elif origin not in STATUSES and data.status in STATUSES:
            base_status = task.board_origin_status
            if not base_status or base_status not in STATUSES:
                fail("Etapa original da atividade adicional não foi encontrada.", 409)
            allowed_destinations = {base_status, "backlog", "backlog_sprint"}
            if base_status != "done" and STATUSES.index(base_status) < len(STATUSES) - 1:
                allowed_destinations.add(STATUSES[STATUSES.index(base_status) + 1])
            if configured and configured.enabled:
                allowed_destinations.add(data.status)
            if data.status not in allowed_destinations:
                fail(
                    "Retorne à etapa de origem, avance para a próxima etapa ou configure esta transição."
                )
            task.board_origin_status = None
        if data.status == "backlog" and (task.sprint_id is not None or task.sprint_ids):
            previous_sprint_id = task.sprint_id
            for link in db.scalars(
                select(SprintTask).where(
                    SprintTask.task_id == task.id,
                    SprintTask.active_key == "active",
                )
            ):
                link.active_key = None
            task.sprint_id = None
            task.sprint_ids = []
            audit(db, user, "task", task.id, "removed_from_sprint", sprint_id=previous_sprint_id)
        elif data.status in {"backlog_sprint", "todo"}:
            requested_ids = []
            if getattr(data, "sprint_ids", None):
                requested_ids = list(dict.fromkeys(int(sid) for sid in data.sprint_ids if sid and sid > 0))
            elif getattr(data, "sprint_id", None) is not None:
                requested_ids = [int(data.sprint_id)]
            existing_ids = list(task.sprint_ids or ([task.sprint_id] if task.sprint_id else []))
            final_ids = requested_ids if requested_ids else existing_ids
            if not final_ids:
                fail("Selecione ao menos uma sprint para mover esta atividade para Backlog Sprint ou A fazer.")
            valid_sprints = list(
                db.scalars(
                    select(Sprint)
                    .execution_options(skip_board_scope=True)
                    .where(Sprint.id.in_(final_ids), Sprint.archived.is_(False))
                )
            )
            if len(valid_sprints) != len(set(final_ids)):
                fail("Uma ou mais sprints selecionadas não foram encontradas.")
            primary_sprint_id = final_ids[-1]
            if task.sprint_ids != final_ids or task.sprint_id != primary_sprint_id:
                task.sprint_ids = final_ids
                task.sprint_id = primary_sprint_id
                existing_links = list(
                    db.scalars(select(SprintTask).where(SprintTask.task_id == task.id))
                )
                existing_by_sprint = {link.sprint_id: link for link in existing_links}
                for link in existing_links:
                    if link.sprint_id != primary_sprint_id and link.active_key is not None:
                        link.active_key = None
                db.flush()
                if primary_sprint_id in existing_by_sprint:
                    existing_by_sprint[primary_sprint_id].active_key = "active"
                for sid in final_ids:
                    if sid not in existing_by_sprint:
                        db.add(
                            SprintTask(
                                task_id=task.id,
                                sprint_id=sid,
                                active_key="active" if sid == primary_sprint_id else None,
                            )
                        )
                audit(
                    db,
                    user,
                    "task",
                    task.id,
                    "included_in_sprint",
                    sprint_id=primary_sprint_id,
                    sprint_ids=final_ids,
                    origin=origin,
                    destination=data.status,
                    estimated_minutes=task.estimated_minutes,
                )
        if estimate_required(db, task, data.status) and task.estimated_minutes <= 0:
            fail("Preencha as horas previstas para mover esta atividade para Fazendo.")
        if data.status == "review" and task.used_minutes <= 0:
            title = columns_by_key[data.status].title if data.status in columns_by_key else "Homologação"
            fail(f"Preencha as horas utilizadas para mover esta atividade para {title}.")
        if destination_is_done and (not manager or task.approval != "approved"):
            fail("Conclusão exige administrador ou gestor e horas aprovadas pelo administrador.", 403)
    if destination_is_done:
        required = {
            "Descrição": task.description,
            "O.S.": task.report_os,
            "Projeto": task.report_project,
            "Serviço do catálogo": task.report_service,
            "Profissional responsável": task.supplier_id,
        }
        missing = [label for label, value in required.items() if not value or (isinstance(value, str) and not value.strip())]
        if missing:
            fail("Complete os dados do relatório antes de concluir: " + ", ".join(missing))
    schema = current_schema(db, task)
    if schema:
        missing = [
            field["label"]
            for field in schema.fields
            if data.status in field["required_for"]
            and (
                field_value(task, schema, field) is None
                or field_value(task, schema, field) == ""
                or (field["type"] == "checkbox" and field_value(task, schema, field) is not True)
                or (field["type"] == "attachment" and not field_value(task, schema, field))
            )
        ]
        if missing:
            fail("Preencha os campos obrigatórios: " + ", ".join(missing))
        if configured and configured.required_fields:
            by_id = {field["id"]: field for field in schema.fields}
            extra_missing = [
                by_id[identity]["label"] if identity in by_id else identity
                for identity in configured.required_fields
                if identity not in by_id or (
                    field_value(task, schema, by_id[identity]) is None
                    or field_value(task, schema, by_id[identity]) == ""
                    or (
                        by_id[identity]["type"] == "checkbox"
                        and field_value(task, schema, by_id[identity]) is not True
                    )
                    or (
                        by_id[identity]["type"] == "attachment"
                        and not field_value(task, schema, by_id[identity])
                    )
                )
            ]
            if extra_missing:
                fail("Preencha os campos da transição: " + ", ".join(extra_missing))
    elif configured and configured.required_fields:
        fail("Configure os campos obrigatórios adicionais no card antes desta transição.")
    task.status, task.priority = data.status, data.priority
    if destination_is_done:
        task.resolution = data.resolution
    elif origin_is_done:
        task.resolution = None
    audit(
        db,
        user,
        "task",
        task.id,
        "status_changed",
        origin=origin,
        destination=data.status,
        reason=data.reason,
        resolution=task.resolution,
        changes=(
            [{"field": "resolution", "before": resolution_before, "after": task.resolution}]
            if resolution_before != task.resolution
            else []
        ),
    )
    if configured and configured.actions:
        apply_transition_actions(db, user, task, configured.actions, origin, data.status)


def validate_references(db, user, task, fields, values):
    for field in fields:
        value = values.get(field["id"])
        if value in (None, ""):
            continue
        if field["type"] in {"user", "supplier"}:
            if isinstance(value, bool) or not isinstance(value, int):
                fail("Referência inválida: " + field["label"])
            reference = db.get(User if field["type"] == "user" else Supplier, value)
            if not reference or not reference.active:
                fail("Referência indisponível.")
            if user.role == "supplier" and (
                (field["type"] == "user" and value != user.id)
                or (field["type"] == "supplier" and value != task.supplier_id)
            ):
                fail("Referência fora do seu escopo.", 403)
        if field["type"] == "attachment":
            if not isinstance(value, list) or len(value) > 30:
                fail("Anexos devem ser uma lista de identificadores.")
            for identity in value:
                if isinstance(identity, bool) or not isinstance(identity, int):
                    fail("Identificador de anexo inválido.")
                attachment = db.get(Attachment, identity)
                if not attachment or attachment.task_id != task.id:
                    fail("Anexo fora desta atividade.", 403)


def field_value(task, schema, field):
    return (
        getattr(task, field["native_key"])
        if field["type"] == "native"
        else schema.values.get(field["id"])
    )
