"""Link tasks carrying sprint text labels to actual Sprint records and deduplicate labels."""

import calendar
import json
import re
from datetime import date
import sqlalchemy as sa
from alembic import op

revision = "0055"
down_revision = "0054"
branch_labels = None
depends_on = None

SPRINT_LABEL_RE = re.compile(r"^\s*sprint\s*[-#:]?\s*0*(\d+)\b", re.IGNORECASE)

FALLBACK_SPRINT_DATES = {
    "7": ("2026-09-16", "2026-09-30"),
    "8": ("2026-10-01", "2026-10-15"),
    "9": ("2026-10-16", "2026-10-31"),
    "10": ("2026-11-01", "2026-11-15"),
    "11": ("2026-11-16", "2026-11-30"),
    "12": ("2026-12-01", "2026-12-15"),
}


def _extract_sprint_num(text):
    match = SPRINT_LABEL_RE.match(str(text or ""))
    return match.group(1) if match else None


def _parse_json_list(value):
    if value is None:
        return []
    if isinstance(value, list):
        return value
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
            return parsed if isinstance(parsed, list) else []
        except ValueError:
            return []
    return []


def _infer_dates(num: str, due_str: str | None) -> tuple[str, str]:
    if num in FALLBACK_SPRINT_DATES:
        return FALLBACK_SPRINT_DATES[num]
    if due_str:
        try:
            parsed = date.fromisoformat(str(due_str)[:10])
            last_day = calendar.monthrange(parsed.year, parsed.month)[1]
            if parsed.day <= 15:
                return parsed.replace(day=1).isoformat(), parsed.replace(day=15).isoformat()
            return parsed.replace(day=16).isoformat(), parsed.replace(day=last_day).isoformat()
        except ValueError:
            pass
    return "2026-11-01", "2026-11-15"


def upgrade():
    bind = op.get_bind()
    admin_id = bind.execute(sa.text("SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1")).scalar()
    if admin_id is None:
        return

    sprints = [
        {"id": row[0], "name": row[1], "starts": row[2], "ends": row[3]}
        for row in bind.execute(
            sa.text("SELECT id, name, starts, ends FROM sprints WHERE archived = FALSE ORDER BY id")
        )
    ]

    def find_or_create_sprint(label_text: str, due_str: str | None) -> int | None:
        cleaned = (label_text or "").strip()
        if not cleaned:
            return None
        lowered = cleaned.casefold()
        label_num = _extract_sprint_num(cleaned)
        for sp in sprints:
            sp_name = (sp["name"] or "").strip()
            if sp_name.casefold() == lowered:
                return int(sp["id"])
            sp_num = _extract_sprint_num(sp_name)
            if label_num and sp_num and label_num == sp_num:
                return int(sp["id"])
        if not label_num:
            return None

        sprint_name = f"Sprint {label_num}"
        starts, ends = _infer_dates(label_num, due_str)
        bind.execute(
            sa.text(
                "INSERT INTO sprints (board_id, name, objective, starts, ends, state, owner_id, version, archived) "
                "VALUES (1, :name, '', :starts, :ends, 'planned', :owner_id, 1, FALSE)"
            ),
            {"name": sprint_name, "starts": starts, "ends": ends, "owner_id": admin_id},
        )
        new_id = bind.execute(
            sa.text("SELECT id FROM sprints WHERE name = :name AND archived = FALSE ORDER BY id DESC LIMIT 1"),
            {"name": sprint_name},
        ).scalar()
        if new_id is not None:
            sprints.append({"id": int(new_id), "name": sprint_name, "starts": starts, "ends": ends})
            return int(new_id)
        return None

    task_rows = list(
        bind.execute(
            sa.text("SELECT id, sprint_id, sprint_ids, labels, due FROM tasks WHERE archived = FALSE ORDER BY id")
        )
    )
    for task_id, current_sprint_id, raw_sprint_ids, raw_labels, due in task_rows:
        labels = _parse_json_list(raw_labels)
        existing_sids = list(
            dict.fromkeys(
                [int(s) for s in _parse_json_list(raw_sprint_ids) if s]
                + ([int(current_sprint_id)] if current_sprint_id else [])
            )
        )
        new_sids = list(existing_sids)
        remaining_labels = []
        changed_labels = False

        for lbl in labels:
            if isinstance(lbl, dict) and isinstance(lbl.get("text"), str):
                matched_sid = find_or_create_sprint(lbl["text"], due)
                if matched_sid is not None:
                    if matched_sid not in new_sids:
                        new_sids.append(matched_sid)
                    changed_labels = True
                    continue
            remaining_labels.append(lbl)

        if new_sids != existing_sids or changed_labels:
            primary_sid = new_sids[-1] if new_sids else None
            bind.execute(
                sa.text(
                    "UPDATE tasks SET sprint_id = :sprint_id, sprint_ids = :sprint_ids, labels = :labels WHERE id = :id"
                ),
                {
                    "sprint_id": primary_sid,
                    "sprint_ids": json.dumps(new_sids),
                    "labels": json.dumps(remaining_labels),
                    "id": task_id,
                },
            )
            for sid in new_sids:
                existing_link = bind.execute(
                    sa.text("SELECT id FROM sprint_tasks WHERE task_id = :task_id AND sprint_id = :sprint_id LIMIT 1"),
                    {"task_id": task_id, "sprint_id": sid},
                ).scalar()
                if existing_link is None:
                    has_active = bind.execute(
                        sa.text(
                            "SELECT id FROM sprint_tasks WHERE task_id = :task_id AND active_key = 'active' LIMIT 1"
                        ),
                        {"task_id": task_id},
                    ).scalar()
                    bind.execute(
                        sa.text(
                            "INSERT INTO sprint_tasks (task_id, sprint_id, active_key) VALUES (:task_id, :sprint_id, :active_key)"
                        ),
                        {
                            "task_id": task_id,
                            "sprint_id": sid,
                            "active_key": None if has_active is not None else "active",
                        },
                    )


def downgrade():
    pass
