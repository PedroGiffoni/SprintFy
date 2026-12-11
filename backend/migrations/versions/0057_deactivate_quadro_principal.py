"""Deactivate Quadro Principal (board 1) and ensure internal users have access to remaining boards."""

from datetime import datetime, timezone
import sqlalchemy as sa
from alembic import op

revision = "0057"
down_revision = "0056"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    other_board_ids = [
        row[0]
        for row in bind.execute(
            sa.text(
                "SELECT id FROM boards "
                "WHERE active = :active "
                "AND id != 1 "
                "AND lower(trim(name)) != 'quadro principal' "
                "ORDER BY id"
            ),
            {"active": True},
        ).fetchall()
    ]
    if not other_board_ids:
        return

    admin_id = bind.execute(
        sa.text(
            "SELECT id FROM users WHERE active = :active AND role = 'admin' ORDER BY id LIMIT 1"
        ),
        {"active": True},
    ).scalar()

    non_supplier_users = [
        row[0]
        for row in bind.execute(
            sa.text(
                "SELECT id FROM users WHERE active = :active AND role != 'supplier' ORDER BY id"
            ),
            {"active": True},
        ).fetchall()
    ]

    existing_pairs = {
        (row[0], row[1])
        for row in bind.execute(
            sa.text("SELECT board_id, user_id FROM board_members")
        ).fetchall()
    }

    now_iso = datetime.now(timezone.utc).isoformat()
    for user_id in non_supplier_users:
        has_other_membership = any((bid, user_id) in existing_pairs for bid in other_board_ids)
        if has_other_membership:
            continue
        granter_id = admin_id or user_id
        for bid in other_board_ids:
            if (bid, user_id) not in existing_pairs:
                bind.execute(
                    sa.text(
                        "INSERT INTO board_members (board_id, user_id, granted_by, created_at) "
                        "VALUES (:board_id, :user_id, :granted_by, :created_at)"
                    ),
                    {
                        "board_id": bid,
                        "user_id": user_id,
                        "granted_by": granter_id,
                        "created_at": now_iso,
                    },
                )
                existing_pairs.add((bid, user_id))

    bind.execute(
        sa.text(
            "UPDATE boards SET active = :inactive "
            "WHERE id = 1 OR lower(trim(name)) = 'quadro principal'"
        ),
        {"inactive": False},
    )


def downgrade():
    bind = op.get_bind()
    bind.execute(
        sa.text("UPDATE boards SET active = :active WHERE id = 1"),
        {"active": True},
    )
