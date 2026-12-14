"""Persist custom services without changing the bundled service catalog."""

from alembic import op
import sqlalchemy as sa

revision = "0059"
down_revision = "0058"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "catalog_services",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("profile", sa.String(160), nullable=False),
        sa.Column("category", sa.String(160), nullable=False),
        sa.Column("complexity", sa.String(80), nullable=False),
        sa.Column("scope", sa.Text(), nullable=False),
        sa.Column("deliverables", sa.Text(), nullable=False),
        sa.Column("evidence", sa.Text(), nullable=False),
        sa.Column("acceptance", sa.Text(), nullable=False),
    )
    op.create_index("uq_catalog_services_name_lower", "catalog_services", [sa.text("lower(name)")], unique=True)


def downgrade():
    op.drop_index("uq_catalog_services_name_lower", table_name="catalog_services")
    op.drop_table("catalog_services")
