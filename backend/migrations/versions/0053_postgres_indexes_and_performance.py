"""Add missing foreign key, composite, and partial indexes per Postgres best practices."""

import sqlalchemy as sa
from alembic import op

revision = "0053"
down_revision = "0052"
branch_labels = None
depends_on = None


def _existing_indexes(bind, table_name: str) -> set[str]:
    inspector = sa.inspect(bind)
    return {idx["name"] for idx in inspector.get_indexes(table_name) if idx.get("name")}


def upgrade():
    bind = op.get_bind()
    dialect = bind.dialect.name

    simple_indexes = [
        ("sprint_tasks", "ix_sprint_tasks_sprint_id", ["sprint_id"]),
        ("task_assignments", "ix_task_assignments_supplier_id", ["supplier_id"]),
        ("task_assignments", "ix_task_assignments_rate_id", ["rate_id"]),
        ("hour_approvals", "ix_hour_approvals_assignment_id", ["assignment_id"]),
        ("audit_logs", "ix_audit_logs_entity_entity_id_id", ["entity", "entity_id", "id"]),
        ("sessions", "ix_sessions_expires", ["expires"]),
    ]

    for table, name, cols in simple_indexes:
        if name not in _existing_indexes(bind, table):
            op.create_index(name, table, cols)

    if "ix_tasks_board_active_status_priority" not in _existing_indexes(bind, "tasks"):
        if dialect == "postgresql":
            op.create_index(
                "ix_tasks_board_active_status_priority",
                "tasks",
                ["board_id", "status", "priority", "id"],
                postgresql_where=sa.text("archived IS FALSE"),
            )
        else:
            op.create_index(
                "ix_tasks_board_active_status_priority",
                "tasks",
                ["board_id", "archived", "status", "priority", "id"],
            )

    if "ix_in_app_notifications_user_unread" not in _existing_indexes(bind, "in_app_notifications"):
        if dialect == "postgresql":
            op.create_index(
                "ix_in_app_notifications_user_unread",
                "in_app_notifications",
                ["user_id", "created_at"],
                postgresql_where=sa.text("read_at IS NULL"),
            )
        else:
            op.create_index(
                "ix_in_app_notifications_user_unread",
                "in_app_notifications",
                ["user_id", "read_at", "created_at"],
            )


def downgrade():
    for table, name in [
        ("in_app_notifications", "ix_in_app_notifications_user_unread"),
        ("tasks", "ix_tasks_board_active_status_priority"),
        ("sessions", "ix_sessions_expires"),
        ("audit_logs", "ix_audit_logs_entity_entity_id_id"),
        ("hour_approvals", "ix_hour_approvals_assignment_id"),
        ("task_assignments", "ix_task_assignments_rate_id"),
        ("task_assignments", "ix_task_assignments_supplier_id"),
        ("sprint_tasks", "ix_sprint_tasks_sprint_id"),
    ]:
        op.drop_index(name, table_name=table)
