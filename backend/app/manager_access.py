from fastapi import HTTPException
from sqlalchemy import func, select
from .models import Board, BoardMember, CatalogOrder, ManagerOrderAccess, User


def order_access_by_user(db):
    result = {}
    for user_id, order_id in db.execute(select(ManagerOrderAccess.user_id, ManagerOrderAccess.order_id).order_by(ManagerOrderAccess.order_id)):
        result.setdefault(user_id, []).append(order_id)
    return result


def validate_manager_orders(db, order_ids):
    orders = list(db.scalars(select(CatalogOrder).where(CatalogOrder.id.in_(order_ids)).order_by(CatalogOrder.id)))
    if len(orders) != len(order_ids):
        raise HTTPException(422, "Uma ou mais O.S. selecionadas não estão disponíveis.")
    return orders


def manager_users_for_order(db, order_code):
    if not order_code:
        return []
    return list(db.scalars(
        select(ManagerOrderAccess.user_id)
        .join(CatalogOrder, CatalogOrder.id == ManagerOrderAccess.order_id)
        .join(User, User.id == ManagerOrderAccess.user_id)
        .where(User.role == "manager", func.lower(func.trim(CatalogOrder.code)) == order_code.strip().lower())
        .distinct()
    ))


def set_manager_orders(db, actor, account, order_ids):
    orders = validate_manager_orders(db, order_ids)
    previous = list(db.scalars(select(ManagerOrderAccess).where(ManagerOrderAccess.user_id == account.id)))
    previous_ids = {entry.order_id for entry in previous}
    old_codes = {code.strip().lower() for code in db.scalars(select(CatalogOrder.code).where(CatalogOrder.id.in_(previous_ids)))}
    new_codes = {order.code.strip().lower() for order in orders}
    for entry in previous:
        if entry.order_id not in order_ids:
            db.delete(entry)
    for identity in set(order_ids) - previous_ids:
        db.add(ManagerOrderAccess(user_id=account.id, order_id=identity, granted_by=actor.id))
    members = {entry.board_id: entry for entry in db.scalars(select(BoardMember).where(BoardMember.user_id == account.id))}
    for board in db.scalars(select(Board)):
        code = (board.order_code or "").strip().lower()
        if code in old_codes - new_codes and board.id in members:
            db.delete(members[board.id])
        elif board.active and code in new_codes and board.id not in members:
            db.add(BoardMember(board_id=board.id, user_id=account.id, granted_by=actor.id))
    return sorted(previous_ids)
