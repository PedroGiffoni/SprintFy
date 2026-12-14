"""Persist sprint colors, including a default for existing sprints."""
import sqlalchemy as sa
from alembic import op

revision = "0058"
down_revision = "0057"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("sprints", sa.Column("color", sa.String(7), nullable=False, server_default="#005EB8"))


def downgrade():
    op.drop_column("sprints", "color")
