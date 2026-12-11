"""Rename the default production stage from Em produção to Fazendo."""

import sqlalchemy as sa
from alembic import op

revision = "0056"
down_revision = "0055"
branch_labels = None
depends_on = None


def upgrade():
    op.execute(
        sa.text(
            "UPDATE kanban_columns "
            "SET title = 'Fazendo' "
            "WHERE key = 'production' "
            "OR lower(trim(title)) IN ('em produção', 'em producao')"
        )
    )


def downgrade():
    op.execute(
        sa.text(
            "UPDATE kanban_columns "
            "SET title = 'Em produção' "
            "WHERE key = 'production' AND title = 'Fazendo'"
        )
    )
