import json
from pathlib import Path

from fastapi import APIRouter, Depends
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError

from .db import get_db
from .manager_access import manager_users_for_order
from .models import Board, BoardMember, CatalogOrder, CatalogProject, CatalogService, KanbanColumn, Supplier, Task, User
from .schemas import CatalogOrderInput, CatalogProjectInput, CatalogServiceInput
from .services import fail


SERVICE_NAMES = tuple(json.loads(Path(__file__).with_name("service_catalog.json").read_text(encoding="utf-8")))
SERVICE_DETAILS = tuple(json.loads(Path(__file__).with_name("service_catalog_details.json").read_text(encoding="utf-8")))
SERVICE_FIELDS = ("name", "profile", "category", "complexity", "scope", "deliverables", "evidence", "acceptance")


def validate_service(name, previous=None, db=None):
    if name == previous or name in SERVICE_NAMES:
        return
    if db is not None and db.scalar(select(CatalogService.id).where(CatalogService.name == name)) is not None:
        return
    fail("Selecione um serviço do catálogo.")


def service_payload(row):
    return {"id": row.id, **{field: getattr(row, field) for field in SERVICE_FIELDS}}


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


FALLBACK_COLUMNS = (
    ("backlog", "Backlog", True, "todo", 0, 0),
    ("backlog_sprint", "Backlog Sprint", True, "todo", 50, 1),
    ("todo", "A Fazer", True, "todo", 100, 2),
    ("in_progress", "Fazendo", True, "in_progress", 200, 3),
    ("homologation", "Em Homologação", True, "in_progress", 300, 4),
    ("done", "Concluído", True, "done", 400, 5),
    ("custom_blocked", "Bloqueio", False, "in_progress", 500, 6),
)


def _unique_board_name(db, preferred_name: str, code: str, raw_name: str, exclude_board_id: int | None = None) -> str:
    candidates = [
        preferred_name[:120],
        f"{code} · {raw_name}"[:120],
    ]
    for candidate in candidates:
        query = select(Board.id).where(func.lower(Board.name) == candidate.lower())
        if exclude_board_id is not None:
            query = query.where(Board.id != exclude_board_id)
        if db.scalar(query) is None:
            return candidate
    suffix = 2
    while True:
        base = f"{code} · {raw_name}"[:110]
        candidate = f"{base} ({suffix})"[:120]
        query = select(Board.id).where(func.lower(Board.name) == candidate.lower())
        if exclude_board_id is not None:
            query = query.where(Board.id != exclude_board_id)
        if db.scalar(query) is None:
            return candidate
        suffix += 1


def _provision_order_board_columns(db, board_id: int):
    template_board_id = db.scalar(
        select(KanbanColumn.board_id)
        .execution_options(skip_board_scope=True)
        .order_by((KanbanColumn.board_id == 1).desc(), KanbanColumn.board_id)
        .limit(1)
    )
    defaults = (
        list(
            db.scalars(
                select(KanbanColumn)
                .where(KanbanColumn.board_id == template_board_id)
                .execution_options(skip_board_scope=True)
                .order_by(KanbanColumn.view_order)
            )
        )
        if template_board_id is not None
        else []
    )
    previous_board = db.info.get("board_id")
    db.info["board_id"] = board_id
    try:
        if defaults:
            for column in defaults:
                db.add(
                    KanbanColumn(
                        board_id=board_id,
                        key=column.key,
                        title=column.title,
                        is_system=column.is_system,
                        category=column.category,
                        workflow_order=column.workflow_order,
                        view_order=column.view_order,
                        wip_limit=column.wip_limit,
                    )
                )
            if not any(column.key == "backlog_sprint" for column in defaults):
                db.add(
                    KanbanColumn(
                        board_id=board_id,
                        key="backlog_sprint",
                        title="Backlog Sprint",
                        is_system=True,
                        category="todo",
                        workflow_order=50,
                        view_order=1,
                    )
                )
            if not any(column.key == "custom_blocked" or column.title.strip().casefold() == "bloqueio" for column in defaults):
                db.add(
                    KanbanColumn(
                        board_id=board_id,
                        key="custom_blocked",
                        title="Bloqueio",
                        is_system=False,
                        category="in_progress",
                        workflow_order=max((column.workflow_order for column in defaults), default=0) + 100,
                        view_order=max((column.view_order for column in defaults), default=-1) + 1,
                    )
                )
        else:
            for key, title, is_system, category, workflow_order, view_order in FALLBACK_COLUMNS:
                db.add(
                    KanbanColumn(
                        board_id=board_id,
                        key=key,
                        title=title,
                        is_system=is_system,
                        category=category,
                        workflow_order=workflow_order,
                        view_order=view_order,
                    )
                )
        db.flush()
    finally:
        db.info["board_id"] = previous_board


