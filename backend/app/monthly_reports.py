"""Build monthly HTML from the current approved version of each card."""

import json
import re
from datetime import date, datetime, time, timezone
from functools import lru_cache
from pathlib import Path
from unicodedata import normalize
from zoneinfo import ZoneInfo

from sqlalchemy import and_, select

from .models import Approval, Assignment, CatalogOrder, CatalogProject, Hours, Rate, Sprint, Supplier, Task
from .repositories import filter_catalog
from .security import list_visible_boards
from .services import current_schema, field_value
from .settings import APP_TIMEZONE, local_today, timestamp_date

ASSET = Path(__file__).with_name("report_assets") / "monthly_template.html"
MARKER = re.compile(r'(<script type="application/json" id="dados">)(.*?)(</script>)', re.S)


@lru_cache(maxsize=1)
def template():
    return ASSET.read_text(encoding="utf-8")


def field_label(value):
    return "".join(char for char in normalize("NFKD", value.casefold()) if char.isalnum())


def activity_fields(db, user, task):
    accepted = {"os": "os", "ordemdeservico": "os", "projeto": "projeto", "servicodocatalogo": "cat"}
    fields = {key: value for key, value in {
        "os": task.report_os, "projeto": task.report_project, "cat": task.report_service,
    }.items() if value and value.strip()}
    if len(fields) == 3:
        return fields
    schema = current_schema(db, task)
    if schema:
        for field in schema.fields:
            key = accepted.get(field_label(field["label"]))
            if key and user.role in field["visible_to"]:
                value = field_value(task, schema, field)
                if isinstance(value, (str, int)) and not isinstance(value, bool):
                    fields.setdefault(key, str(value).strip())
    return fields


def _extract_sprint(sprint_name, labels):
    if sprint_name:
        m = re.search(r"(\d+)", sprint_name)
        return m.group(1) if m else sprint_name
    for label in labels or []:
        text = str(label.get("text", "")).strip()
        if re.match(r"^sprint\b", text, re.I):
            m = re.search(r"(\d+)", text)
            return m.group(1) if m else text
    return ""


