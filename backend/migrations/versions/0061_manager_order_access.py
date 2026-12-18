"""Keep the orders selected for manager accounts, preserving existing access."""
from datetime import datetime, timezone
from alembic import op
import sqlalchemy as sa

revision = "0061"
down_revision = "0060"
branch_labels = None
depends_on = None


def upgrade():
    access = op.create_table(
        "manager_order_access",
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("order_id", sa.Integer(), sa.ForeignKey("catalog_orders.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("granted_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("created_at", sa.String(), nullable=False),
    )
    op.create_index("ix_manager_order_access_order_id", "manager_order_access", ["order_id"])
    bind = op.get_bind()
    metadata = sa.MetaData()
    users = sa.Table("users", metadata, autoload_with=bind)
    members = sa.Table("board_members", metadata, autoload_with=bind)
    boards = sa.Table("boards", metadata, autoload_with=bind)
    orders = sa.Table("catalog_orders", metadata, autoload_with=bind)
    query = (sa.select(members.c.user_id, orders.c.id.label("order_id"), members.c.granted_by)
             .select_from(members)
             .join(users, users.c.id == members.c.user_id)
             .join(boards, boards.c.id == members.c.board_id)
             .join(orders, sa.func.lower(sa.func.trim(orders.c.code)) == sa.func.lower(sa.func.trim(boards.c.order_code)))
             .where(users.c.role == "manager", boards.c.active.is_(True)))
    seen = set()
    for row in bind.execute(query).mappings():
        key = row["user_id"], row["order_id"]
        if key not in seen:
            seen.add(key)
            bind.execute(access.insert().values(user_id=key[0], order_id=key[1], granted_by=row["granted_by"], created_at=datetime.now(timezone.utc).isoformat()))


def downgrade():
    op.drop_index("ix_manager_order_access_order_id", table_name="manager_order_access")
    op.drop_table("manager_order_access")
