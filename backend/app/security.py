import hashlib
import secrets
from datetime import datetime, timezone
from argon2 import PasswordHasher
from fastapi import Depends, HTTPException, Request
from sqlalchemy import select
from .db import get_db
from .models import User, Session, Supplier, Board, BoardMember

hasher = PasswordHasher()
PERMISSIONS = {
    "create_tasks",
    "configure_cards",
    "manage_sprints",
    "reopen_sprints",
    "manage_suppliers",
    "change_rates",
    "approve_hours",
    "view_financial",
    "export_financial",
    "export_data",
    "manage_users",
    "manage_planning",
    "manage_capacity",
    "manage_workflows",
    "manage_automation",
    "manage_integrations",
}
INTERNAL_WORKSPACE_PERMISSIONS = {
    "manage_planning",
    "manage_capacity",
    "manage_workflows",
    "manage_automation",
}


DEFAULT_ACCOUNT_GRANTS = {
    "manager": PERMISSIONS - {"manage_users", "approve_hours"},
}


def effective_permissions(user):
    """Workspace planning features are open to internal accounts, never suppliers."""
    if user.role == "supplier":
        return set()
    if user.role == "admin":
        return set(PERMISSIONS)
    if user.role != "manager":
        return set()
    return (set(user.grants) | INTERNAL_WORKSPACE_PERMISSIONS) - {"approve_hours"}


def allowed(user, permission):
    return permission in effective_permissions(user)


def require(user, permission):
    if not allowed(user, permission):
        raise HTTPException(403, {"code": "FORBIDDEN", "message": "Permissão insuficiente."})


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def current_user(request: Request, db=Depends(get_db)):
    session = db.get(Session, digest(request.cookies.get("session", "")))
    if not session or session.expires <= datetime.now(timezone.utc).isoformat():
        raise HTTPException(401, {"code": "UNAUTHENTICATED", "message": "Entre para continuar."})
    user = db.get(User, session.user_id)
    if not user or not user.active:
        raise HTTPException(401, "Sessão inválida.")
    if user.role == "supplier":
        professional = supplier_for(db, user)
        if not professional or not professional.active:
            raise HTTPException(403, {"code": "PROFESSIONAL_INACTIVE", "message": "Acesso de profissional indisponível."})
    request.state.actor_id = user.id
    request.state.db_bind = db.get_bind()
    if request.method not in {"GET", "HEAD", "OPTIONS"} and not secrets.compare_digest(
        request.headers.get("X-CSRF-Token", ""), session.csrf
    ):
        raise HTTPException(403, {"code": "CSRF", "message": "Recarregue a sessão."})
    request.state.session = session
    requested_board = request.headers.get("X-Board-ID")
    available = list_visible_boards(db, user)
    if requested_board:
        try:
            identity = int(requested_board)
        except ValueError:
            raise HTTPException(403, {"code": "BOARD_ACCESS_DENIED", "message": "Quadro indisponível."})
        board = next((row for row in available if row.id == identity), None)
        if not board and available:
            requested_row = db.get(Board, identity)
            if requested_row is None or not requested_row.active:
                board = available[0]
    else:
        board = available[0] if available else None
    if not board:
        raise HTTPException(403, {"code": "BOARD_ACCESS_DENIED", "message": "Você não tem acesso a um quadro ativo."})
    db.info["board_id"] = board.id
    db.info["user_role"] = user.role
    user.active_board_id = board.id
    request.state.board_id = board.id
    return user


def list_visible_boards(db, user):
    query = select(Board).where(Board.active.is_(True)).order_by(Board.name, Board.id)
    if user.role != "admin":
        query = query.join(BoardMember, BoardMember.board_id == Board.id).where(BoardMember.user_id == user.id)
    rows = list(db.scalars(query))
    if user.role == "supplier":
        professional = supplier_for(db, user)
        codes = {code.strip().lower() for code in (professional.order_codes or []) if code and code.strip()} if professional and professional.active else set()
        rows = [board for board in rows if (board.order_code or "").strip().lower() in codes]
    return rows


def board_list_payload(db, user):
    visible = list_visible_boards(db, user)
    is_manager = user.role in {"admin", "manager"}
    active_suppliers = list(db.scalars(select(Supplier).where(Supplier.active.is_(True)).order_by(Supplier.name, Supplier.id)))
    supplier_name_by_user = {s.user_id: s.name for s in active_suppliers if s.user_id is not None}
    members = {}
    order_profs = {}
    for row in visible:
        members[row.id] = [
            {
                "id": member.id,
                "username": member.username,
                "role": member.role,
                "active": member.active,
                "professional_name": supplier_name_by_user.get(member.id),
            }
            for member in db.scalars(
                select(User)
                .join(BoardMember, BoardMember.user_id == User.id)
                .where(BoardMember.board_id == row.id)
                .order_by(User.username)
            )
        ]
        if is_manager and row.order_code:
            code_lower = row.order_code.strip().lower()
            order_profs[row.id] = [
                {
                    "id": sup.id,
                    "name": sup.name,
                    "function": sup.function,
                    "user_id": sup.user_id,
                }
                for sup in active_suppliers
                if any(c and c.strip().lower() == code_lower for c in (sup.order_codes or []))
            ]
        else:
            order_profs[row.id] = []
    return [
        {
            "id": row.id,
            "name": row.name,
            "description": row.description,
            "order_code": row.order_code,
            "created_at": row.created_at,
            "active": row.active,
            "members": members.get(row.id, []) if is_manager else [],
            "order_professionals": order_profs.get(row.id, []) if is_manager else [],
            "member_count": len(members.get(row.id, [])),
            "privacy": "shared" if len(members.get(row.id, [])) > 0 else "personal",
            "is_default": row.id == 1,
        }
        for row in visible
    ]


def supplier_for(db, user):
    return db.scalar(select(Supplier).where(Supplier.user_id == user.id))


def active_internal_user(db, identity):
    """Resolve an assignable internal account without exposing supplier accounts."""
    if identity is None:
        return None
    user = db.get(User, identity)
    if not user or not user.active or user.role not in {"admin", "manager"}:
        raise HTTPException(
            422,
            {"code": "INVALID_ASSIGNEE", "message": "Responsável de gestão indisponível."},
        )
    return user