def build_monthly_report(
    db, user, month, kind, financial, *, supplier_id=None, sprint_id=None,
    order_id=None, project_id=None,
):
    html = template()
    marker = MARKER.search(html)
    model = json.loads(marker.group(2))
    model.update(
        id=f"rtu-sprintfy-{month}",
        exemplo=False,
        abrirEm="rel",
        kind=kind,
        financial=financial,
        incompleteCards=0,
    )
    model["meta"].update(mes=month, emissao=local_today().isoformat())

    catalog_orders = list(db.scalars(select(CatalogOrder).order_by(CatalogOrder.code)))
    orders = {row.code.casefold(): {"cod": row.code, "nome": row.name} for row in catalog_orders}
    if order_id is not None:
        selected_order = db.get(CatalogOrder, order_id)
        all_orders_list = [{"cod": selected_order.code, "nome": selected_order.name}] if selected_order else []
    else:
        all_orders_list = [{"cod": row.code, "nome": row.name} for row in catalog_orders]

    visible_board_ids = [board.id for board in list_visible_boards(db, user)]
    model.update(oss=all_orders_list, projetos=[], profs=[], ativs=[])
    if not visible_board_ids:
        payload = json.dumps(model, ensure_ascii=False).replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")
        return html[:marker.start(2)] + payload + html[marker.end(2):]

    people, used_orders, used_projects = {}, {item["cod"]: item for item in all_orders_list}, {}
    latest_rate_sq = (
        select(Rate.cents)
        .where(Rate.supplier_id == Supplier.id)
        .order_by(Rate.id.desc())
        .limit(1)
        .scalar_subquery()
    )
    query = (
        select(Task)
        .execution_options(skip_board_scope=True)
        .where(Task.board_id.in_(visible_board_ids), Task.archived.is_(False), Task.status == "done")
        .add_columns(Approval, Assignment, Supplier, Sprint.name, Hours.comment, CatalogProject.name, CatalogOrder.code, latest_rate_sq)
        .outerjoin(Approval, and_(Approval.task_id == Task.id, Approval.hours_version == Task.hours_version, Approval.approved.is_(True)))
        .outerjoin(Assignment, and_(Assignment.task_id == Task.id, Assignment.active_key == "active"))
        .join(Supplier, Supplier.id == Task.supplier_id)
        .outerjoin(Sprint, Sprint.id == Task.sprint_id)
        .outerjoin(Hours, and_(Hours.task_id == Task.id, Hours.version == Task.hours_version))
        .outerjoin(CatalogProject, CatalogProject.id == Task.project_id)
        .outerjoin(CatalogOrder, CatalogOrder.id == CatalogProject.order_id)
        .order_by(Task.due.asc(), Task.id.asc())
    )
    all_sprint_names = {
        row.id: row.name
        for row in db.scalars(select(Sprint).execution_options(skip_board_scope=True))
    }
    query = filter_catalog(query, order_id, project_id)
    if supplier_id is not None:
        query = query.where(Task.supplier_id == supplier_id)

    seen_task_ids = set()
    for task, approval, assignment, person, sprint_name, worklog, project_name, order_code, latest_rate in db.execute(query):
        if task.id in seen_task_ids:
            continue
        seen_task_ids.add(task.id)
        task_sprint_ids = list(task.sprint_ids or ([task.sprint_id] if task.sprint_id else []))
        if sprint_id is not None and sprint_id not in task_sprint_ids:
            continue
        used_minutes = approval.used_minutes if approval and approval.used_minutes else task.used_minutes
        if not used_minutes or used_minutes <= 0:
            continue
        ref_date = (
            timestamp_date(approval.created_at)
            if approval and approval.created_at
            else (task.due if task.due and re.match(r"^\d{4}-\d{2}-\d{2}$", task.due) else timestamp_date(task.created_at))
        )
        if not ref_date or not ref_date.startswith(month):
            continue
        fields = activity_fields(db, user, task)
        if order_code is not None:
            fields.update(os=order_code, projeto=project_name)
        if not task.description.strip() or not all(fields.get(key) for key in ("os", "projeto", "cat")):
            model["incompleteCards"] += 1
            continue
        rate_cents = (assignment.rate_cents if assignment and assignment.rate_cents else latest_rate) or 0
        person_key = f"p-{person.id}"
        people.setdefault(person_key, {
            "id": person_key,
            "nome": person.name,
            "cargo": person.function or "",
            "senior": person.seniority or "",
            "perfil": " – ".join(value for value in (person.function, person.seniority) if value),
            "vh": f"{rate_cents / 100:.2f}" if (financial and rate_cents > 0) else "",
            "oss": list(person.order_codes or []),
        })
        order = fields.get("os", "")
        if order:
            match = orders.get(order.casefold(), {"cod": order, "nome": ""})
            order = match["cod"]
            used_orders.setdefault(order, match)
        project = fields["projeto"]
        used_projects.setdefault((order, project), {"nome": project, "os": order})
        if order and order not in people[person_key]["oss"]:
            people[person_key]["oss"].append(order)
        sprint_labels = [
            _extract_sprint(all_sprint_names.get(sid, ""), None)
            for sid in task_sprint_ids
            if all_sprint_names.get(sid)
        ]
        sprint_text = ", ".join(dict.fromkeys(filter(None, sprint_labels))) or _extract_sprint(sprint_name, task.labels)
        activity = {
            "id": f"card-{task.id}",
            "data": ref_date,
            "prof": person_key,
            "sprint": sprint_text,
            "os": order,
            "projeto": project,
            "cat": fields.get("cat", ""),
            "desc": "\n".join(filter(None, (task.title, worklog))),
            "horas": round(used_minutes / 60, 2),
        }
        model["ativs"].append(activity)
    model["profs"] = sorted(people.values(), key=lambda p: p["nome"].casefold())
    model["oss"] = sorted(used_orders.values(), key=lambda o: o["cod"])
    model["projetos"] = list(used_projects.values())
    payload = json.dumps(model, ensure_ascii=False).replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")
    return html[:marker.start(2)] + payload + html[marker.end(2):]