def catalog_router(current_user, require_admin):
    router = APIRouter(prefix="/api/v1/catalog")

    @router.get("")
    def list_catalog(user=Depends(current_user), db=Depends(get_db)):
        return {
            "services": [*SERVICE_NAMES, *db.scalars(select(CatalogService.name).order_by(CatalogService.name))],
            "orders": [order_payload(row) for row in db.scalars(select(CatalogOrder).order_by(CatalogOrder.code))],
            "projects": [project_payload(row) for row in db.scalars(select(CatalogProject).order_by(CatalogProject.name))],
        }

    @router.get("/services")
    def list_services(user=Depends(current_user), db=Depends(get_db)):
        require_admin(user)
        return [
            *[{"id": -index, **row} for index, row in enumerate(SERVICE_DETAILS, start=1)],
            *[service_payload(row) for row in db.scalars(select(CatalogService).order_by(CatalogService.name))],
        ]

    @router.post("/services", status_code=201)
    def create_service(data: CatalogServiceInput, user=Depends(current_user), db=Depends(get_db)):
        require_admin(user)
        if any(name.casefold() == data.name.casefold() for name in SERVICE_NAMES):
            fail("Já existe um serviço cadastrado com esse nome.", 409)
        if any(name.casefold() == data.name.casefold() for name in db.scalars(select(CatalogService.name))):
            fail("Já existe um serviço cadastrado com esse nome.", 409)
        row = CatalogService(**data.model_dump())
        db.add(row)
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            fail("Já existe um serviço cadastrado com esse nome.", 409)
        return service_payload(row)

    @router.post("/orders", status_code=201)
    def create_order(data: CatalogOrderInput, user=Depends(current_user), db=Depends(get_db)):
        require_admin(user)
        duplicate_code = db.scalar(select(CatalogOrder.id).where(func.lower(CatalogOrder.code) == data.code.lower()))
        if duplicate_code is not None:
            fail("Já existe uma O.S. cadastrada com esse código.", 409)
        row = CatalogOrder(**data.model_dump())
        db.add(row)
        try:
            db.flush()
        except IntegrityError:
            db.rollback()
            fail("Já existe uma O.S. cadastrada com esse código.", 409)

        existing_board = db.scalar(
            select(Board).where(func.lower(Board.order_code) == row.code.lower())
        )
        if existing_board is not None:
            if not existing_board.active:
                existing_board.active = True
                existing_board.order_code = row.code[:80]
        else:
            preferred_name = row.name.strip()[:120]
            board_name = _unique_board_name(db, preferred_name, row.code, row.name)
            board = Board(
                name=board_name,
                description=f"Quadro dedicado à {row.code} · {row.name}",
                order_code=row.code[:80],
                author_id=user.id,
            )
            db.add(board)
            db.flush()
            _provision_order_board_columns(db, board.id)

            member_ids = set(
                db.scalars(select(User.id).where(User.active.is_(True), User.role == "admin"))
            )
            member_ids.update(manager_users_for_order(db, row.code))
            member_ids.add(user.id)
            code_lower = row.code.strip().lower()
            for sup in db.scalars(
                select(Supplier)
                .join(User, User.id == Supplier.user_id)
                .where(Supplier.active.is_(True), User.active.is_(True))
            ):
                if any(c and c.strip().lower() == code_lower for c in (sup.order_codes or [])):
                    member_ids.add(sup.user_id)
            for member_id in sorted(member_ids):
                db.add(BoardMember(board_id=board.id, user_id=member_id, granted_by=user.id))

        commit_catalog(db)
        return order_payload(row)

    @router.put("/orders/{identity}")
    def edit_order(identity: int, data: CatalogOrderInput, user=Depends(current_user), db=Depends(get_db)):
        require_admin(user)
        row = get_catalog_row(db, CatalogOrder, identity)
        duplicate_code = db.scalar(
            select(CatalogOrder.id).where(
                func.lower(CatalogOrder.code) == data.code.lower(),
                CatalogOrder.id != identity,
            )
        )
        if duplicate_code is not None:
            fail("Já existe uma O.S. cadastrada com esse código.", 409)
        old_code, old_name = row.code, row.name
        row.code, row.name = data.code, data.name

        for linked_board in db.scalars(select(Board).where(func.lower(Board.order_code) == old_code.lower())):
            linked_board.order_code = row.code[:80]
            if linked_board.description in {f"Plano dedicado à {old_code} · {old_name}", f"Quadro dedicado à {old_code} · {old_name}"}:
                linked_board.description = f"Quadro dedicado à {row.code} · {row.name}"
            if linked_board.name in {old_name[:120], f"{old_code} · {old_name}"[:120]}:
                linked_board.name = _unique_board_name(db, row.name.strip()[:120], row.code, row.name, exclude_board_id=linked_board.id)

        if old_code != row.code:
            old_lower = old_code.strip().lower()
            for sup in db.scalars(select(Supplier)):
                codes = list(sup.order_codes or [])
                if any(c and c.strip().lower() == old_lower for c in codes):
                    updated_codes = []
                    seen = set()
                    for c in codes:
                        replacement = row.code if (c and c.strip().lower() == old_lower) else c
                        key = replacement.strip().lower() if replacement else ""
                        if key and key not in seen:
                            seen.add(key)
                            updated_codes.append(replacement)
                    sup.order_codes = updated_codes
            db.execute(
                update(Task)
                .where(Task.report_os == old_code)
                .values(report_os=row.code)
                .execution_options(skip_board_scope=True)
            )

        commit_catalog(db)
        return order_payload(row)

    @router.delete("/orders/{identity}")
    def delete_order(identity: int, user=Depends(current_user), db=Depends(get_db)):
        require_admin(user)
        row = get_catalog_row(db, CatalogOrder, identity)
        if db.scalar(select(CatalogProject.id).where(CatalogProject.order_id == identity).limit(1)) is not None:
            fail("Exclua ou transfira os projetos vinculados antes de excluir esta O.S.", 409)
        linked_task = select(Task.id).where(Task.report_os == row.code).limit(1)
        if db.scalar(linked_task.execution_options(skip_board_scope=True)) is not None:
            fail("Esta O.S. está vinculada a cards e não pode ser excluída.", 409)

        old_lower = row.code.strip().lower()
        for linked_board in db.scalars(select(Board).where(func.lower(Board.order_code) == old_lower)):
            if linked_board.id == 1:
                linked_board.order_code = None
                continue
            has_board_tasks = db.scalar(
                select(Task.id)
                .where(Task.board_id == linked_board.id)
                .limit(1)
                .execution_options(skip_board_scope=True)
            )
            linked_board.order_code = None
            if has_board_tasks is None:
                linked_board.active = False
                linked_board.name = f"{linked_board.name[:95]} [arquivado #{linked_board.id}]"[:120]

        for sup in db.scalars(select(Supplier)):
            codes = list(sup.order_codes or [])
            if any(c and c.strip().lower() == old_lower for c in codes):
                sup.order_codes = [c for c in codes if not (c and c.strip().lower() == old_lower)]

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
