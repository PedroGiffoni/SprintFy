"""Restrict approvals to admins and consolidate the three account profiles.

User identities, credentials, task history and approval records remain intact.
Legacy permission configurations receive the equivalent manager role.
"""
from datetime import datetime, timezone
from alembic import op
import sqlalchemy as sa

revision = "0060"
down_revision = "0059"
branch_labels = None
depends_on = None


def role_list(values):
    return list(dict.fromkeys("manager" if value == "internal" else value for value in (values or [])))


def map_roles(value):
    if isinstance(value, list):
        return [map_roles(item) for item in value]
    if isinstance(value, dict):
        return {key: role_list(item) if key in {"roles", "visible_to", "editable_by", "shared_roles", "allowed_roles"} and isinstance(item, list) else map_roles(item) for key, item in value.items()}
    return value


def upgrade():
    bind = op.get_bind()
    metadata = sa.MetaData()
    metadata.reflect(bind)
    users, roles = metadata.tables["users"], metadata.tables["roles"]
    legacy_users = bind.scalar(sa.select(users.c.id).where(users.c.role == "internal").limit(1)) is not None
    if legacy_users and not bind.scalar(sa.select(roles.c.id).where(roles.c.id == "manager")):
        bind.execute(roles.insert().values(id="manager"))
    for user in bind.execute(sa.select(users)).mappings().all():
        role = "manager" if user["role"] == "internal" else user["role"]
        grants = [grant for grant in (user["grants"] or []) if role == "admin" or grant != "approve_hours"]
        if role != user["role"] or grants != user["grants"]:
            bind.execute(users.update().where(users.c.id == user["id"]).values(role=role, grants=grants))
    bind.execute(roles.delete().where(roles.c.id == "internal"))
    for name, columns in {"kanban_saved_views": ["shared_roles"], "saved_filters": ["shared_roles"], "dashboard_widgets": ["shared_roles"], "workflow_transitions": ["roles", "type_rules"]}.items():
        table = metadata.tables.get(name)
        if table is None:
            continue
        for row in bind.execute(sa.select(table)).mappings().all():
            updates = {}
            for column in columns:
                value = role_list(row[column]) if column in {"roles", "shared_roles"} else map_roles(row[column])
                if value != row[column]:
                    updates[column] = value
            if updates:
                bind.execute(table.update().where(table.c.id == row["id"]).values(**updates))
    # Append a configuration version rather than rewriting previous task snapshots.
    schemas = metadata.tables.get("task_schema_versions")
    if schemas is not None:
        latest = sa.select(sa.func.max(schemas.c.id)).group_by(schemas.c.task_id)
        for row in bind.execute(sa.select(schemas).where(schemas.c.id.in_(latest))).mappings().all():
            fields = map_roles(row["fields"])
            if fields != row["fields"]:
                bind.execute(schemas.insert().values(task_id=row["task_id"], version=row["version"] + 1, fields=fields, values=row["values"], author_id=row["author_id"], created_at=datetime.now(timezone.utc).isoformat()))
    # Professional accounts inherit exactly the active boards of their O.S.
    members = metadata.tables.get("board_members")
    if members is not None:
        boards = list(bind.execute(sa.select(metadata.tables["boards"])).mappings())
        professionals = list(bind.execute(sa.select(metadata.tables["suppliers"])).mappings())
        user_by_id = {row["id"]: row for row in bind.execute(sa.select(users)).mappings()}
        for professional in professionals:
            identity = professional["user_id"]
            if not identity or user_by_id[identity]["role"] != "supplier":
                continue
            codes = {code.strip().lower() for code in (professional["order_codes"] or []) if code and code.strip()} if professional["active"] else set()
            allowed = {board["id"] for board in boards if board["active"] and (board["order_code"] or "").strip().lower() in codes}
            existing = {row["board_id"] for row in bind.execute(sa.select(members).where(members.c.user_id == identity)).mappings()}
            bind.execute(members.delete().where(members.c.user_id == identity, members.c.board_id.not_in(allowed)))
            for board_id in sorted(allowed - existing):
                board = next(board for board in boards if board["id"] == board_id)
                bind.execute(members.insert().values(board_id=board_id, user_id=identity, granted_by=board["author_id"] or identity, created_at=datetime.now(timezone.utc).isoformat()))


def downgrade():
    # Restoring old approval powers or user roles automatically would be unsafe.
    pass
