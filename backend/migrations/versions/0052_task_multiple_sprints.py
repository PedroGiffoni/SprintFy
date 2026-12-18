"""Add sprint_ids JSON column to tasks to support linking multiple sprints per card."""

import json
import sqlalchemy as sa
from alembic import op

revision = "0052"
down_revision = "0051"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    task_cols = {col["name"] for col in inspector.get_columns("tasks")}
    if "sprint_ids" not in task_cols:
        with op.batch_alter_table("tasks") as batch:
            batch.add_column(sa.Column("sprint_ids", sa.JSON(), nullable=False, server_default="[]"))

    rows = list(bind.execute(sa.text("SELECT id, sprint_id FROM tasks WHERE sprint_id IS NOT NULL")))
    for task_id, sprint_id in rows:
        bind.execute(
            sa.text("UPDATE tasks SET sprint_ids = :sprint_ids WHERE id = :id"),
            {"sprint_ids": json.dumps([int(sprint_id)]), "id": task_id},
        )


def downgrade():
    with op.batch_alter_table("tasks") as batch:
        batch.drop_column("sprint_ids")
