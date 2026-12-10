"""Add backlog_sprint column, order_code on boards, and provision a plan for every existing O.S."""

from datetime import datetime, timezone
import sqlalchemy as sa
from alembic import op

revision = "0050"
down_revision = "0049"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    board_columns = {col["name"] for col in inspector.get_columns("boards")}
    if "order_code" not in board_columns:
        with op.batch_alter_table("boards") as batch:
            batch.add_column(sa.Column("order_code", sa.String(length=80), nullable=True))

    # Add backlog_sprint to all existing boards (two-step shift avoids PostgreSQL unique constraint collisions)
    op.execute(sa.text("""
        UPDATE kanban_columns
        SET view_order = view_order + 1000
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
        UPDATE kanban_columns
        SET view_order = view_order - 999
        WHERE view_order >= 1001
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

    # Create a dedicated plan (board) for each existing O.S. in catalog_orders
    now_iso = datetime.now(timezone.utc).isoformat()
    orders = list(bind.execute(sa.text("SELECT id, code, name FROM catalog_orders ORDER BY id")))
    existing_boards = list(bind.execute(sa.text("SELECT id, name, order_code FROM boards")))
    existing_names = {row[1].casefold() for row in existing_boards if row[1]}
    existing_codes = {row[2] for row in existing_boards if row[2]}
    admin_id = bind.execute(sa.text("SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1")).scalar()
    active_user_ids = [row[0] for row in bind.execute(sa.text("SELECT id FROM users WHERE active = TRUE ORDER BY id"))]
    template_cols = list(bind.execute(sa.text(
        "SELECT key, title, is_system, category, workflow_order, view_order, wip_limit "
        "FROM kanban_columns WHERE board_id = 1 ORDER BY view_order"
    )))

    for _, code, name in orders:
        if code in existing_codes:
            continue
        preferred = (name or code).strip()[:120]
        board_name = f"{code} · {preferred}"[:120] if preferred.casefold() in existing_names else preferred
        if board_name.casefold() in existing_names:
            continue
        bind.execute(
            sa.text(
                "INSERT INTO boards (name, description, active, order_code, author_id, created_at) "
                "VALUES (:name, :description, TRUE, :order_code, :author_id, :created_at)"
            ),
            {
                "name": board_name,
                "description": f"Plano dedicado à {code} · {name}",
                "order_code": code,
                "author_id": admin_id,
                "created_at": now_iso,
            },
        )
        new_board_id = bind.execute(
            sa.text("SELECT id FROM boards WHERE name = :name ORDER BY id DESC LIMIT 1"),
            {"name": board_name},
        ).scalar()
        existing_names.add(board_name.casefold())
        existing_codes.add(code)
        for col in template_cols:
            bind.execute(
                sa.text(
                    "INSERT INTO kanban_columns "
                    "(board_id, key, title, is_system, category, workflow_order, view_order, wip_limit) "
                    "VALUES (:board_id, :key, :title, :is_system, :category, :workflow_order, :view_order, :wip_limit)"
                ),
                {
                    "board_id": new_board_id,
                    "key": col[0],
                    "title": col[1],
                    "is_system": col[2],
                    "category": col[3],
                    "workflow_order": col[4],
                    "view_order": col[5],
                    "wip_limit": col[6],
                },
            )
        if admin_id is not None:
            for uid in active_user_ids:
                bind.execute(
                    sa.text(
                        "INSERT INTO board_members (board_id, user_id, granted_by, created_at) "
                        "VALUES (:board_id, :user_id, :granted_by, :created_at)"
                    ),
                    {
                        "board_id": new_board_id,
                        "user_id": uid,
                        "granted_by": admin_id,
                        "created_at": now_iso,
                    },
                )


def downgrade():
    op.execute(sa.text("DELETE FROM kanban_columns WHERE key = 'backlog_sprint'"))
    with op.batch_alter_table("boards") as batch:
        batch.drop_column("order_code")
