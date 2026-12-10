"""Add checklist JSON column to tasks for Planner-style micro-activity checklists."""

import sqlalchemy as sa
from alembic import op

revision = "0054"
down_revision = "0053"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    cols = {col["name"] for col in inspector.get_columns("tasks")}
    if "checklist" not in cols:
        with op.batch_alter_table("tasks") as batch:
            batch.add_column(sa.Column("checklist", sa.JSON(), nullable=False, server_default="[]"))


def downgrade():
    with op.batch_alter_table("tasks") as batch:
        batch.drop_column("checklist")
