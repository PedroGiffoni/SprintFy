import json
from pathlib import Path

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from .db import get_db
from .models import Board, BoardMember, CatalogOrder, CatalogProject, KanbanColumn, Task, User
from .schemas import CatalogOrderInput, CatalogProjectInput
from .services import fail


SERVICE_NAMES = tuple(json.loads(Path(__file__).with_name("service_catalog.json").read_text(encoding="utf-8")))


def validate_service(name, previous=None):
    if name != previous and name not in SERVICE_NAMES:
        fail("Selecione um serviço do catálogo.")


def order_payload(row):
    return {"id": row.id, "code": row.code, "name": row.name}


def project_payload(row):
    return {"id": row.id, "name": row.name, "order_id": row.order_id}


def commit_catalog(db):
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        fail("Já existe um cadastro com esse identificador ou o registro está em uso.", 409)


def get_catalog_row(db, model, identity):
    row = db.get(model, identity, with_for_update=True)
    if row is None:
        fail("Cadastro não encontrado.", 404)
    return row


def resolve_card_project(db, data):
    query = (
        select(CatalogProject, CatalogOrder)
        .join(CatalogOrder, CatalogOrder.id == CatalogProject.order_id)
        .where(CatalogOrder.code == data.report_os, CatalogProject.name == data.report_project)
    )
    if data.project_id is not None:
        query = query.where(CatalogProject.id == data.project_id)
    match = db.execute(query.with_for_update()).one_or_none()
    if match is None:
        fail("Selecione uma O.S. cadastrada e um projeto vinculado a ela.")
    return match


def catalog_router(current_user, require_admin):
    router = APIRouter(prefix="/api/v1/catalog")

    @router.get("")
    def list_catalog(user=Depends(current_user), db=Depends(get_db)):
        return {
            "services": SERVICE_NAMES,
            "orders": [order_payload(row) for row in db.scalars(select(CatalogOrder).order_by(CatalogOrder.code))],
            "projects": [project_payload(row) for row in db.scalars(select(CatalogProject).order_by(CatalogProject.name))],
        }

    @router.post("/orders", status_code=201)
    def create_order(data: CatalogOrderInput, user=Depends(current_user), db=Depends(get_db)):
        require_admin(user)
        row = CatalogOrder(**data.model_dump())
        db.add(row)
        db.flush()
        preferred_name = row.name.strip()[:120]
        name_taken = db.scalar(select(Board.id).where(func.lower(Board.name) == preferred_name.lower()))
        board_name = f"{row.code} · {row.name}"[:120] if name_taken else preferred_name
        exists = db.scalar(
            select(Board.id).where(
                (Board.order_code == row.code) | (func.lower(Board.name) == board_name.lower())
            )
        )
        if not exists:
            board = Board(
                name=board_name,
                description=f"Plano dedicado à {row.code} · {row.name}",
                order_code=row.code,
                author_id=user.id,
            )
            db.add(board)
            db.flush()
            defaults = list(db.scalars(
                select(KanbanColumn)
                .where(KanbanColumn.board_id == 1)
                .execution_options(skip_board_scope=True)
                .order_by(KanbanColumn.view_order)
            ))
            for column in defaults:
                db.add(KanbanColumn(
                    board_id=board.id,
                    key=column.key,
                    title=column.title,
                    is_system=column.is_system,
                    category=column.category,
                    workflow_order=column.workflow_order,
                    view_order=column.view_order,
                    wip_limit=column.wip_limit,
                ))
            for member_id in db.scalars(select(User.id).where(User.active.is_(True))):
                db.add(BoardMember(board_id=board.id, user_id=member_id, granted_by=user.id))
        commit_catalog(db)
        return order_payload(row)

    @router.put("/orders/{identity}")
    def edit_order(identity: int, data: CatalogOrderInput, user=Depends(current_user), db=Depends(get_db)):
        require_admin(user)
        row = get_catalog_row(db, CatalogOrder, identity)
        row.code, row.name = data.code, data.name
        commit_catalog(db)
        return order_payload(row)

    @router.delete("/orders/{identity}")
    def delete_order(identity: int, user=Depends(current_user), db=Depends(get_db)):
        require_admin(user)
        row = get_catalog_row(db, CatalogOrder, identity)
        if db.scalar(select(CatalogProject.id).where(CatalogProject.order_id == identity).limit(1)) is not None:
            fail("Exclua ou transfira os projetos vinculados antes de excluir esta O.S.", 409)
        db.delete(row)
        commit_catalog(db)
        return {"ok": True}

    @router.post("/projects", status_code=201)
    def create_project(data: CatalogProjectInput, user=Depends(current_user), db=Depends(get_db)):
        require_admin(user)
        get_catalog_row(db, CatalogOrder, data.order_id)
        row = CatalogProject(**data.model_dump())
        db.add(row)
        commit_catalog(db)
        return project_payload(row)

    @router.put("/projects/{identity}")
    def edit_project(identity: int, data: CatalogProjectInput, user=Depends(current_user), db=Depends(get_db)):
        require_admin(user)
        row = get_catalog_row(db, CatalogProject, identity)
        if row.order_id != data.order_id:
            get_catalog_row(db, CatalogOrder, data.order_id)
        row.name, row.order_id = data.name, data.order_id
        commit_catalog(db)
        return project_payload(row)

    @router.delete("/projects/{identity}")
    def delete_project(identity: int, user=Depends(current_user), db=Depends(get_db)):
        require_admin(user)
        row = get_catalog_row(db, CatalogProject, identity)
        linked = select(Task.id).where(Task.project_id == identity).limit(1)
        if db.scalar(linked.execution_options(skip_board_scope=True)) is not None:
            fail("Este projeto está vinculado a cards e não pode ser excluído.", 409)
        db.delete(row)
        commit_catalog(db)
        return {"ok": True}

    return router
