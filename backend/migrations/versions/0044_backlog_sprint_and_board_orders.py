"""Add backlog_sprint column to every board and order_code to boards."""

import sqlalchemy as sa
from alembic import op

revision = "0044"
down_revision = "0043"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("boards") as batch:
        batch.add_column(sa.Column("order_code", sa.String(length=80), nullable=True))

    # Shift view_order >= 1 by +1 on boards that don't yet have backlog_sprint
    op.execute(sa.text("""
        UPDATE kanban_columns
        SET view_order = view_order + 1
        WHERE view_order >= 1
          AND board_id IN (
              SELECT b.id FROM boards b
              WHERE NOT EXISTS (
                  SELECT 1 FROM kanban_columns c
                  WHERE c.board_id = b.id AND c.key = 'backlog_sprint'
              )
          )
    """))

    op.execute(sa.text("""
        INSERT INTO kanban_columns
            (board_id, key, title, is_system, category, workflow_order, view_order)
        SELECT b.id, 'backlog_sprint', 'Backlog Sprint', TRUE, 'todo', 50, 1
        FROM boards b
        WHERE NOT EXISTS (
            SELECT 1 FROM kanban_columns existing
            WHERE existing.board_id = b.id AND existing.key = 'backlog_sprint'
        )
    """))


def downgrade():
    op.execute(sa.text("DELETE FROM kanban_columns WHERE key = 'backlog_sprint'"))
    with op.batch_alter_table("boards") as batch:
        batch.drop_column("order_code")
