from decimal import Decimal, ROUND_HALF_UP
from sqlalchemy import select
from .models import Board, BoardMember, CatalogOrder, CatalogProject, Sprint, SprintTask, Audit, SchemaVersion, KanbanColumn, Task
from .repositories import filtered_tasks
from .security import allowed
from .services import task_payloads_batch, cost_cents
from .settings import local_today, timestamp_date


def resolve_report_board_ids(db, user, order_id=None):
    """Return authorized active board IDs for reporting, optionally scoped to one O.S."""
    if user.role == "admin":
        accessible_boards = list(db.scalars(select(Board).where(Board.active.is_(True))))
    else:
        accessible_boards = list(
            db.scalars(
                select(Board).where(
                    Board.active.is_(True),
                    Board.id.in_(select(BoardMember.board_id).where(BoardMember.user_id == user.id)),
                )
            )
        )
    if order_id is None:
        return [b.id for b in accessible_boards]
    order_row = db.get(CatalogOrder, order_id)
    if not order_row:
        return []
    code_lower = order_row.code.strip().lower()
    return [
        b.id
        for b in accessible_boards
        if b.order_code and b.order_code.strip().lower() == code_lower
    ]


def records(
    db,
    user,
    status=None,
    sprint_id=None,
    supplier_id=None,
    starts=None,
    ends=None,
    field_context=None,
    *,
    jql="",
    order_id=None,
    project_id=None,
    board_ids=None,
):
    task_query = filtered_tasks(
        db,
        user,
        status=None,
        sprint_id=sprint_id,
        supplier_id=None if sprint_id else supplier_id,
        starts=starts,
        ends=ends,
        order_id=order_id,
        project_id=project_id,
    )
    if board_ids is not None:
        if not board_ids:
            return []
        task_query = task_query.execution_options(skip_board_scope=True).where(Task.board_id.in_(board_ids))
    if jql.strip():
        from .query_language import apply_query

        task_query = apply_query(
            task_query,
            jql,
            allow_configuration_history=user.role == "admin",
            actor_user_id=user.id,
            actor_role=user.role,
        )
    rows = list(
        db.scalars(task_query)
    )
    sprint = db.scalar(select(Sprint).execution_options(skip_board_scope=True).where(Sprint.id == sprint_id)) if sprint_id else None
    links = (
        {
            link.task_id: link
            for link in db.scalars(select(SprintTask).where(SprintTask.sprint_id == sprint_id))
        }
        if sprint
        else {}
    )
    project_ids = {task.project_id for task in rows if task.project_id is not None}
    projects = {
        project.id: (order.code, project.name)
        for project, order in db.execute(
            select(CatalogProject, CatalogOrder)
            .join(CatalogOrder, CatalogProject.order_id == CatalogOrder.id)
            .where(CatalogProject.id.in_(project_ids))
        )
    } if project_ids else {}
    result = []
    financial = user.role in {"admin", "manager"} and allowed(user, "view_financial")
    batched_payloads = task_payloads_batch(db, user, rows)
    for task, payload in zip(rows, batched_payloads):
        payload["creator_id"] = task.creator_id
        if task.project_id in projects:
            payload["report_os"], payload["report_project"] = projects[task.project_id]
        if sprint_id is not None and financial:
            payload["cost_cents"] = cost_cents(db, task, sprint_id)
        link = links.get(task.id)
        if sprint and sprint.state == "closed" and link and link.snapshot:
            snapshot = link.snapshot
            closed_event = db.scalar(
                select(Audit)
                .execution_options(skip_board_scope=True)
                .where(
                    Audit.entity == "sprint", Audit.entity_id == sprint_id, Audit.action == "close"
                )
                .order_by(Audit.id.desc())
            )
            payload["history_as_of"] = snapshot.get("closed_at") or (
                closed_event.created_at if closed_event else None
            )
            for key in [
                "status",
                "priority",
                "estimated_minutes",
                "used_minutes",
                "approval",
                "hours_version",
                "supplier_id",
                "title",
                "description",
                "labels",
                "due",
                "completed_at",
            ]:
                if key in snapshot:
                    payload[key] = snapshot[key]
            if financial:
                payload["cost_cents"] = snapshot["cost_cents"]
                payload["rate_cents"] = snapshot.get("rate_cents")
            payload["sprint_id"] = sprint_id
            schema = (
                db.get(SchemaVersion, snapshot["schema_version_id"])
                if snapshot.get("schema_version_id")
                else None
            )
            payload["fields"] = (
                [field for field in schema.fields if user.role in field["visible_to"]]
                if schema
                else []
            )
            payload["values"] = {
                field["id"]: payload.get(field["native_key"])
                if field["type"] == "native"
                else schema.values.get(field["id"])
                for field in payload["fields"]
            }
            payload["read_only"] = True
        if supplier_id is not None and payload["supplier_id"] != supplier_id:
            continue
        if not status or payload["status"] == status:
            result.append(payload)
    if field_context:
        from .report_filters import apply_filters

        return apply_filters(db, result, *field_context)
    return result


def indicators(db, rows):
    status_titles = {}
    for column in db.scalars(
        select(KanbanColumn)
        .execution_options(skip_board_scope=True)
        .order_by((KanbanColumn.board_id == 1).desc(), KanbanColumn.board_id, KanbanColumn.view_order)
    ):
        status_titles.setdefault(column.key, column.title)
    done = sum(row["status"] == "done" for row in rows)
    with_due = [row for row in rows if row["status"] == "done" and row["due"]]
    due_ids = [row["id"] for row in with_due]
    latest_status_audit = {}
    if due_ids:
        for ev in db.scalars(
            select(Audit)
            .execution_options(skip_board_scope=True)
            .where(
                Audit.entity == "task",
                Audit.entity_id.in_(due_ids),
                Audit.action == "status_changed",
            )
            .order_by(Audit.entity_id, Audit.id.desc())
        ):
            if ev.entity_id not in latest_status_audit:
                latest_status_audit[ev.entity_id] = ev
    on_time = 0
    for row in with_due:
        completed = latest_status_audit.get(row["id"])
        if (
            completed
            and completed.details.get("destination") == "done"
            and timestamp_date(row.get("completed_at") or completed.created_at) <= row["due"]
        ):
            on_time += 1
    percent = lambda numerator, denominator: (
        str(
            (Decimal(numerator) * 100 / Decimal(denominator)).quantize(
                Decimal(".01"), rounding=ROUND_HALF_UP
            )
        )
        if denominator
        else "0"
    )
    result = {
        "planned": len(rows),
        "done": done,
        "pending": len(rows) - done,
        "overdue": sum(
            bool(row["due"] and row["due"] < local_today().isoformat() and row["status"] != "done")
            for row in rows
        ),
        "estimated_minutes": sum(row["estimated_minutes"] for row in rows),
        "used_minutes": sum(row["used_minutes"] for row in rows),
        "completion_percent": percent(done, len(rows)),
        "on_time_percent": percent(on_time, len(with_due)),
        "completed_with_due": len(with_due),
        "by_status": [
            {"status": status, "label": status_titles.get(status, status), "count": sum(row["status"] == status for row in rows)}
            for status in ["backlog", "backlog_sprint", "todo", "production", "review", "done"]
            + sorted({row["status"] for row in rows} - {"backlog", "backlog_sprint", "todo", "production", "review", "done"})
        ],
    }
    result["deviation_minutes"] = result["used_minutes"] - result["estimated_minutes"]
    return result
