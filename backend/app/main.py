import os
import asyncio
import secrets
import time
import json
import logging
from contextlib import asynccontextmanager
from uuid import uuid4
from collections import defaultdict
from datetime import datetime, timedelta, timezone, date
import re

from fastapi import FastAPI, Depends, Request, Response, Query, HTTPException
from fastapi.responses import JSONResponse, StreamingResponse
from fastapi.exceptions import RequestValidationError
from fastapi.security import HTTPBasic, HTTPBasicCredentials
from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.orm import Session as ORMSession
from sqlalchemy.orm.exc import StaleDataError
from argon2.exceptions import VerificationError, InvalidHashError
from .db import SessionLocal, get_db
from .catalog import catalog_router, resolve_card_project, validate_service
from .email_notifications import deliver_due_email_notifications, smtp_settings
from .push_notifications import (
    deliver_due_push_notifications,
    encrypt_subscription,
    endpoint_hash,
    push_settings,
    validate_subscription_payload,
)
from .audit_trail import changes, field_changes, visible_details
from .automation import run_automations, run_due_scheduled_automations
from .filter_subscriptions import (
    initialize_matches,
    next_run,
    run_due_filter_subscriptions,
    subscription_payload,
    utc_now,
)
from .integrations import development_metadata, get_webhook_adapter, safe_url, task_ids
from .integration_events import record_development_event
from .query_language import apply_query
from .models import (
    User,
    Board,
    BoardMember,
    Role,
    Session,
    Supplier,
    CatalogOrder,
    CatalogProject,
    Rate,
    Task,
    Sprint,
    SprintTask,
    SchemaVersion,
    Hours,
    Approval,
    Audit,
    KanbanColumn,
    KanbanSavedView,
    SavedFilter,
    Release,
    Component,
    TaskRelease,
    TaskComponent,
    TaskDependency,
    ResourceCapacity,
    WorkflowTransition,
    AutomationRule,
    Dashboard,
    DashboardWidget,
    DashboardWidgetPosition,
    FilterSubscription,
    DevelopmentEvent,
    CalendarFeedToken,
    UserGroup,
    UserGroupMembership,
    TaskWatcher,
    InAppNotification,
    NotificationPreference,
    PushSubscription,
)
from .manager_access import manager_users_for_order, order_access_by_user, set_manager_orders, validate_manager_orders
from .security import (
    current_user,
    require,
    allowed,
    active_internal_user,
    digest,
    hasher,
    supplier_for,
    PERMISSIONS,
    effective_permissions,
    DEFAULT_ACCOUNT_GRANTS,
    board_list_payload,
    list_visible_boards,
)
from .schemas import (
    Login,
    BoardInput,
    UserProfileInput,
    CredentialsInput,
    ProfessionalAccessInput,
    UserInput,
    ManagerAccessInput,
    SupplierInput,
    ProfessionalInput,
    ProfessionalStatus,
    SupplierCreate,
    RateInput,
    TaskCreate,
    TaskEdit,
    ChecklistUpdate,
    TaskSprintsUpdate,
    TaskSupplierUpdate,
    Move,
    HoursInput,
    Decision,
    SprintInput,
    SprintAction,
    AssignSprint,
    CardSchema,
    FieldValues,
    ReorderItem,
    KanbanColumnCreate,
    KanbanColumnRename,
    KanbanColumnOrder,
    SavedViewInput,
    SavedViewOrder,
    SavedFilterInput,
    TaskScheduleInput,
    ReleaseInput,
    ComponentInput,
    TaskLinkInput,
    CapacityInput,
    CapacityLevelingApply,
    CalendarExportInput,
    WorkflowTransitionInput,
    AutomationRuleInput,
    DashboardInput,
    DashboardWidgetInput,
    DashboardWidgetOrderInput,
    FilterSubscriptionInput,
    UserGroupInput,
    UserGroupMembersInput,
    NotificationPreferenceInput,
    PushSubscriptionInput,
)
from .services import (
    STATUSES,
    validate_board_order,
    fail,
    version,
    audit,
    scoped_tasks,
    get_task,
    task_payload,
    task_payloads_batch,
    responsible_photo_query,
    set_supplier,
    set_internal_assignee,
    assignment,
    current_schema,
    estimate_required,
    validate_fields,
    validate_references,
    move_task,
    cost_cents,
    blocking_path_exists,
    get_column,
    resolve_sprint_ids_from_labels,
    sprint_matches_label,
)

logging.basicConfig(level=logging.INFO, format="%(message)s")
async def automation_scheduler():
    while True:
        try:
            await asyncio.to_thread(run_due_scheduled_automations, SessionLocal)
        except Exception:
            logging.exception("Falha ao processar automações diárias.")
        try:
            await asyncio.to_thread(run_due_filter_subscriptions, SessionLocal)
        except Exception:
            logging.exception("Falha ao processar assinaturas de filtros.")
        try:
            await asyncio.to_thread(deliver_due_email_notifications, SessionLocal)
        except Exception:
            logging.exception("Falha ao processar notificações de e-mail.")
        try:
            await asyncio.to_thread(deliver_due_push_notifications, SessionLocal)
        except Exception:
            logging.exception("Falha ao processar notificações push.")
        await asyncio.sleep(30)


@asynccontextmanager
async def lifespan(_app):
    scheduler_task = asyncio.create_task(automation_scheduler())
    try:
        yield
    finally:
        scheduler_task.cancel()
        try:
            await scheduler_task
        except asyncio.CancelledError:
            pass


app = FastAPI(
    title="Sprintfy",
    version="1.0.0",
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    redoc_url="/api/redoc",
    lifespan=lifespan,
)
PREFIX = "/api/v1"
failures = defaultdict(list)


@app.exception_handler(RequestValidationError)
def invalid_input(request, exc):
    return JSONResponse(
        status_code=422,
        content={
            "detail": {
                "code": "INVALID_INPUT",
                "message": "Confira os campos enviados.",
                "fields": [".".join(map(str, error["loc"])) for error in exc.errors()],
            }
        },
    )


@app.exception_handler(StaleDataError)
def stale(request, exc):
    return JSONResponse(
        status_code=409,
        content={
            "detail": {
                "code": "CONFLICT",
                "message": "Registro alterado por outra sessão. Atualize a página.",
            }
        },
    )


@app.exception_handler(IntegrityError)
def integrity(request, exc):
    return JSONResponse(
        status_code=409,
        content={
            "detail": {
                "code": "CONFLICT",
                "message": "Operação viola um vínculo ou registro único.",
            }
        },
    )


@app.exception_handler(OperationalError)
def unavailable(request, exc):
    return JSONResponse(
        status_code=503,
        content={
            "detail": {
                "code": "DATABASE_UNAVAILABLE",
                "message": "Banco indisponível. Tente novamente.",
            }
        },
    )


@app.middleware("http")
async def request_security(request: Request, call_next):
    if request.method in {"POST", "PUT", "PATCH"}:
        length = request.headers.get("content-length")
        if request.url.path.endswith("/attachments") and length is None:
            return JSONResponse(
                status_code=411,
                content={
                    "detail": {
                        "code": "LENGTH_REQUIRED",
                        "message": "Informe o tamanho do envio.",
                    }
                },
            )
        if length and (not length.isdigit() or int(length) > 6 * 1024 * 1024):
            return JSONResponse(
                status_code=413,
                content={
                    "detail": {
                        "code": "PAYLOAD_TOO_LARGE",
                        "message": "Envio excede o limite de 6 MiB.",
                    }
                },
            )
    origin = request.headers.get("origin")
    if (
        request.method not in {"GET", "HEAD", "OPTIONS"}
        and origin
        and origin.rstrip("/")
        not in {
            str(request.base_url).rstrip("/"),
            *os.getenv("TRUSTED_ORIGINS", "http://127.0.0.1:5173,http://localhost:5173").split(","),
        }
    ):
        return JSONResponse(
            status_code=403,
            content={"detail": {"code": "ORIGIN", "message": "Origem não autorizada."}},
        )
    started = time.monotonic()
    response = await call_next(request)
    if response.status_code in {403, 404} and hasattr(request.state, "actor_id"):
        with ORMSession(request.state.db_bind) as audit_db:
            audit_db.add(
                Audit(
                    actor_id=request.state.actor_id,
                    entity="security",
                    entity_id=request.state.actor_id,
                    action="access_denied",
                    details={"method": request.method, "path": request.url.path},
                )
            )
            audit_db.commit()
    logging.getLogger("os_manager").info(
        json.dumps(
            {
                "event": "request",
                "method": request.method,
                "path": request.url.path,
                "status": response.status_code,
                "duration_ms": int((time.monotonic() - started) * 1000),
            }
        )
    )
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "same-origin"
    cache_control = response.headers.get("Cache-Control", "")
    if "no-store" not in cache_control:
        response.headers["Cache-Control"] = "no-store"
    return response


@app.get(PREFIX + "/health")
def health(db=Depends(get_db)):
    db.execute(select(Role).limit(1))
    return {"status": "ok"}


def require_admin(user):
    if user.role != "admin":
        fail("Somente administradores podem criar quadros e gerenciar seus acessos.", 403, "FORBIDDEN")


def validate_board_members(db, user_ids):
    if not user_ids:
        return
    active_professionals = select(Supplier.user_id).where(Supplier.active.is_(True), Supplier.user_id.is_not(None))
    available = set(db.scalars(select(User.id).where(
        User.id.in_(user_ids), User.active.is_(True),
        (User.role != "supplier") | User.id.in_(active_professionals),
    )))
    if available != set(user_ids):
        fail("Um ou mais usuários selecionados estão indisponíveis.")


@app.get(PREFIX + "/boards")
def boards(user=Depends(current_user), db=Depends(get_db)):
    return board_list_payload(db, user)


def provision_board_columns(db, board_id):
    defaults = list(db.scalars(
        select(KanbanColumn)
        .where(KanbanColumn.board_id == 1)
        .execution_options(skip_board_scope=True)
        .order_by(KanbanColumn.view_order)
    ))
    previous_board = db.info.get("board_id")
    db.info["board_id"] = board_id
    try:
        for column in defaults:
            db.add(KanbanColumn(
                board_id=board_id,
                key=column.key,
                title=column.title,
                is_system=column.is_system,
                category=column.category,
                workflow_order=column.workflow_order,
                view_order=column.view_order,
                wip_limit=column.wip_limit,
            ))
        if not any(column.key == "backlog_sprint" for column in defaults):
            db.add(KanbanColumn(
                board_id=board_id,
                key="backlog_sprint",
                title="Backlog Sprint",
                is_system=True,
                category="todo",
                workflow_order=50,
                view_order=1,
            ))
        if not any(column.key == "custom_blocked" or column.title.strip().casefold() == "bloqueio" for column in defaults):
            db.add(KanbanColumn(
                board_id=board_id,
                key="custom_blocked",
                title="Bloqueio",
                is_system=False,
                category="in_progress",
                workflow_order=max((column.workflow_order for column in defaults), default=0) + 100,
                view_order=max((column.view_order for column in defaults), default=-1) + 1,
            ))
        db.flush()
    finally:
        db.info["board_id"] = previous_board


@app.post(PREFIX + "/boards", status_code=201)
def create_board(data: BoardInput, user=Depends(current_user), db=Depends(get_db)):
    internal_manager(user)
    member_ids = list(dict.fromkeys(data.user_ids))
    if user.role == "manager" and user.id not in member_ids:
        member_ids.append(user.id)
    validate_board_members(db, member_ids)
    duplicate = db.scalar(select(Board.id).where(func.lower(Board.name) == data.name.lower()))
    if duplicate:
        fail("Já existe um quadro com esse nome.", 409, "DUPLICATE_BOARD")
    row = Board(name=data.name, description=data.description, order_code=data.order_code, author_id=user.id)
    db.add(row)
    db.flush()
    for identity in member_ids:
        db.add(BoardMember(board_id=row.id, user_id=identity, granted_by=user.id))
    for identity in manager_users_for_order(db, row.order_code):
        if identity not in member_ids:
            db.add(BoardMember(board_id=row.id, user_id=identity, granted_by=user.id))
            member_ids.append(identity)
    if row.order_code:
        for professional in db.scalars(select(Supplier).where(Supplier.active.is_(True), Supplier.user_id.is_not(None))):
            if professional.user_id not in member_ids and any(code and code.strip().lower() == row.order_code.strip().lower() for code in (professional.order_codes or [])):
                db.add(BoardMember(board_id=row.id, user_id=professional.user_id, granted_by=user.id))
    provision_board_columns(db, row.id)
    previous_board = db.info.get("board_id")
    db.info["board_id"] = row.id
    try:
        audit(db, user, "board", row.id, "created", name=row.name, members=member_ids)
        db.commit()
    finally:
        db.info["board_id"] = previous_board
    return next(board for board in board_list_payload(db, user) if board["id"] == row.id)


@app.put(PREFIX + "/boards/{identity}")
def update_board(identity: int, data: BoardInput, user=Depends(current_user), db=Depends(get_db)):
    internal_manager(user)
    row = db.get(Board, identity)
    if not row or not row.active:
        fail("Quadro não encontrado.", 404, "NOT_FOUND")
    if user.role == "manager":
        is_member = db.scalar(select(BoardMember.board_id).where(BoardMember.board_id == identity, BoardMember.user_id == user.id))
        if not is_member:
            fail("Quadro não encontrado.", 404, "NOT_FOUND")
    member_ids = list(dict.fromkeys(data.user_ids))
    if user.role == "manager" and user.id not in member_ids:
        member_ids.append(user.id)
    validate_board_members(db, member_ids)
    duplicate = db.scalar(select(Board.id).where(func.lower(Board.name) == data.name.lower(), Board.id != identity))
    if duplicate:
        fail("Já existe um quadro com esse nome.", 409, "DUPLICATE_BOARD")
    before = {"name": row.name, "description": row.description}
    row.name, row.description = data.name, data.description
    if data.order_code is not None:
        row.order_code = data.order_code
    if data.professional_ids is not None and row.order_code:
        target_code = row.order_code.strip()
        target_lower = target_code.lower()
        wanted_prof_ids = set(data.professional_ids)
        for sup in db.scalars(select(Supplier).where(Supplier.active.is_(True))):
            current_codes = list(sup.order_codes or [])
            has_code = any(c and c.strip().lower() == target_lower for c in current_codes)
            if sup.id in wanted_prof_ids:
                if not has_code:
                    sup.order_codes = [*current_codes, target_code]
                if sup.user_id and sup.user_id not in member_ids:
                    member_ids.append(sup.user_id)
            elif has_code:
                sup.order_codes = [c for c in current_codes if not (c and c.strip().lower() == target_lower)]
                if sup.user_id and sup.user_id in member_ids:
                    member_ids = [uid for uid in member_ids if uid != sup.user_id]
        member_ids = list(dict.fromkeys(member_ids))
        validate_board_members(db, member_ids)
    db.query(BoardMember).filter(BoardMember.board_id == identity).delete(synchronize_session=False)
    for member_id in member_ids:
        db.add(BoardMember(board_id=identity, user_id=member_id, granted_by=user.id))
    audit(db, user, "board", identity, "updated", before=before, after={"name": row.name, "description": row.description, "members": member_ids})
    db.commit()
    return next(board for board in board_list_payload(db, user) if board["id"] == identity)


@app.get(PREFIX + "/boards/eligible-professionals")
def board_eligible_professionals(user=Depends(current_user), db=Depends(get_db)):
    internal_manager(user)
    rows = list(db.scalars(select(Supplier).where(Supplier.active.is_(True)).order_by(Supplier.name, Supplier.id)))
    return [
        {
            "id": row.id,
            "name": row.name,
            "function": row.function,
            "user_id": row.user_id,
            "order_codes": row.order_codes or [],
        }
        for row in rows
    ]


@app.get(PREFIX + "/boards/eligible-members")
def board_eligible_members(user=Depends(current_user), db=Depends(get_db)):
    internal_manager(user)
    active_suppliers = {
        row.user_id: row.name
        for row in db.scalars(select(Supplier).where(Supplier.active.is_(True), Supplier.user_id.is_not(None)))
    }
    rows = list(db.scalars(select(User).where(User.active.is_(True)).order_by(User.username, User.id)))
    return [
        {
            "id": row.id,
            "username": row.username,
            "role": row.role,
            "active": row.active,
            "professional_name": active_suppliers.get(row.id),
        }
        for row in rows
        if row.role != "supplier" or row.id in active_suppliers
    ]


@app.delete(PREFIX + "/boards/{identity}/members/{member_user_id}")
def remove_board_member(identity: int, member_user_id: int, user=Depends(current_user), db=Depends(get_db)):
    internal_manager(user)
    row = db.get(Board, identity)
    if not row or not row.active:
        fail("Quadro não encontrado.", 404, "NOT_FOUND")
    if user.role == "manager":
        is_member = db.scalar(select(BoardMember.board_id).where(BoardMember.board_id == identity, BoardMember.user_id == user.id))
        if not is_member:
            fail("Quadro não encontrado.", 404, "NOT_FOUND")
        if member_user_id == user.id:
            fail("Não é permitido remover o próprio acesso ao quadro.", 409)
    membership = db.get(BoardMember, (identity, member_user_id))
    if not membership:
        fail("Acesso não encontrado neste quadro.", 404, "NOT_FOUND")
    db.delete(membership)
    if row.order_code:
        code_lower = row.order_code.strip().lower()
        sup = db.scalar(select(Supplier).where(Supplier.user_id == member_user_id))
        if sup and sup.order_codes:
            sup.order_codes = [c for c in sup.order_codes if not (c and c.strip().lower() == code_lower)]
    audit(db, user, "board", identity, "member_removed", removed_user_id=member_user_id)
    db.commit()
    return next(board for board in board_list_payload(db, user) if board["id"] == identity)


@app.delete(PREFIX + "/boards/{identity}/professionals/{supplier_id}")
def remove_board_professional(identity: int, supplier_id: int, user=Depends(current_user), db=Depends(get_db)):
    internal_manager(user)
    row = db.get(Board, identity)
    if not row or not row.active:
        fail("Quadro não encontrado.", 404, "NOT_FOUND")
    if user.role == "manager":
        is_member = db.scalar(select(BoardMember.board_id).where(BoardMember.board_id == identity, BoardMember.user_id == user.id))
        if not is_member:
            fail("Quadro não encontrado.", 404, "NOT_FOUND")
    sup = db.get(Supplier, supplier_id)
    if not sup:
        fail("Profissional não encontrado.", 404, "NOT_FOUND")
    if row.order_code and sup.order_codes:
        code_lower = row.order_code.strip().lower()
        sup.order_codes = [c for c in sup.order_codes if not (c and c.strip().lower() == code_lower)]
    if sup.user_id:
        membership = db.get(BoardMember, (identity, sup.user_id))
        if membership:
            db.delete(membership)
    audit(db, user, "board", identity, "professional_removed", removed_supplier_id=supplier_id)
    db.commit()
    return next(board for board in board_list_payload(db, user) if board["id"] == identity)


@app.delete(PREFIX + "/boards/{identity}")
def delete_board(identity: int, user=Depends(current_user), db=Depends(get_db)):
    internal_manager(user)
    query = select(Board).where(Board.id == identity, Board.active.is_(True))
    if user.role == "manager":
        query = query.where(Board.id.in_(select(BoardMember.board_id).where(BoardMember.user_id == user.id)))
    row = db.scalar(query.with_for_update())
    if not row or not row.active:
        fail("Quadro não encontrado.", 404, "NOT_FOUND")
    active_count = db.scalar(select(func.count(Board.id)).where(Board.active.is_(True))) or 0
    if active_count <= 1:
        fail("Mantenha ao menos um quadro ativo no sistema.", 409, "LAST_ACTIVE_BOARD")
    row.active = False
    audit(db, user, "board", identity, "deleted", name=row.name)
    db.commit()
    return {"ok": True}


@app.post(PREFIX + "/auth/login")
def login(data: Login, request: Request, response: Response, db=Depends(get_db)):
    key = (request.client.host, data.username.casefold())
    failures[key] = [instant for instant in failures[key] if instant > time.monotonic() - 300]
    if len(failures[key]) >= 10:
        fail("Muitas tentativas. Aguarde cinco minutos.", 429, "RATE_LIMIT")
    user = db.scalar(select(User).where(User.username == data.username))
    valid = False
    try:
        valid = hasher.verify(user.password_hash if user else DUMMY_HASH, data.password)
    except (VerificationError, InvalidHashError):
        pass
    if not valid or not user or not user.active:
        failures[key].append(time.monotonic())
        fail("Credenciais inválidas.", 401, "INVALID_CREDENTIALS")
    if user.role == "supplier":
        professional = supplier_for(db, user)
        if not professional or not professional.active:
            fail("Peça ao administrador para vincular sua conta a um profissional ativo.", 403, "PROFESSIONAL_ACCESS_DENIED")
        if not list_visible_boards(db, user):
            fail("Peça ao administrador para liberar seu acesso a um quadro ativo.", 403, "BOARD_ACCESS_DENIED")
    failures.pop(key, None)
    token, csrf = secrets.token_urlsafe(48), secrets.token_urlsafe(32)
    db.add(
        Session(
            token_hash=digest(token),
            user_id=user.id,
            csrf=csrf,
            expires=(datetime.now(timezone.utc) + timedelta(hours=8)).isoformat(),
        )
    )
    db.commit()
    response.set_cookie(
        "session",
        token,
        httponly=True,
        secure=os.getenv("COOKIE_SECURE", "false").lower() == "true",
        samesite="strict",
        max_age=28800,
        path="/api",
    )
    visible_boards = board_list_payload(db, user)
    return {
        "id": user.id,
        "username": user.username,
        "role": user.role,
        "permissions": sorted(effective_permissions(user)),
        "csrf": csrf,
        "boards": visible_boards,
        "active_board_id": visible_boards[0]["id"] if visible_boards else 1,
    }


DUMMY_HASH = hasher.hash(secrets.token_urlsafe(32))


@app.get(PREFIX + "/auth/me")
def me(request: Request, user=Depends(current_user), db=Depends(get_db)):
    return {
        "id": user.id,
        "username": user.username,
        "display_name": user.display_name or "",
        "photo_url": f"{PREFIX}/me/profile/photo?v={user.profile_photo_version}"
        if user.profile_photo and user.profile_photo_type
        else None,
        "role": user.role,
        "permissions": sorted(effective_permissions(user)),
        "csrf": request.state.session.csrf,
        "boards": board_list_payload(db, user),
        "active_board_id": request.state.board_id,
    }


def profile_payload(user):
    return {
        "username": user.username,
        "display_name": user.display_name or "",
        "contact_email": user.contact_email or "",
        "contact_phone": user.contact_phone or "",
        "photo_url": f"{PREFIX}/me/profile/photo?v={user.profile_photo_version}"
        if user.profile_photo
        else None,
    }


@app.get(PREFIX + "/me/profile")
def get_my_profile(user=Depends(current_user)):
    return profile_payload(user)


@app.put(PREFIX + "/me/profile")
def update_my_profile(
    data: UserProfileInput,
    user=Depends(current_user),
    db=Depends(get_db),
):
    changed_fields = [
        name
        for name, value in (
            ("display_name", data.display_name),
            ("contact_email", data.contact_email.lower()),
            ("contact_phone", data.contact_phone),
        )
        if getattr(user, name) != (value or None)
    ]
    user.display_name = data.display_name or None
    user.contact_email = data.contact_email.lower() or None
    user.contact_phone = data.contact_phone or None
    if changed_fields:
        audit(db, user, "user_profile", user.id, "updated", fields=changed_fields)
        db.commit()
    return profile_payload(user)


def validate_account_password(role, password):
    if role in {"supplier", "manager"} and not re.fullmatch(
        r"(?=.*[A-Za-z])(?=.*[0-9])[A-Za-z0-9]{8,256}", password
    ):
        fail("Use pelo menos 8 caracteres, com letras e números.")


def ensure_username_available(db, username, identity=None):
    query = select(User.id).where(or_(User.username == username, User.initial_username == username))
    if identity is not None:
        query = query.where(User.id != identity)
    if db.scalar(query.limit(1)) is not None:
        fail("Este nome de usuário já está em uso ou reservado.", 409)


@app.put(PREFIX + "/me/credentials")
def update_my_credentials(
    data: CredentialsInput, request: Request, user=Depends(current_user), db=Depends(get_db)
):
    db.refresh(user, with_for_update=True)
    try:
        valid = hasher.verify(user.password_hash, data.current_password)
    except (VerificationError, InvalidHashError):
        valid = False
    if not valid:
        fail("Senha atual incorreta.")
    ensure_username_available(db, data.username, user.id)
    if data.new_password is not None:
        validate_account_password(user.role, data.new_password)
    user.initial_username = user.initial_username or user.username
    user.initial_password_hash = user.initial_password_hash or user.password_hash
    user.username = data.username
    if data.new_password is not None:
        user.password_hash = hasher.hash(data.new_password)
    db.execute(delete(Session).where(
        Session.user_id == user.id, Session.token_hash != request.state.session.token_hash
    ))
    audit(db, user, "user", user.id, "credentials_updated")
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        fail("Este nome de usuário já está em uso.", 409)
    return profile_payload(user)


@app.get(PREFIX + "/tasks/{identity}/responsible-photo")
def get_responsible_photo(identity: int, user=Depends(current_user), db=Depends(get_db)):
    visible_boards = [board.id for board in list_visible_boards(db, user)]
    query = select(Task).execution_options(skip_board_scope=True).where(
        Task.id == identity, Task.board_id.in_(visible_boards), Task.archived.is_(False),
    )
    if user.role == "supplier":
        professional = supplier_for(db, user)
        query = query.where(Task.supplier_id == (professional.id if professional else -1))
    task = db.scalar(query)
    if not task:
        fail("Foto de perfil não encontrada.", 404, "NOT_FOUND")
    row = db.execute(responsible_photo_query(task).with_only_columns(
        User.profile_photo, User.profile_photo_type
    )).one_or_none()
    if not row or not row.profile_photo or not row.profile_photo_type:
        fail("Foto de perfil não encontrada.", 404, "NOT_FOUND")
    return Response(
        content=row.profile_photo, media_type=row.profile_photo_type,
        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
    )


@app.get(PREFIX + "/suppliers/{identity}/photo")
def get_supplier_photo(identity: int, user=Depends(current_user), db=Depends(get_db)):
    supplier = db.get(Supplier, identity)
    if not supplier or not supplier.user_id:
        fail("Foto de perfil não encontrada.", 404, "NOT_FOUND")
    row = db.execute(
        select(User.profile_photo, User.profile_photo_type).where(User.id == supplier.user_id)
    ).first()
    if not row or not row.profile_photo or not row.profile_photo_type:
        fail("Foto de perfil não encontrada.", 404, "NOT_FOUND")
    return Response(
        content=row.profile_photo,
        media_type=row.profile_photo_type,
        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
    )


@app.get(PREFIX + "/me/profile/photo")
def get_my_profile_photo(user=Depends(current_user)):
    if not user.profile_photo or not user.profile_photo_type:
        fail("Foto de perfil não encontrada.", 404, "NOT_FOUND")
    return Response(
        content=user.profile_photo,
        media_type=user.profile_photo_type,
        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
    )


@app.put(PREFIX + "/me/profile/photo")
async def update_my_profile_photo(
    request: Request,
    user=Depends(current_user),
    db=Depends(get_db),
):
    content_type = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    allowed_types = {
        "image/jpeg": lambda body: body.startswith(b"\xff\xd8\xff"),
        "image/png": lambda body: body.startswith(b"\x89PNG\r\n\x1a\n"),
        "image/webp": lambda body: body.startswith(b"RIFF") and body[8:12] == b"WEBP",
    }
    body = await request.body()
    if len(body) > 2 * 1024 * 1024:
        fail("A foto deve ter até 2 MiB.", 413)
    if not body:
        fail("Selecione uma foto de perfil.")
    validator = allowed_types.get(content_type)
    if not validator or not validator(body):
        fail("Envie uma imagem JPG, PNG ou WebP válida.")
    user.profile_photo = body
    user.profile_photo_type = content_type
    user.profile_photo_version = (user.profile_photo_version or 0) + 1
    audit(db, user, "user_profile", user.id, "photo_updated", media_type=content_type, size=len(body))
    db.commit()
    return profile_payload(user)


@app.delete(PREFIX + "/me/profile/photo")
def delete_my_profile_photo(user=Depends(current_user), db=Depends(get_db)):
    if user.profile_photo:
        user.profile_photo = None
        user.profile_photo_type = None
        user.profile_photo_version = (user.profile_photo_version or 0) + 1
        audit(db, user, "user_profile", user.id, "photo_removed")
        db.commit()
    return profile_payload(user)


@app.post(PREFIX + "/auth/logout")
def logout(request: Request, response: Response, user=Depends(current_user), db=Depends(get_db)):
    db.delete(request.state.session)
    db.commit()
    response.delete_cookie("session", path="/api")
    return {"ok": True}


@app.get(PREFIX + "/users")
def users(user=Depends(current_user), db=Depends(get_db)):
    require(user, "manage_users")
    manager_orders = order_access_by_user(db)
    return [
        {
            "id": row.id,
            "username": row.username,
            "role": row.role,
            "grants": row.grants,
            "active": row.active,
            "order_ids": manager_orders.get(row.id, []),
        }
        for row in db.scalars(select(User).order_by(User.id))
    ]


@app.get(PREFIX + "/permissions")
def permissions(user=Depends(current_user)):
    require(user, "manage_users")
    return sorted(PERMISSIONS)


def user_group_ids(db, user):
    return set()


def shared_with_user(row, user, db):
    return user.role in {"admin", "manager"} and row.shared and user.role in (row.shared_roles or [])


def validate_shared_groups(db, identity_list):
    if identity_list:
        fail("Compartilhamento por grupos foi descontinuado. Selecione os perfis de acesso.")


@app.get(PREFIX + "/directory/groups")
def directory_groups(user=Depends(current_user)):
    return []


@app.get(PREFIX + "/user-groups")
def list_user_groups(user=Depends(current_user)):
    require_admin(user)
    return []


@app.post(PREFIX + "/user-groups")
@app.put(PREFIX + "/user-groups/{identity}")
@app.put(PREFIX + "/user-groups/{identity}/members")
def retired_user_groups(identity: int | None = None, user=Depends(current_user)):
    require_admin(user)
    fail("Grupos internos foram descontinuados.", 410)


def sync_professional_order_boards(db, actor, professional):
    if not professional.user_id:
        return []
    codes = {code.strip().lower() for code in (professional.order_codes or []) if code and code.strip()} if professional.active else set()
    boards = list(db.scalars(select(Board).where(Board.active.is_(True))))
    allowed_ids = {board.id for board in boards if (board.order_code or "").strip().lower() in codes}
    members = list(db.scalars(select(BoardMember).where(BoardMember.user_id == professional.user_id)))
    current_ids = {member.board_id for member in members}
    for member in members:
        if member.board_id not in allowed_ids:
            db.delete(member)
    added = sorted(allowed_ids - current_ids)
    for identity in added:
        db.add(BoardMember(board_id=identity, user_id=professional.user_id, granted_by=actor.id))
    return added


def activate_professional_access(db, actor, account, professional_id):
    if account.role != "supplier" or not account.active:
        fail("Selecione uma conta de profissional ativa.")
    professional = db.get(Supplier, professional_id, with_for_update=True)
    if not professional or not professional.active:
        fail("Selecione um profissional ativo.")
    if not professional.order_codes:
        fail("Vincule o profissional a uma O.S. em Profissionais antes de liberar o acesso.")
    if professional.user_id not in (None, account.id):
        fail("O profissional já está vinculado a outra conta.", 409)
    linked = supplier_for(db, account)
    if linked and linked.id != professional.id:
        fail("A conta já está vinculada a outro profissional.", 409)
    professional.user_id = account.id
    added = sync_professional_order_boards(db, actor, professional)
    audit(db, actor, "user", account.id, "professional_access_enabled", professional_id=professional.id, order_board_ids=added)


@app.put(PREFIX + "/users/{identity}/professional-access")
def configure_professional_access(identity: int, data: ProfessionalAccessInput, user=Depends(current_user), db=Depends(get_db)):
    require_admin(user)
    account = db.get(User, identity, with_for_update=True)
    if not account:
        fail("Usuário não encontrado.", 404)
    activate_professional_access(db, user, account, data.professional_id)
    db.commit()
    return {"ok": True}


@app.post(PREFIX + "/users", status_code=201)
def create_user(data: UserInput, user=Depends(current_user), db=Depends(get_db)):
    require(user, "manage_users")
    if (
        user.role != "admin"
        or data.role not in {"admin", "manager", "supplier"}
        or set(data.grants) - PERMISSIONS
    ):
        fail("Somente administrador pode atribuir acessos válidos.", 403)
    if data.role == "supplier" and data.grants:
        fail("Profissional não pode receber permissões internas.")
    if data.role != "admin" and "approve_hours" in data.grants:
        fail("Aprovação de horas é exclusiva do administrador.", 403)
    has_professional_access = data.role == "supplier"
    if data.order_ids is not None:
        if data.role != "manager" or data.board_id is not None:
            fail("Selecione O.S. apenas para contas de gestor, sem combinar com um quadro individual.")
        if not data.order_ids:
            fail("Selecione ao menos uma O.S. para o gestor.")
        validate_manager_orders(db, data.order_ids)
    if has_professional_access and not data.professional_id:
        fail("Selecione o cadastro profissional para criar esta conta.")
    if has_professional_access and data.board_id is not None:
        fail("O acesso profissional aos quadros é definido pelas O.S. do cadastro.")
    if data.professional_id is not None and data.role != "supplier":
        fail("Somente contas de profissional podem ser vinculadas a um cadastro profissional.")
    internal_board = None
    if data.role == "manager" and data.board_id is not None:
        internal_board = db.get(Board, data.board_id, with_for_update=True)
        if not internal_board or not internal_board.active:
            fail("Selecione um quadro ativo.")
    validate_account_password(data.role, data.password)
    ensure_username_available(db, data.username)
    password_hash = hasher.hash(data.password)
    row = User(
        username=data.username,
        password_hash=password_hash,
        initial_username=data.username,
        initial_password_hash=password_hash,
        role=data.role,
        grants=sorted(DEFAULT_ACCOUNT_GRANTS.get(data.role, set()) | set(data.grants)),
    )
    db.add(row)
    try:
        db.flush()
        if has_professional_access:
            activate_professional_access(db, user, row, data.professional_id)
        if internal_board:
            db.add(BoardMember(board_id=internal_board.id, user_id=row.id, granted_by=user.id))
        if data.order_ids is not None:
            set_manager_orders(db, user, row, data.order_ids)
        audit(db, user, "user", row.id, "created", role=row.role, grants=row.grants, order_ids=data.order_ids)
        db.commit()
    except IntegrityError:
        db.rollback()
        fail("Este nome de usuário já está em uso.", 409)
    return {"id": row.id}


@app.post(PREFIX + "/users/{identity}/reset-access")
def reset_user_access(identity: int, user=Depends(current_user), db=Depends(get_db)):
    if user.role != "admin" or identity == user.id:
        fail("Somente um administrador pode restaurar o acesso de outra conta.", 403)
    row = db.get(User, identity, with_for_update=True)
    if not row:
        fail("Usuário não encontrado.", 404)
    if row.initial_username and row.initial_password_hash:
        ensure_username_available(db, row.initial_username, row.id)
        row.username = row.initial_username
        row.password_hash = row.initial_password_hash
    db.execute(delete(Session).where(Session.user_id == row.id))
    audit(db, user, "user", row.id, "access_reset")
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        fail("O nome de usuário inicial está em uso.", 409)
    return {"id": row.id, "username": row.username}


@app.put(PREFIX + "/users/{identity}/manager-access")
def configure_manager_access(identity: int, data: ManagerAccessInput, user=Depends(current_user), db=Depends(get_db)):
    require_admin(user)
    account = db.get(User, identity, with_for_update=True)
    if not account or account.role != "manager":
        fail("Selecione uma conta de gestor válida.", 404)
    if "approve_hours" in data.grants:
        fail("Aprovação de horas é exclusiva do administrador.", 403)
    if set(data.grants) - PERMISSIONS:
        fail("Permissões inválidas.")
    before_grants = list(account.grants)
    before_orders = set_manager_orders(db, user, account, data.order_ids)
    account.grants = sorted(set(data.grants))
    audit(db, user, "user", account.id, "manager_access_changed", before={"grants": before_grants, "order_ids": before_orders}, after={"grants": account.grants, "order_ids": sorted(data.order_ids)})
    db.commit()
    return {"ok": True}


@app.put(PREFIX + "/users/{identity}/grants")
def update_grants(identity: int, grants: list[str], user=Depends(current_user), db=Depends(get_db)):
    if user.role != "admin":
        fail("Somente administrador configura permissões.", 403)
    row = db.get(User, identity)
    if not row:
        fail("Usuário não encontrado.", 404)
    if row.role != "admin" and "approve_hours" in grants:
        fail("Aprovação de horas é exclusiva do administrador.", 403)
    if set(grants) - PERMISSIONS or row.role == "supplier":
        fail("Permissões inválidas.")
    row.grants = grants
    audit(db, user, "user", row.id, "grants_changed", grants=grants)
    db.commit()
    return {"ok": True}


def supplier_payload(db, user, row):
    photo_version = None
    if row.user_id:
        photo_version = db.scalar(
            select(User.profile_photo_version).where(
                User.id == row.user_id,
                User.profile_photo.is_not(None),
                User.profile_photo_type.is_not(None),
            )
        )
    result = {
        "id": row.id,
        "name": row.name,
        "function": row.function,
        "email": row.email,
        "order_codes": row.order_codes or [],
        "active": row.active,
        "user_id": row.user_id,
        "photo_url": f"{PREFIX}/suppliers/{row.id}/photo?v={photo_version}" if photo_version is not None else None,
    }
    if user.role in {"admin", "manager"} and allowed(user, "view_financial"):
        rate = db.scalar(select(Rate).where(Rate.supplier_id == row.id).order_by(Rate.id.desc()))
        result["rate_cents"] = rate.cents if rate else None
    return result


@app.get(PREFIX + "/boards/{identity}/suppliers")
def board_suppliers(identity: int, assignable: bool = False, user=Depends(current_user), db=Depends(get_db)):
    board = next((row for row in list_visible_boards(db, user) if row.id == identity), None)
    if board is None:
        fail("Quadro não encontrado.", 404, "NOT_FOUND")
    member_ids = set(db.scalars(select(BoardMember.user_id).where(BoardMember.board_id == identity)))
    active_member_ids = set(db.scalars(select(User.id).where(User.id.in_(member_ids), User.active.is_(True)))) if assignable else member_ids
    order_code = (board.order_code or "").strip().lower()
    query = select(Supplier).where(Supplier.active.is_(True))
    if user.role == "supplier":
        query = query.where(Supplier.user_id == user.id)
    rows = db.scalars(query.order_by(Supplier.name, Supplier.id))
    return [
        supplier_payload(db, user, row)
        for row in rows
        if (row.user_id in active_member_ids and order_code and any(code and code.strip().lower() == order_code for code in (row.order_codes or [])) if assignable else row.user_id in member_ids or (
            order_code and any(code and code.strip().lower() == order_code for code in (row.order_codes or []))
        ))
    ]


@app.get(PREFIX + "/suppliers")
def suppliers(
    q: str = "",
    active: bool | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=200),
    user=Depends(current_user),
    db=Depends(get_db),
):
    query = select(Supplier)
    if user.role == "supplier":
        query = query.where(Supplier.user_id == user.id)
    if q:
        query = query.where(Supplier.name.contains(q, autoescape=True))
    if active is not None:
        query = query.where(Supplier.active == active)
    supplier_rows = list(db.scalars(query.order_by(Supplier.name).offset(offset).limit(limit)))
    if not supplier_rows:
        return []
    rates_by_supplier: dict[int, int] = {}
    can_view_financial = user.role in {"admin", "manager"} and allowed(user, "view_financial")
    if can_view_financial:
        supplier_ids = [row.id for row in supplier_rows]
        for rate in db.scalars(
            select(Rate).where(Rate.supplier_id.in_(supplier_ids)).order_by(Rate.supplier_id, Rate.id.desc())
        ):
            if rate.supplier_id not in rates_by_supplier:
                rates_by_supplier[rate.supplier_id] = rate.cents
    user_ids = [row.user_id for row in supplier_rows if row.user_id is not None]
    photo_versions_by_user: dict[int, int] = {}
    if user_ids:
        photo_versions_by_user = dict(
            db.execute(
                select(User.id, User.profile_photo_version).where(
                    User.id.in_(user_ids),
                    User.profile_photo.is_not(None),
                    User.profile_photo_type.is_not(None),
                )
            ).all()
        )
    results = []
    for row in supplier_rows:
        photo_version = photo_versions_by_user.get(row.user_id) if row.user_id is not None else None
        item = {
            "id": row.id,
            "name": row.name,
            "function": row.function,
            "email": row.email,
            "order_codes": row.order_codes or [],
            "active": row.active,
            "user_id": row.user_id,
            "photo_url": f"{PREFIX}/suppliers/{row.id}/photo?v={photo_version}" if photo_version is not None else None,
        }
        if can_view_financial:
            item["rate_cents"] = rates_by_supplier.get(row.id)
        results.append(item)
    return results


def professional_payload(row, rate_cents):
    return {
        "id": row.id, "name": row.name, "email": row.email, "function": row.function,
        "seniority": row.seniority, "max_hours": row.max_hours, "order_codes": row.order_codes or [],
        "active": row.active, "user_id": row.user_id, "rate_cents": rate_cents,
    }


def current_professional_rate(db, identity):
    return db.scalar(select(Rate.cents).where(Rate.supplier_id == identity).order_by(Rate.id.desc()).limit(1))


def set_professional_rate(db, user, row, cents):
    previous = current_professional_rate(db, row.id)
    if cents is None or cents == previous:
        return previous
    reason = "Atualização no cadastro de profissionais" if previous is not None else "Tarifa inicial"
    db.add(Rate(supplier_id=row.id, cents=cents, author_id=user.id, reason=reason))
    audit(db, user, "supplier", row.id, "rate_created", cents=cents, reason=reason)
    return cents


def validate_professional_account(db, user_id):
    if user_id is None:
        return
    account = db.get(User, user_id)
    if not account or account.role != "supplier":
        fail("Selecione uma conta de profissional.")
    if db.scalar(select(Supplier.id).where(Supplier.user_id == user_id)):
        fail("Essa conta já está vinculada a outro profissional.", 409)


@app.get(PREFIX + "/professionals")
def list_professionals(user=Depends(current_user), db=Depends(get_db)):
    require_admin(user)
    rate = select(Rate.cents).where(Rate.supplier_id == Supplier.id).order_by(Rate.id.desc()).limit(1).scalar_subquery()
    return [professional_payload(row, cents) for row, cents in db.execute(select(Supplier, rate).order_by(Supplier.name, Supplier.id))]


@app.post(PREFIX + "/professionals", status_code=201)
def create_professional(data: ProfessionalInput, user=Depends(current_user), db=Depends(get_db)):
    require_admin(user)
    validate_professional_account(db, data.user_id)
    row = Supplier(**data.model_dump(exclude={"rate_cents"}))
    db.add(row)
    db.flush()
    cents = set_professional_rate(db, user, row, data.rate_cents)
    granted_boards = sync_professional_order_boards(db, user, row)
    audit(db, user, "supplier", row.id, "professional_created", granted_board_ids=granted_boards)
    db.commit()
    return professional_payload(row, cents)


@app.put(PREFIX + "/professionals/{identity}")
def update_professional(identity: int, data: ProfessionalInput, user=Depends(current_user), db=Depends(get_db)):
    require_admin(user)
    row = db.get(Supplier, identity, with_for_update=True)
    if not row:
        fail("Profissional não encontrado.", 404)
    previous_active = row.active
    changes = data.model_dump(exclude={"user_id", "rate_cents"})
    if data.user_id is not None and data.user_id != row.user_id:
        if row.user_id is not None:
            fail("O vínculo de uma conta já atribuída é imutável.")
        validate_professional_account(db, data.user_id)
        changes["user_id"] = data.user_id
    for field, value in changes.items():
        setattr(row, field, value)
    cents = set_professional_rate(db, user, row, data.rate_cents)
    granted_boards = sync_professional_order_boards(db, user, row)
    audit(db, user, "supplier", row.id, "professional_updated", previous_active=previous_active, active=row.active, granted_board_ids=granted_boards)
    db.commit()
    return professional_payload(row, cents)


@app.patch(PREFIX + "/professionals/{identity}/status")
def update_professional_status(identity: int, data: ProfessionalStatus, user=Depends(current_user), db=Depends(get_db)):
    require_admin(user)
    row = db.get(Supplier, identity)
    if not row:
        fail("Profissional não encontrado.", 404)
    previous_active = row.active
    row.active = data.active
    sync_professional_order_boards(db, user, row)
    audit(db, user, "supplier", row.id, "professional_updated", previous_active=previous_active, active=row.active)
    db.commit()
    return professional_payload(row, current_professional_rate(db, identity))


@app.post(PREFIX + "/suppliers", status_code=201)
def create_supplier(data: SupplierCreate, user=Depends(current_user), db=Depends(get_db)):
    require(user, "manage_suppliers")
    if user.role not in {"admin", "manager"}:
        fail("Cadastro exige administrador ou gestor autorizado.", 403)
    if data.user_id:
        linked = db.get(User, data.user_id)
        if not linked or linked.role != "supplier":
            fail("Vínculo exige conta de profissional.")
    if data.active and data.initial_rate_cents is None:
        fail("Profissional ativo exige tarifa inicial.")
    if data.initial_rate_cents is not None:
        require(user, "change_rates")
    row = Supplier(**data.model_dump(exclude={"initial_rate_cents"}))
    db.add(row)
    db.flush()
    if data.initial_rate_cents is not None:
        db.add(
            Rate(
                supplier_id=row.id,
                cents=data.initial_rate_cents,
                author_id=user.id,
                reason="Tarifa inicial",
            )
        )
    audit(db, user, "supplier", row.id, "created")
    db.commit()
    return supplier_payload(db, user, row)


@app.put(PREFIX + "/suppliers/{identity}")
def edit_supplier(
    identity: int, data: SupplierInput, user=Depends(current_user), db=Depends(get_db)
):
    require(user, "manage_suppliers")
    if user.role not in {"admin", "manager"}:
        fail("Sem autorização.", 403)
    row = db.get(Supplier, identity)
    if not row:
        fail("Profissional não encontrado.", 404)
    if row.user_id != data.user_id:
        fail("Vínculo de login é imutável nesta versão. Cadastre o vínculo na criação.")
    if data.active and not db.scalar(select(Rate.id).where(Rate.supplier_id == identity).limit(1)):
        fail("Profissional ativo exige uma tarifa cadastrada.")
    previous = {"name": row.name, "function": row.function, "active": row.active}
    row.name, row.function, row.active = data.name, data.function, data.active
    audit(
        db,
        user,
        "supplier",
        row.id,
        "updated",
        before=previous,
        after={"name": row.name, "function": row.function, "active": row.active},
    )
    db.commit()
    return supplier_payload(db, user, row)


@app.post(PREFIX + "/suppliers/{identity}/rates", status_code=201)
def create_rate(identity: int, data: RateInput, user=Depends(current_user), db=Depends(get_db)):
    require(user, "change_rates")
    if user.role not in {"admin", "manager"}:
        fail("Sem autorização financeira.", 403)
    if not db.get(Supplier, identity):
        fail("Profissional não encontrado.", 404)
    row = Rate(supplier_id=identity, cents=data.cents, reason=data.reason, author_id=user.id)
    db.add(row)
    audit(db, user, "supplier", identity, "rate_created")
    db.commit()
    return {"id": row.id}


@app.get(PREFIX + "/suppliers/{identity}/rates")
def rate_history(identity: int, user=Depends(current_user), db=Depends(get_db)):
    require(user, "view_financial")
    if user.role not in {"admin", "manager"}:
        fail("Sem autorização financeira.", 403)
    return [
        {
            "id": row.id,
            "cents": row.cents,
            "created_at": row.created_at,
            "author_id": row.author_id,
            "reason": row.reason,
        }
        for row in db.scalars(
            select(Rate).where(Rate.supplier_id == identity).order_by(Rate.id.desc())
        )
    ]


from .repositories import filtered_tasks


def ical_escape(value: str) -> str:
    return (
        str(value)
        .replace("\\", "\\\\")
        .replace("\r\n", "\n")
        .replace("\r", "\n")
        .replace("\n", "\\n")
        .replace(",", "\\,")
        .replace(";", "\\;")
    )


def ical_fold(line: str) -> str:
    folded, current, byte_count = [], "", 0
    for character in line:
        size = len(character.encode("utf-8"))
        if byte_count + size > 73:
            folded.append(current)
            current, byte_count = " " + character, 1 + size
        else:
            current += character
            byte_count += size
    folded.append(current)
    return "\r\n".join(folded)


def _ical_timestamp(value: str | None) -> str:
    try:
        instant = datetime.fromisoformat(value or "")
    except ValueError:
        instant = datetime.now(timezone.utc)
    if instant.tzinfo is None:
        instant = instant.replace(tzinfo=timezone.utc)
    return instant.astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ")


def _calendar_document(tasks, db):
    task_list = list(tasks)
    if not task_list:
        latest_audit = {}
    else:
        latest_audit = dict(
            db.execute(
                select(Audit.entity_id, func.max(Audit.created_at))
                .where(
                    Audit.entity == "task",
                    Audit.entity_id.in_([task.id for task in task_list]),
                )
                .group_by(Audit.entity_id)
            ).all()
        )
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Sprintfy//Calendario//PT-BR",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
    ]
    for task in task_list:
        if not task.due:
            continue
        due = date.fromisoformat(task.due)
        stamp = _ical_timestamp(latest_audit.get(task.id) or task.created_at)
        lines.extend(
            [
                "BEGIN:VEVENT",
                f"UID:os-{task.id}@gestao-de-demandas.local",
                f"DTSTAMP:{stamp}",
                f"LAST-MODIFIED:{stamp}",
                f"DTSTART;VALUE=DATE:{due.strftime('%Y%m%d')}",
                f"DTEND;VALUE=DATE:{(due + timedelta(days=1)).strftime('%Y%m%d')}",
                f"SUMMARY:{ical_escape(f'Atividade {task.activity_number} · {task.title}')}",
                f"STATUS:{'COMPLETED' if task.status == 'done' else 'CONFIRMED'}",
                "TRANSP:TRANSPARENT",
                "END:VEVENT",
            ]
        )
    lines.append("END:VCALENDAR")
    return "\r\n".join(ical_fold(line.rstrip()) for line in lines) + "\r\n"


@app.post(PREFIX + "/calendar.ics")
def export_calendar(
    data: CalendarExportInput,
    user=Depends(current_user),
    db=Depends(get_db),
):
    tasks_by_id = {
        task.id: task
        for task in db.scalars(
            scoped_tasks(db, user)
            .where(Task.id.in_(data.task_ids), Task.due.is_not(None))
            .order_by(Task.due, Task.id)
        )
    }
    ordered = [tasks_by_id[identity] for identity in data.task_ids if identity in tasks_by_id]
    content = _calendar_document(ordered, db)
    return Response(
        content,
        media_type="text/calendar; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="gestao-de-demandas.ics"'},
    )


@app.get(PREFIX + "/me/calendar-feed")
def calendar_feed_status(user=Depends(current_user), db=Depends(get_db)):
    row = db.get(CalendarFeedToken, user.id)
    return {"enabled": row is not None, "created_at": row.created_at if row else None}


@app.post(PREFIX + "/me/calendar-feed", status_code=201)
def create_calendar_feed(user=Depends(current_user), db=Depends(get_db)):
    token = secrets.token_urlsafe(48)
    row = db.get(CalendarFeedToken, user.id)
    action = "calendar_feed_created"
    now = datetime.now(timezone.utc).isoformat()
    if row:
        row.token_hash = digest(token)
        row.created_at = now
        action = "calendar_feed_rotated"
    else:
        db.add(CalendarFeedToken(user_id=user.id, token_hash=digest(token), created_at=now))
    audit(db, user, "user", user.id, action)
    db.commit()
    return {"token": token, "created_at": now}


@app.delete(PREFIX + "/me/calendar-feed")
def revoke_calendar_feed(user=Depends(current_user), db=Depends(get_db)):
    row = db.get(CalendarFeedToken, user.id)
    if row:
        db.delete(row)
        audit(db, user, "user", user.id, "calendar_feed_revoked")
        db.commit()
    return {"enabled": False}


calendar_basic_auth = HTTPBasic(auto_error=False)


def _calendar_auth_error():
    raise HTTPException(
        status_code=401,
        detail={"code": "UNAUTHENTICATED", "message": "Autenticação do feed de calendário inválida."},
        headers={"WWW-Authenticate": 'Basic realm="Calendar feed"'},
    )


def _calendar_bearer(credentials: HTTPBasicCredentials | None) -> str:
    if not credentials or credentials.username != "calendar" or not credentials.password:
        _calendar_auth_error()
    return credentials.password


@app.get(PREFIX + "/calendar/feed.ics")
def calendar_subscription_feed(
    credentials: HTTPBasicCredentials | None = Depends(calendar_basic_auth),
    db=Depends(get_db),
):
    token = _calendar_bearer(credentials)
    feed = db.scalar(
        select(CalendarFeedToken).where(CalendarFeedToken.token_hash == digest(token))
    )
    user = db.get(User, feed.user_id) if feed else None
    if not feed or not user or not user.active:
        _calendar_auth_error()
    if user.role == "supplier":
        professional = supplier_for(db, user)
        if not professional or not professional.active:
            _calendar_auth_error()
    visible_board_ids = [board.id for board in list_visible_boards(db, user)]
    tasks = list(
        db.scalars(
            scoped_tasks(db, user)
            .where(Task.board_id.in_(visible_board_ids))
            .where(Task.due.is_not(None))
            .order_by(Task.due, Task.id)
        )
    )
    return Response(
        _calendar_document(tasks, db),
        media_type="text/calendar; charset=utf-8",
        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
    )


@app.get(PREFIX + "/tasks")
def tasks(
    q: str = "",
    jql: str = "",
    status: str | None = None,
    sprint_id: int | None = None,
    supplier_id: int | None = None,
    parent_id: int | None = None,
    starts: date | None = None,
    ends: date | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=200),
    order_id: int | None = None,
    project_id: int | None = None,
    kanban: bool = False,
    user=Depends(current_user),
    db=Depends(get_db),
):
    board_cards = kanban and user.role == "supplier"
    base_query = filtered_tasks(
        db, user, q, status, sprint_id, supplier_id, starts, ends,
        order_id=order_id, project_id=project_id, board_cards=board_cards,
    )
    if parent_id is not None:
        base_query = base_query.where(Task.parent_id == parent_id)
    query = apply_query(
        base_query,
        jql,
        allow_configuration_history=user.role == "admin",
        actor_user_id=user.id,
        actor_role=user.role,
        board_card_fields_only=board_cards,
    )
    if not jql.strip() or "order by" not in jql.lower():
        query = query.order_by(Task.priority, Task.id)
    query = query.offset(offset).limit(limit)
    rows = list(db.scalars(query))
    if not board_cards:
        return task_payloads_batch(db, user, rows)

    professional = supplier_for(db, user)
    if not professional:
        fail("Acesso de profissional indisponível.", 403, "PROFESSIONAL_INACTIVE")
    own_rows = [row for row in rows if row.supplier_id == professional.id]
    own_payloads = {item["id"]: item for item in task_payloads_batch(db, user, own_rows)}
    other_supplier_ids = {
        row.supplier_id for row in rows
        if row.supplier_id is not None and row.supplier_id != professional.id
    }
    names = dict(db.execute(
        select(Supplier.id, Supplier.name).where(Supplier.id.in_(other_supplier_ids))
    ).all()) if other_supplier_ids else {}
    return [
        own_payloads[row.id]
        if row.supplier_id == professional.id
        else {
            "id": row.id,
            "title": row.title,
            "activity_number": row.activity_number,
            "description": row.description[:95],
            "labels": row.labels,
            "checklist": row.checklist or [],
            "status": row.status,
            "priority": row.priority,
            "due": row.due,
            "planned_start": row.planned_start,
            "supplier_id": row.supplier_id,
            "supplier_name": names.get(row.supplier_id),
            "sprint_id": row.sprint_id,
            "sprint_ids": list(row.sprint_ids or ([row.sprint_id] if row.sprint_id else [])),
            "approval": row.approval,
            "created_at": row.created_at,
            "estimated_minutes": 0,
            "used_minutes": 0,
            "fields": [],
            "board_read_only": True,
            "can_delete": False,
        }
        for row in rows
    ]


@app.get(PREFIX + "/tasks/{identity}")
def task_detail(identity: int, user=Depends(current_user), db=Depends(get_db)):
    return task_payload(db, user, get_task(db, user, identity))


@app.get(PREFIX + "/tasks/{identity}/watch")
def task_watch_state(identity: int, user=Depends(current_user), db=Depends(get_db)):
    get_task(db, user, identity)
    return {"watching": db.scalar(select(TaskWatcher.id).where(
        TaskWatcher.task_id == identity, TaskWatcher.user_id == user.id
    )) is not None}


@app.put(PREFIX + "/tasks/{identity}/watch")
def watch_task(identity: int, user=Depends(current_user), db=Depends(get_db)):
    get_task(db, user, identity)
    exists = db.scalar(select(TaskWatcher.id).where(
        TaskWatcher.task_id == identity, TaskWatcher.user_id == user.id
    ))
    if not exists:
        db.add(TaskWatcher(task_id=identity, user_id=user.id))
        audit(db, user, "task", identity, "watch_started")
        db.commit()
    return {"watching": True}


@app.delete(PREFIX + "/tasks/{identity}/watch")
def unwatch_task(identity: int, user=Depends(current_user), db=Depends(get_db)):
    get_task(db, user, identity)
    row = db.scalar(select(TaskWatcher).where(
        TaskWatcher.task_id == identity, TaskWatcher.user_id == user.id
    ))
    if row:
        db.delete(row)
        audit(db, user, "task", identity, "watch_stopped")
        db.commit()
    return {"watching": False}


@app.get(PREFIX + "/filter-subscriptions")
def list_filter_subscriptions(user=Depends(current_user), db=Depends(get_db)):
    rows = db.scalars(
        select(FilterSubscription)
        .where(FilterSubscription.user_id == user.id)
        .order_by(FilterSubscription.created_at.desc(), FilterSubscription.id.desc())
    )
    return [subscription_payload(db, row) for row in rows]


@app.post(PREFIX + "/filter-subscriptions", status_code=201)
def create_filter_subscription(
    data: FilterSubscriptionInput, user=Depends(current_user), db=Depends(get_db)
):
    current = utc_now()
    subscriptions = list(
        db.scalars(
            select(FilterSubscription.id)
            .where(FilterSubscription.user_id == user.id)
            .limit(20)
        )
    )
    if len(subscriptions) >= 20:
        fail("Cada conta pode manter até 20 assinaturas de filtro.", 422)
    if db.scalar(
        select(FilterSubscription.id).where(
            FilterSubscription.user_id == user.id,
            FilterSubscription.name == data.name,
        )
    ):
        fail("Já existe uma assinatura com esse nome nesta conta.", 409, "CONFLICT")

    row = FilterSubscription(
        user_id=user.id,
        name=data.name,
        query=data.query,
        frequency=data.frequency,
        active=data.active,
        next_run_at=next_run(data.frequency, current).isoformat(),
        last_run_at=current.isoformat(),
    )
    db.add(row)
    db.flush()
    initialize_matches(db, user, row)
    audit(db, user, "filter_subscription", row.id, "created", name=row.name)
    db.commit()
    return subscription_payload(db, row)


@app.put(PREFIX + "/filter-subscriptions/{identity}")
def update_filter_subscription(
    identity: int,
    data: FilterSubscriptionInput,
    user=Depends(current_user),
    db=Depends(get_db),
):
    row = db.scalar(
        select(FilterSubscription).where(
            FilterSubscription.id == identity,
            FilterSubscription.user_id == user.id,
        )
    )
    if not row:
        fail("Assinatura de filtro não encontrada.", 404)
    duplicate = db.scalar(
        select(FilterSubscription.id).where(
            FilterSubscription.user_id == user.id,
            FilterSubscription.name == data.name,
            FilterSubscription.id != identity,
        )
    )
    if duplicate:
        fail("Já existe uma assinatura com esse nome nesta conta.", 409, "CONFLICT")

    row.name = data.name
    row.query = data.query
    row.frequency = data.frequency
    row.active = data.active
    row.next_run_at = next_run(data.frequency, utc_now()).isoformat()
    row.last_run_at = utc_now().isoformat()
    row.last_error = ""
    initialize_matches(db, user, row)
    audit(db, user, "filter_subscription", row.id, "updated", name=row.name)
    db.commit()
    return subscription_payload(db, row)


@app.delete(PREFIX + "/filter-subscriptions/{identity}")
def delete_filter_subscription(identity: int, user=Depends(current_user), db=Depends(get_db)):
    row = db.scalar(
        select(FilterSubscription).where(
            FilterSubscription.id == identity,
            FilterSubscription.user_id == user.id,
        )
    )
    if not row:
        fail("Assinatura de filtro não encontrada.", 404)
    audit(db, user, "filter_subscription", row.id, "deleted", name=row.name)
    db.delete(row)
    db.commit()
    return {"ok": True}


@app.get(PREFIX + "/workspace/updates")
def workspace_updates(after: int | None = Query(None, ge=0), user=Depends(current_user), db=Depends(get_db)):
    board_ids = [board.id for board in list_visible_boards(db, user)]
    # Only revisions cross the professional boundary; status details are restricted below.
    visible_tasks = select(Task).where(Task.board_id.in_(board_ids), Task.archived.is_(False))
    if user.role == "supplier":
        professional = supplier_for(db, user)
        visible_tasks = visible_tasks.where(Task.supplier_id == (professional.id if professional else -1))
    photo_user_ids = select(Supplier.user_id).where(Supplier.id.in_(visible_tasks.with_only_columns(Task.supplier_id)))
    assignee_ids = visible_tasks.with_only_columns(Task.assignee_user_id)
    eligible = select(Audit).execution_options(skip_board_scope=True).where(or_(
        Audit.board_id.in_(board_ids),
        (Audit.entity == "user_profile") & Audit.action.in_(["photo_updated", "photo_removed"]) &
        (Audit.entity_id.in_(photo_user_ids) | Audit.entity_id.in_(assignee_ids)),
    ))
    # Start at the current revision: an online session must not replay old alerts.
    if after is None:
        latest_row = db.scalar(eligible.order_by(Audit.id.desc()).limit(1))
        return {"cursor": latest_row.id if latest_row else 0, "changed": False, "statuses": [], "more": False}
    rows = list(db.scalars(eligible.where(Audit.id > after).order_by(Audit.id).limit(101)))
    more = len(rows) > 100
    rows = rows[:100]
    statuses = []
    if rows and user.role in {"admin", "manager"}:
        titles = {(column.board_id, column.key): column.title for column in db.scalars(
            select(KanbanColumn).execution_options(skip_board_scope=True).where(KanbanColumn.board_id.in_(board_ids)))}
        board_names = {board.id: board.name for board in list_visible_boards(db, user)}
        for event in rows:
            if event.entity != "task" or event.action != "status_changed" or event.actor_id == user.id:
                continue
            task = db.scalar(select(Task).execution_options(skip_board_scope=True).where(Task.id == event.entity_id))
            if task:
                statuses.append({"id": event.id, "board_id": event.board_id, "task_id": task.id,
                    "task_title": task.title, "activity_number": task.activity_number,
                    "actor": event.details.get("actor_name", "Sistema"),
                    "origin": event.details.get("origin", ""), "destination": event.details.get("destination", ""),
                    "board_name": board_names.get(event.board_id, "Quadro"),
                    "origin_title": titles.get((event.board_id, event.details.get("origin"))),
                    "destination_title": titles.get((event.board_id, event.details.get("destination")))})
    return {"cursor": rows[-1].id if rows else after, "changed": bool(rows), "statuses": statuses, "more": more}


@app.get(PREFIX + "/notifications")
def notifications(
    unread_only: bool = False,
    limit: int = Query(30, ge=1, le=100),
    user=Depends(current_user),
    db=Depends(get_db),
):
    visible_ids = set(db.scalars(scoped_tasks(db, user).with_only_columns(Task.id)))
    query = select(InAppNotification).where(
        InAppNotification.user_id == user.id,
        InAppNotification.task_id.in_(visible_ids or {-1}),
    )
    if unread_only:
        query = query.where(InAppNotification.read_at.is_(None))
    rows = list(db.scalars(query.order_by(InAppNotification.created_at.desc(), InAppNotification.id.desc()).limit(limit)))
    task_ids_in_rows = {row.task_id for row in rows}
    tasks_by_id = {task.id: task for task in db.scalars(select(Task).where(Task.id.in_(task_ids_in_rows)))}
    actor_ids = {row.actor_id for row in rows if row.actor_id}
    actors = {actor.id: actor.username for actor in db.scalars(select(User).where(User.id.in_(actor_ids)))}
    return [
        {
            "id": row.id,
            "task_id": row.task_id,
            "task_title": tasks_by_id[row.task_id].title,
            "activity_number": tasks_by_id[row.task_id].activity_number,
            "action": row.action,
            "source_label": row.source_label or None,
            "actor": actors.get(row.actor_id, "Sistema"),
            "created_at": row.created_at,
            "read": row.read_at is not None,
        }
        for row in rows
        if row.task_id in tasks_by_id
    ]


@app.put(PREFIX + "/notifications/{identity}/read")
def mark_notification_read(identity: int, user=Depends(current_user), db=Depends(get_db)):
    row = db.scalar(select(InAppNotification).where(
        InAppNotification.id == identity, InAppNotification.user_id == user.id
    ))
    if not row or not db.scalar(scoped_tasks(db, user).where(Task.id == row.task_id)):
        fail("Notificação não encontrada.", 404, "NOT_FOUND")
    if row.read_at is None:
        row.read_at = datetime.now(timezone.utc).isoformat()
        db.commit()
    return {"ok": True}


@app.get(PREFIX + "/me/notification-preferences")
def get_notification_preferences(user=Depends(current_user), db=Depends(get_db)):
    preference = db.get(NotificationPreference, user.id)
    return {
        "email": preference.email if preference else "",
        "email_enabled": preference.email_enabled if preference else False,
        "email_delivery_configured": smtp_settings() is not None,
    }


@app.put(PREFIX + "/me/notification-preferences")
def update_notification_preferences(
    data: NotificationPreferenceInput,
    user=Depends(current_user),
    db=Depends(get_db),
):
    if data.email_enabled and smtp_settings() is None:
        fail("O envio de e-mails não está configurado neste ambiente.", 503, "EMAIL_UNAVAILABLE")
    preference = db.get(NotificationPreference, user.id)
    if not preference:
        preference = NotificationPreference(user_id=user.id)
        db.add(preference)
    preference.email = data.email.lower() if data.email else None
    preference.email_enabled = data.email_enabled
    preference.updated_at = datetime.now(timezone.utc).isoformat()
    audit(
        db,
        user,
        "notification_preference",
        user.id,
        "updated",
        email_configured=bool(preference.email),
        email_enabled=preference.email_enabled,
    )
    db.commit()
    return get_notification_preferences(user, db)


@app.get(PREFIX + "/me/push-configuration")
def get_push_configuration(
    endpoint_identity: str | None = Query(default=None, pattern=r"^[0-9a-f]{64}$"),
    user=Depends(current_user),
    db=Depends(get_db),
):
    settings = push_settings()
    count = db.scalar(
        select(func.count()).select_from(PushSubscription).where(PushSubscription.user_id == user.id)
    ) or 0
    return {
        "available": settings is not None,
        "public_key": settings["public_key"] if settings else None,
        "device_count": count,
        "device_limit": 10,
        "active_on_this_browser": bool(
            endpoint_identity
            and db.scalar(
                select(PushSubscription.endpoint_hash).where(
                    PushSubscription.endpoint_hash == endpoint_identity,
                    PushSubscription.user_id == user.id,
                )
            )
        ),
    }


@app.post(PREFIX + "/me/push-subscriptions", status_code=201)
def register_push_subscription(
    data: PushSubscriptionInput,
    user=Depends(current_user),
    db=Depends(get_db),
):
    settings = push_settings()
    if not settings:
        fail("Notificações push não estão configuradas neste ambiente.", 503, "PUSH_UNAVAILABLE")
    payload = data.model_dump()
    if not validate_subscription_payload(payload):
        fail("Assinatura push inválida ou não suportada.", 422, "INVALID_PUSH_SUBSCRIPTION")
    identity = endpoint_hash(data.endpoint)
    row = db.get(PushSubscription, identity)
    if not row or row.user_id != user.id:
        count = db.scalar(
            select(func.count()).select_from(PushSubscription).where(PushSubscription.user_id == user.id)
        ) or 0
        if count >= 10:
            fail("Esta conta já possui o limite de 10 dispositivos push.", 409, "PUSH_DEVICE_LIMIT")
    if not row:
        row = PushSubscription(endpoint_hash=identity, user_id=user.id)
        db.add(row)
    row.user_id = user.id
    row.encrypted_payload = encrypt_subscription(payload, settings)
    audit(db, user, "user", user.id, "push_device_registered")
    db.commit()
    return {"ok": True, "device_count": db.scalar(
        select(func.count()).select_from(PushSubscription).where(PushSubscription.user_id == user.id)
    ) or 0}


@app.delete(PREFIX + "/me/push-subscriptions/{identity}")
def delete_push_subscription(identity: str, user=Depends(current_user), db=Depends(get_db)):
    if len(identity) != 64 or any(char not in "0123456789abcdef" for char in identity):
        fail("Dispositivo push não encontrado.", 404, "NOT_FOUND")
    row = db.scalar(
        select(PushSubscription).where(
            PushSubscription.endpoint_hash == identity,
            PushSubscription.user_id == user.id,
        )
    )
    if not row:
        fail("Dispositivo push não encontrado.", 404, "NOT_FOUND")
    db.delete(row)
    audit(db, user, "user", user.id, "push_device_removed")
    db.commit()
    count = db.scalar(
        select(func.count()).select_from(PushSubscription).where(PushSubscription.user_id == user.id)
    ) or 0
    return {"ok": True, "device_count": count}


@app.delete(PREFIX + "/me/push-subscriptions")
def delete_all_push_subscriptions(user=Depends(current_user), db=Depends(get_db)):
    rows = list(
        db.scalars(select(PushSubscription).where(PushSubscription.user_id == user.id))
    )
    for row in rows:
        db.delete(row)
    if rows:
        audit(db, user, "user", user.id, "push_devices_revoked", count=len(rows))
    db.commit()
    return {"ok": True, "device_count": 0}


@app.post(PREFIX + "/integrations/{provider}/webhook")
async def development_webhook(provider: str, request: Request, db=Depends(get_db)):
    adapter = get_webhook_adapter(provider)
    if not adapter:
        fail("Provedor de integração não suportado.", 404)
    body = await request.body()
    if len(body) > 1024 * 1024:
        fail("Webhook excede o limite de 1 MiB.", 413)
    valid = adapter.verify(os.getenv(adapter.secret_env, ""), body, request.headers)
    if not valid:
        fail("Assinatura de webhook inválida ou integração não configurada.", 403)
    try:
        payload = json.loads(body)
    except (ValueError, UnicodeDecodeError):
        fail("Payload JSON inválido.")
    event_type, delivery_id = adapter.identify(request.headers)
    if not event_type or not delivery_id or len(delivery_id) > 160:
        fail("Webhook sem identificador de evento válido.")
    summary_text, event_url, actor, occurred = adapter.summarize(event_type, payload)
    event_metadata = development_metadata(provider, event_type, payload)
    identities = task_ids(payload)
    accepted = 0
    for identity in identities:
        task = db.get(Task, identity)
        if not task or task.archived:
            continue
        accepted += record_development_event(
            db,
            provider=provider,
            delivery_id=delivery_id,
            task=task,
            event_type=event_type,
            summary=summary_text,
            url=event_url,
            actor_name=actor,
            occurred_at=occurred,
            metadata=event_metadata,
        )
    db.commit()
    return {"received": True, "stored_events": accepted}


@app.get(PREFIX + "/tasks/{identity}/development")
def task_development_events(identity: int, user=Depends(current_user), db=Depends(get_db)):
    task = get_task(db, user, identity)
    return [
        {
            "id": row.id,
            "provider": row.provider,
            "event_type": row.event_type,
            "summary": row.summary,
            "url": safe_url(row.url),
            "actor": row.actor,
            "occurred_at": row.occurred_at,
            "received_at": row.received_at,
            "metadata": row.details or {},
        }
        for row in db.scalars(
            select(DevelopmentEvent)
            .where(DevelopmentEvent.task_id == task.id)
            .order_by(DevelopmentEvent.received_at.desc())
            .limit(100)
        )
    ]


def validate_parent(db, task, parent_id, work_type):
    allowed_parent_types = {
        "epic": set(),
        "story": {"epic"},
        "task": {"epic"},
        "bug": {"epic"},
        "subtask": {"story", "task", "bug"},
    }
    if work_type == "subtask" and parent_id is None:
        fail("Uma subtarefa precisa estar vinculada a um card pai.")
    if work_type == "epic" and parent_id is not None:
        fail("Um épico não pode ter card pai.")
    if task is not None and task.work_type != work_type:
        children = db.scalars(
            select(Task).where(Task.parent_id == task.id, Task.archived.is_(False))
        ).all()
        incompatible = [
            child
            for child in children
            if work_type not in allowed_parent_types[child.work_type]
        ]
        if incompatible:
            fail(
                "Não é possível alterar o tipo: existem cards filhos incompatíveis com a hierarquia resultante."
            )
    if parent_id is None:
        return
    if task is not None and parent_id == task.id:
        fail("Um card não pode ser pai de si mesmo.")
    # Serialize new links with archival of the same parent.
    parent = db.get(Task, parent_id, with_for_update=True)
    if not parent or parent.archived:
        fail("Card pai não encontrado.", 404)
    relationship_unchanged = (
        task is not None
        and task.parent_id == parent_id
        and task.work_type == work_type
    )
    if not relationship_unchanged and parent.work_type not in allowed_parent_types[work_type]:
        if work_type == "subtask":
            fail("Subtarefas devem ter como pai uma história, tarefa ou bug.")
        fail("Histórias, tarefas e bugs devem estar no nível raiz ou vinculados a um épico.")
    current = parent
    seen = {task.id} if task else set()
    while current:
        if current.id in seen:
            fail("A hierarquia não pode criar ciclos.")
        seen.add(current.id)
        current = db.get(Task, current.parent_id) if current.parent_id else None


def release_payload(row):
    return {
        "id": row.id,
        "name": row.name,
        "description": row.description,
        "starts": row.starts,
        "due": row.due,
        "released_at": row.released_at,
        "archived": row.archived,
        "version": row.version,
    }


@app.get(PREFIX + "/releases")
def list_releases(user=Depends(current_user), db=Depends(get_db)):
    rows = list(
        db.scalars(
            select(Release).where(Release.archived.is_(False)).order_by(Release.due, Release.id)
        )
    )
    if user.role == "supplier":
        supplier = supplier_for(db, user)
        own_ids = set(
            db.scalars(select(Task.id).where(Task.supplier_id == (supplier.id if supplier else -1)))
        )
        linked = (
            set(db.scalars(select(TaskRelease.release_id).where(TaskRelease.task_id.in_(own_ids))))
            if own_ids
            else set()
        )
        rows = [row for row in rows if row.id in linked]
    return [release_payload(row) for row in rows]


@app.post(PREFIX + "/releases", status_code=201)
def create_release(data: ReleaseInput, user=Depends(current_user), db=Depends(get_db)):
    require(user, "manage_planning")
    row = Release(
        **data.model_dump(mode="json"),
        author_id=user.id,
    )
    db.add(row)
    db.flush()
    audit(db, user, "release", row.id, "created", name=row.name)
    db.commit()
    return release_payload(row)


@app.put(PREFIX + "/releases/{identity}")
def update_release(
    identity: int,
    data: ReleaseInput,
    expected_version: int = Query(gt=0),
    user=Depends(current_user),
    db=Depends(get_db),
):
    require(user, "manage_planning")
    row = db.get(Release, identity)
    if not row or row.archived:
        fail("Versão não encontrada.", 404)
    version(row, expected_version)
    if row.released_at:
        fail("Versão publicada é somente leitura.", 409)
    for key, value in data.model_dump(mode="json").items():
        setattr(row, key, value)
    row.version += 1
    audit(db, user, "release", row.id, "updated", name=row.name)
    db.commit()
    return release_payload(row)


@app.post(PREFIX + "/releases/{identity}/publish")
def publish_release(
    identity: int,
    expected_version: int = Query(gt=0),
    user=Depends(current_user),
    db=Depends(get_db),
):
    require(user, "manage_planning")
    row = db.get(Release, identity)
    if not row or row.archived:
        fail("Versão não encontrada.", 404)
    version(row, expected_version)
    if row.released_at:
        return release_payload(row)
    row.released_at = datetime.now(timezone.utc).isoformat()
    row.version += 1
    audit(db, user, "release", row.id, "published")
    db.commit()
    return release_payload(row)


@app.delete(PREFIX + "/releases/{identity}")
def archive_release(
    identity: int,
    expected_version: int = Query(gt=0),
    user=Depends(current_user),
    db=Depends(get_db),
):
    require(user, "manage_planning")
    row = db.get(Release, identity)
    if not row or row.archived:
        fail("Versão não encontrada.", 404)
    version(row, expected_version)
    row.archived = True
    row.version += 1
    audit(db, user, "release", row.id, "archived")
    db.commit()
    return {"ok": True}


@app.get(PREFIX + "/components")
def list_components(user=Depends(current_user), db=Depends(get_db)):
    rows = list(
        db.scalars(select(Component).where(Component.active.is_(True)).order_by(Component.name))
    )
    if user.role == "supplier":
        supplier = supplier_for(db, user)
        own_ids = set(
            db.scalars(select(Task.id).where(Task.supplier_id == (supplier.id if supplier else -1)))
        )
        linked = (
            set(
                db.scalars(
                    select(TaskComponent.component_id).where(TaskComponent.task_id.in_(own_ids))
                )
            )
            if own_ids
            else set()
        )
        rows = [row for row in rows if row.id in linked]
    return [
        {
            "id": row.id,
            "name": row.name,
            "description": row.description,
            "owner_id": row.owner_id,
            "active": row.active,
        }
        for row in rows
    ]


@app.post(PREFIX + "/components", status_code=201)
def create_component(data: ComponentInput, user=Depends(current_user), db=Depends(get_db)):
    require(user, "manage_planning")
    if data.owner_id and not db.get(User, data.owner_id):
        fail("Responsável não encontrado.")
    row = Component(**data.model_dump(), author_id=user.id)
    db.add(row)
    db.flush()
    audit(db, user, "component", row.id, "created", name=row.name)
    db.commit()
    return {
        "id": row.id,
        "name": row.name,
        "description": row.description,
        "owner_id": row.owner_id,
        "active": row.active,
    }


@app.put(PREFIX + "/components/{identity}")
def update_component(
    identity: int, data: ComponentInput, user=Depends(current_user), db=Depends(get_db)
):
    require(user, "manage_planning")
    row = db.get(Component, identity)
    if not row:
        fail("Componente não encontrado.", 404)
    if data.owner_id and not db.get(User, data.owner_id):
        fail("Responsável não encontrado.")
    for key, value in data.model_dump().items():
        setattr(row, key, value)
    audit(db, user, "component", row.id, "updated", name=row.name, active=row.active)
    db.commit()
    return {
        "id": row.id,
        "name": row.name,
        "description": row.description,
        "owner_id": row.owner_id,
        "active": row.active,
    }


@app.put(PREFIX + "/tasks/{identity}/planning-links")
def update_task_planning_links(
    identity: int,
    releases: list[int] = Query(default=[]),
    components: list[int] = Query(default=[]),
    user=Depends(current_user),
    db=Depends(get_db),
):
    require(user, "manage_planning")
    task = get_task(db, user, identity, True, for_update=True)
    if task.status == "done":
        fail("Reabra a atividade antes de alterar versões ou componentes.", 409)
    if (
        len(releases) > 20
        or len(set(releases)) != len(releases)
        or len(components) > 20
        or len(set(components)) != len(components)
    ):
        fail("Lista de versões ou componentes inválida.")
    if any(not (row := db.get(Release, release_id)) or row.archived for release_id in releases):
        fail("Uma versão selecionada está indisponível.")
    if any(
        not (row := db.get(Component, component_id)) or not row.active
        for component_id in components
    ):
        fail("Um componente selecionado está indisponível.")
    db.query(TaskRelease).filter(TaskRelease.task_id == task.id).delete(synchronize_session=False)
    db.query(TaskComponent).filter(TaskComponent.task_id == task.id).delete(
        synchronize_session=False
    )
    for release_id in releases:
        db.add(TaskRelease(task_id=task.id, release_id=release_id, author_id=user.id))
    for component_id in components:
        db.add(TaskComponent(task_id=task.id, component_id=component_id, author_id=user.id))
    task.version += 1
    audit(
        db,
        user,
        "task",
        task.id,
        "planning_links_changed",
        releases=releases,
        components=components,
    )
    db.commit()
    return task_payload(db, user, task)


@app.post(PREFIX + "/tasks/{identity}/links", status_code=201)
def create_task_link(
    identity: int, data: TaskLinkInput, user=Depends(current_user), db=Depends(get_db)
):
    require(user, "manage_planning")
    source = get_task(db, user, identity, True, for_update=True)
    if source.status == "done":
        fail("Reabra a atividade antes de vincular dependências.", 409)
    target = get_task(db, user, data.target_task_id, True)
    if data.link_type == "blocks" and blocking_path_exists(db, target.id, source.id):
        fail(
            "Essa dependência criaria um ciclo de bloqueio. Ajuste a direção das relações.",
            409,
            "DEPENDENCY_CYCLE",
        )
    link = TaskDependency(
        source_task_id=source.id,
        target_task_id=target.id,
        link_type=data.link_type,
        author_id=user.id,
    )
    db.add(link)
    db.flush()
    audit(
        db,
        user,
        "task",
        source.id,
        "dependency_added",
        target_task_id=target.id,
        link_type=data.link_type,
    )
    run_automations(
        db,
        user,
        source,
        "link_added",
        event_context={"link_type": link.link_type, "target_task_id": target.id},
    )
    db.commit()
    return {
        "id": link.id,
        "source_task_id": source.id,
        "target_task_id": target.id,
        "link_type": link.link_type,
    }


@app.delete(PREFIX + "/tasks/{identity}/links/{link_id}")
def delete_task_link(identity: int, link_id: int, user=Depends(current_user), db=Depends(get_db)):
    require(user, "manage_planning")
    task = get_task(db, user, identity, True, for_update=True)
    if task.status == "done":
        fail("Reabra a atividade antes de remover dependências.", 409)
    link = db.get(TaskDependency, link_id)
    if not link or task.id not in {link.source_task_id, link.target_task_id}:
        fail("Relação não encontrada.", 404)
    target_id = link.target_task_id if link.source_task_id == task.id else link.source_task_id
    audit(db, user, "task", task.id, "dependency_removed", link_id=link.id)
    db.delete(link)
    db.flush()
    run_automations(
        db,
        user,
        task,
        "link_removed",
        event_context={"link_type": link.link_type, "target_task_id": target_id},
    )
    db.commit()
    return {"ok": True}


@app.get(PREFIX + "/capacity")
def list_capacity(
    starts: date | None = None,
    ends: date | None = None,
    user=Depends(current_user),
    db=Depends(get_db),
):
    require(user, "manage_capacity")
    query = select(ResourceCapacity)
    if starts:
        query = query.where(ResourceCapacity.ends >= starts.isoformat())
    if ends:
        query = query.where(ResourceCapacity.starts <= ends.isoformat())
    return [
        capacity_payload(db, row)
        for row in db.scalars(query.order_by(ResourceCapacity.starts, ResourceCapacity.id))
    ]


def capacity_payload(db, row, *, include_internal=False):
    from .capacity_leveling import apply_capacity_moves, recommend_capacity_moves

    def period_days(start: date, end: date) -> list[date]:
        days = []
        current = start
        while current <= end:
            days.append(current)
            current += timedelta(days=1)
        weekdays = [day for day in days if day.weekday() < 5]
        return weekdays or days

    def distribute(minutes: int, days: list[date]) -> dict[date, int]:
        if not days:
            return {}
        quotient, remainder = divmod(max(0, minutes), len(days))
        return {day: quotient + (index < remainder) for index, day in enumerate(days)}

    capacity_start = date.fromisoformat(row.starts)
    capacity_end = date.fromisoformat(row.ends)
    capacity_days = period_days(capacity_start, capacity_end)
    daily_capacity = distribute(row.minutes, capacity_days)
    group = db.get(UserGroup, row.group_id) if row.group_id is not None else None
    if row.user_id is not None:
        task_query = select(Task).where(Task.assignee_user_id == row.user_id)
    elif row.group_id is not None:
        task_query = select(Task).where(
            Task.assignee_user_id.in_(row.group_member_ids or [])
        )
    else:
        task_query = select(Task).where(Task.supplier_id == row.supplier_id)
    tasks = list(
        db.scalars(task_query.where(Task.archived.is_(False), Task.status != "done"))
    )
    included, unplanned = 0, 0
    task_allocations = []
    for task in tasks:
        task_start = task.planned_start or task.due
        task_end = task.due or task.planned_start
        if not task_start or not task_end:
            unplanned += 1
            continue
        if task_start <= row.ends and task_end >= row.starts:
            included += 1
            planned_days = period_days(date.fromisoformat(task_start), date.fromisoformat(task_end))
            task_distribution = distribute(task.estimated_minutes, planned_days)
            allocated_days = {}
            for day in capacity_days:
                allocated = task_distribution.get(day, 0)
                if allocated:
                    allocated_days[day.isoformat()] = allocated
            if allocated_days:
                task_allocations.append(
                    {
                        "task_id": task.id,
                        "title": task.title,
                        "due": task_end,
                        "days": [day.isoformat() for day in planned_days if day in capacity_days],
                        "daily": allocated_days,
                        "source": {
                            "version": task.version,
                            "estimated_minutes": task.estimated_minutes,
                            "planned_start": task_start,
                            "due": task_end,
                        },
                    }
                )
    source_snapshot = {
        str(allocation["task_id"]): allocation["source"]
        for allocation in task_allocations
    }
    capacity_snapshot = {
        "supplier_id": row.supplier_id,
        "user_id": row.user_id,
        "group_id": row.group_id,
        "group_member_ids": list(row.group_member_ids or []),
        "starts": row.starts,
        "ends": row.ends,
        "minutes": row.minutes,
    }
    plan_history = row.leveling_plans or []
    latest_plan = plan_history[-1] if plan_history else None
    plan_stale = False
    current_shifts = []
    plan_active = False
    if latest_plan:
        plan_stale = (
            latest_plan.get("capacity") != capacity_snapshot
            or latest_plan.get("source") != source_snapshot
        )
        if not plan_stale:
            try:
                apply_capacity_moves(task_allocations, latest_plan.get("shifts", []))
                current_shifts = list(latest_plan.get("shifts", []))
                plan_active = True
            except (TypeError, ValueError, KeyError):
                plan_stale = True

    daily_demand = {day: 0 for day in capacity_days}
    daily_tasks = {day: 0 for day in capacity_days}
    for allocation in task_allocations:
        for day_key, minutes in allocation["daily"].items():
            day = date.fromisoformat(day_key)
            if day in daily_demand and minutes > 0:
                daily_demand[day] += minutes
                daily_tasks[day] += 1
    activity_numbers = {task.id: task.activity_number for task in tasks}
    leveled_demand, suggested_shifts = recommend_capacity_moves(
        {day.isoformat(): minutes for day, minutes in daily_capacity.items()},
        {day.isoformat(): minutes for day, minutes in daily_demand.items()},
        task_allocations,
    )
    daily = [
        {
            "date": day.isoformat(),
            "demand_minutes": daily_demand[day],
            "suggested_demand_minutes": leveled_demand[day.isoformat()],
            "capacity_minutes": daily_capacity[day],
            "task_count": daily_tasks[day],
            "overload_minutes": max(0, daily_demand[day] - daily_capacity[day]),
            "suggested_overload_minutes": max(
                0, leveled_demand[day.isoformat()] - daily_capacity[day]
            ),
        }
        for day in capacity_days
    ]
    demand = sum(daily_demand.values())
    payload = {
        "id": row.id,
        "supplier_id": row.supplier_id,
        "user_id": row.user_id,
        "group_id": row.group_id,
        "group_name": group.name if group else None,
        "group_member_count": len(row.group_member_ids or []) if row.group_id is not None else None,
        "starts": row.starts,
        "ends": row.ends,
        "minutes": row.minutes,
        "notes": row.notes,
        "demand_minutes": demand,
        "demand_tasks": included,
        "unplanned_tasks": unplanned,
        "daily": daily,
        "utilization_percent": round(demand * 100 / row.minutes, 1) if row.minutes else None,
        "overload_minutes": sum(day["overload_minutes"] for day in daily),
        "suggested_overload_minutes": sum(day["suggested_overload_minutes"] for day in daily),
        "levelable_minutes": sum(item["minutes"] for item in suggested_shifts),
        "suggested_shift_count": len(suggested_shifts),
        "suggested_shifts": [
            {**item, "activity_number": activity_numbers.get(item["task_id"])}
            for item in suggested_shifts[:50]
        ],
        "leveling_plan_version": row.leveling_plan_version,
        "leveling_plan_active": plan_active,
        "leveling_plan_stale": plan_stale,
        "leveling_plan_applied_at": latest_plan.get("created_at") if plan_active else None,
        "_leveling": {
            "capacity": capacity_snapshot,
            "source": source_snapshot,
            "previous_shifts": current_shifts,
            "suggested_shifts": suggested_shifts,
        },
    }
    if not include_internal:
        payload.pop("_leveling")
    return payload


@app.post(PREFIX + "/capacity/{identity}/level")
def apply_capacity_leveling(
    identity: int,
    data: CapacityLevelingApply,
    user=Depends(current_user),
    db=Depends(get_db),
):
    require(user, "manage_capacity")
    row = db.get(ResourceCapacity, identity)
    if not row:
        fail("Capacidade não encontrada.", 404)
    current = capacity_payload(db, row, include_internal=True)
    if data.expected_plan_version != current["leveling_plan_version"]:
        fail("A previsão de capacidade foi alterada. Atualize e tente novamente.", 409, "CONFLICT")
    leveling = current["_leveling"]
    additions = leveling["suggested_shifts"]
    if not additions:
        fail("Não há recomendações aplicáveis nesta previsão.", 409, "NO_LEVELING_MOVES")
    claimed = db.execute(
        update(ResourceCapacity)
        .where(
            ResourceCapacity.id == row.id,
            ResourceCapacity.leveling_plan_version == data.expected_plan_version,
        )
        .values(leveling_plan_version=data.expected_plan_version + 1)
    )
    if claimed.rowcount != 1:
        fail("A previsão de capacidade foi alterada. Atualize e tente novamente.", 409, "CONFLICT")
    row.leveling_plan_version = data.expected_plan_version + 1
    plan = {
        "version": row.leveling_plan_version,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "author_id": user.id,
        "capacity": leveling["capacity"],
        "source": leveling["source"],
        "shifts": [*leveling["previous_shifts"], *additions],
        "shift_count": len(leveling["previous_shifts"]) + len(additions),
        "shifted_minutes": sum(
            item["minutes"] for item in [*leveling["previous_shifts"], *additions]
        ),
    }
    row.leveling_plans = [*(row.leveling_plans or []), plan]
    audit(
        db,
        user,
        "capacity",
        row.id,
        "leveling_applied",
        plan_snapshot=plan,
        previous_version=current["leveling_plan_version"],
    )
    db.commit()
    return capacity_payload(db, row)


def validate_capacity_overlap(db, data, exclude_id=None):
    resource_filter = (
        ResourceCapacity.user_id == data.user_id
        if data.user_id is not None
        else ResourceCapacity.group_id == data.group_id
        if data.group_id is not None
        else ResourceCapacity.supplier_id == data.supplier_id
    )
    query = select(ResourceCapacity.id).where(
        resource_filter,
        ResourceCapacity.starts <= data.ends.isoformat(),
        ResourceCapacity.ends >= data.starts.isoformat(),
    )
    if exclude_id is not None:
        query = query.where(ResourceCapacity.id != exclude_id)
    if db.scalar(query.limit(1)):
        fail("Já existe capacidade cadastrada para esse recurso em um período sobreposto.", 409)


@app.get(PREFIX + "/directory/users")
def capacity_user_directory(user=Depends(current_user), db=Depends(get_db)):
    require(user, "manage_capacity")
    return [
        {"id": row.id, "username": row.username, "role": row.role}
        for row in db.scalars(
            select(User)
            .where(User.active.is_(True), User.role != "supplier")
            .order_by(User.username)
            .limit(500)
        )
    ]


@app.get(PREFIX + "/capacity/groups")
def capacity_group_directory(user=Depends(current_user), db=Depends(get_db)):
    require(user, "manage_capacity")
    groups = []
    for group in db.scalars(
        select(UserGroup).where(UserGroup.active.is_(True)).order_by(UserGroup.name, UserGroup.id)
    ):
        member_ids = list(
            db.scalars(
                select(UserGroupMembership.user_id)
                .join(User, User.id == UserGroupMembership.user_id)
                .where(
                    UserGroupMembership.group_id == group.id,
                    User.active.is_(True),
                    User.role != "supplier",
                )
                .order_by(UserGroupMembership.user_id)
            )
        )
        if member_ids:
            groups.append({"id": group.id, "name": group.name, "member_count": len(member_ids)})
    return groups


def capacity_group_member_snapshot(db, group_id):
    group = db.get(UserGroup, group_id)
    if not group or not group.active:
        fail("Equipe indisponível para planejamento de capacidade.")
    member_ids = list(
        db.scalars(
            select(UserGroupMembership.user_id)
            .join(User, User.id == UserGroupMembership.user_id)
            .where(
                UserGroupMembership.group_id == group_id,
                User.active.is_(True),
                User.role != "supplier",
            )
            .order_by(UserGroupMembership.user_id)
        )
    )
    if not member_ids:
        fail("Adicione ao menos uma pessoa interna ativa à equipe.")
    return member_ids


@app.get(PREFIX + "/directory/assignees")
def task_assignee_directory(user=Depends(current_user), db=Depends(get_db)):
    require(user, "create_tasks")
    return [
        {"id": row.id, "username": row.username, "role": row.role}
        for row in db.scalars(
            select(User)
            .where(User.active.is_(True), User.role != "supplier")
            .order_by(User.username)
            .limit(500)
        )
    ]


@app.get(PREFIX + "/directory/workflow-assignees")
def workflow_assignee_directory(user=Depends(current_user), db=Depends(get_db)):
    if not (allowed(user, "manage_workflows") or allowed(user, "manage_automation")):
        fail("Permissão insuficiente.", 403, "FORBIDDEN")
    return [
        {"id": row.id, "username": row.username, "role": row.role}
        for row in db.scalars(
            select(User)
            .where(User.active.is_(True), User.role != "supplier")
            .order_by(User.username)
            .limit(500)
        )
    ]


@app.post(PREFIX + "/capacity", status_code=201)
def create_capacity(data: CapacityInput, user=Depends(current_user), db=Depends(get_db)):
    require(user, "manage_capacity")
    if data.supplier_id and not db.get(Supplier, data.supplier_id):
        fail("Profissional não encontrado.")
    if data.user_id and not db.get(User, data.user_id):
        fail("Usuário não encontrado.")
    group_member_ids = capacity_group_member_snapshot(db, data.group_id) if data.group_id else []
    validate_capacity_overlap(db, data)
    row = ResourceCapacity(
        **data.model_dump(mode="json"),
        group_member_ids=group_member_ids,
        author_id=user.id,
    )
    db.add(row)
    db.flush()
    audit(
        db,
        user,
        "capacity",
        row.id,
        "created",
        starts=row.starts,
        ends=row.ends,
        minutes=row.minutes,
        supplier_id=row.supplier_id,
        user_id=row.user_id,
        group_id=row.group_id,
        group_member_count=len(group_member_ids),
    )
    db.commit()
    return capacity_payload(db, row)


@app.put(PREFIX + "/capacity/{identity}")
def update_capacity(
    identity: int, data: CapacityInput, user=Depends(current_user), db=Depends(get_db)
):
    require(user, "manage_capacity")
    row = db.get(ResourceCapacity, identity)
    if not row:
        fail("Capacidade não encontrada.", 404)
    if data.supplier_id and not db.get(Supplier, data.supplier_id):
        fail("Profissional não encontrado.")
    if data.user_id and not db.get(User, data.user_id):
        fail("Usuário não encontrado.")
    group_member_ids = capacity_group_member_snapshot(db, data.group_id) if data.group_id else []
    validate_capacity_overlap(db, data, identity)
    for key, value in data.model_dump(mode="json").items():
        setattr(row, key, value)
    row.group_member_ids = group_member_ids
    audit(
        db,
        user,
        "capacity",
        row.id,
        "updated",
        starts=row.starts,
        ends=row.ends,
        minutes=row.minutes,
        group_id=row.group_id,
        group_member_count=len(group_member_ids),
    )
    db.commit()
    return capacity_payload(db, row)


@app.delete(PREFIX + "/capacity/{identity}")
def delete_capacity(identity: int, user=Depends(current_user), db=Depends(get_db)):
    require(user, "manage_capacity")
    row = db.get(ResourceCapacity, identity)
    if not row:
        fail("Capacidade não encontrada.", 404)
    audit(db, user, "capacity", row.id, "deleted", starts=row.starts, ends=row.ends)
    db.delete(row)
    db.commit()
    return {"ok": True}


def workflow_payload(row):
    return {
        "id": row.id,
        "source": row.source,
        "target": row.target,
        "enabled": row.enabled,
        "roles": row.roles,
        "work_types": row.work_types or [],
        "type_rules": row.type_rules or {},
        "required_fields": row.required_fields,
        "conditions": row.conditions or [],
        "actions": row.actions or [],
    }


def validate_workflow_assignees(db, data):
    for condition in data.conditions:
        if condition.field == "assignee":
            active_internal_user(db, condition.value)
    for configured in data.actions:
        if configured.action in {"assign_internal_user", "add_watcher"}:
            active_internal_user(db, configured.config["user_id"])
    for policy in data.type_rules.values():
        for condition in policy.conditions:
            if condition.field == "assignee":
                active_internal_user(db, condition.value)
        for configured in policy.actions:
            if configured.action in {"assign_internal_user", "add_watcher"}:
                active_internal_user(db, configured.config["user_id"])


@app.get(PREFIX + "/workflows/transitions")
def list_workflow_transitions(user=Depends(current_user), db=Depends(get_db)):
    return [
        workflow_payload(row)
        for row in db.scalars(
            select(WorkflowTransition).order_by(
                WorkflowTransition.source, WorkflowTransition.target
            )
        )
    ]


@app.post(PREFIX + "/workflows/transitions", status_code=201)
def create_workflow_transition(
    data: WorkflowTransitionInput, user=Depends(current_user), db=Depends(get_db)
):
    require(user, "manage_workflows")
    validate_workflow_assignees(db, data)
    statuses = {row.key for row in db.scalars(select(KanbanColumn))}
    if data.source not in statuses or data.target not in statuses or data.source == data.target:
        fail("Selecione duas etapas diferentes do quadro.")
    row = WorkflowTransition(**data.model_dump(), author_id=user.id)
    db.add(row)
    db.flush()
    audit(
        db,
        user,
        "workflow",
        row.id,
        "transition_configured",
        source=row.source,
        target=row.target,
        enabled=row.enabled,
        work_types=row.work_types or [],
        type_rules=row.type_rules or {},
        conditions=row.conditions or [],
        actions=row.actions or [],
    )
    db.commit()
    return workflow_payload(row)


@app.put(PREFIX + "/workflows/transitions/{identity}")
def update_workflow_transition(
    identity: int, data: WorkflowTransitionInput, user=Depends(current_user), db=Depends(get_db)
):
    require(user, "manage_workflows")
    validate_workflow_assignees(db, data)
    row = db.get(WorkflowTransition, identity)
    if not row:
        fail("Transição não encontrada.", 404)
    statuses = {item.key for item in db.scalars(select(KanbanColumn))}
    if data.source not in statuses or data.target not in statuses or data.source == data.target:
        fail("Selecione duas etapas diferentes do quadro.")
    for key, value in data.model_dump().items():
        setattr(row, key, value)
    row.updated_at = datetime.now(timezone.utc).isoformat()
    audit(
        db,
        user,
        "workflow",
        row.id,
        "transition_updated",
        source=row.source,
        target=row.target,
        enabled=row.enabled,
        work_types=row.work_types or [],
        type_rules=row.type_rules or {},
        conditions=row.conditions or [],
        actions=row.actions or [],
    )
    db.commit()
    return workflow_payload(row)


@app.delete(PREFIX + "/workflows/transitions/{identity}")
def delete_workflow_transition(identity: int, user=Depends(current_user), db=Depends(get_db)):
    require(user, "manage_workflows")
    row = db.get(WorkflowTransition, identity)
    if not row:
        fail("Transição não encontrada.", 404)
    audit(db, user, "workflow", row.id, "transition_removed", source=row.source, target=row.target)
    db.delete(row)
    db.commit()
    return {"ok": True}


def automation_payload(row):
    actions = row.actions or [{"action": row.action, "config": row.config or {}}]
    return {
        "id": row.id,
        "name": row.name,
        "trigger": row.trigger,
        "schedule_time": row.schedule_time,
        "schedule_frequency": row.schedule_frequency or "daily",
        "schedule_weekdays": row.schedule_weekdays or [],
        "conditions": row.conditions,
        "action": row.action,
        "config": row.config,
        "actions": actions,
        "enabled": row.enabled,
    }


@app.get(PREFIX + "/automations")
def list_automations(user=Depends(current_user), db=Depends(get_db)):
    require(user, "manage_automation")
    return [
        automation_payload(row)
        for row in db.scalars(select(AutomationRule).order_by(AutomationRule.id))
    ]


@app.get(PREFIX + "/automations/runs")
def list_automation_runs(
    limit: int = 50,
    offset: int = 0,
    user=Depends(current_user),
    db=Depends(get_db),
):
    """Return a safe, paginated audit view of automation actions."""
    require(user, "manage_automation")
    if not 1 <= limit <= 100 or offset < 0:
        fail("Paginação inválida.", 422)
    rows = db.execute(
        select(Audit, Task)
        .join(Task, (Audit.entity == "task") & (Audit.entity_id == Task.id))
        .where(Audit.action == "automation_applied")
        .order_by(Audit.created_at.desc(), Audit.id.desc())
        .offset(offset)
        .limit(limit)
    ).all()
    return [
        {
            "id": audit_row.id,
            "created_at": audit_row.created_at,
            "rule_id": audit_row.details.get("rule_id"),
            "rule_name": audit_row.details.get("rule_name", "Automação"),
            "trigger": audit_row.details.get("trigger", "unknown"),
            "task_id": task.id,
            "task_key": f"Atividade {task.activity_number}",
            "task_title": task.title,
            "actor_name": audit_row.details.get("actor_name", "Sistema"),
            "changed_fields": sorted(
                key for key in (audit_row.details.get("changes") or {})
                if isinstance(key, str) and len(key) <= 80
            ),
            "comments_added": len(audit_row.details.get("comment_ids") or []),
            "watchers_added": len(audit_row.details.get("watcher_ids_added") or []),
            "skipped_actions": len(audit_row.details.get("skipped_actions") or []),
        }
        for audit_row, task in rows
    ]


@app.post(PREFIX + "/automations", status_code=201)
def create_automation(data: AutomationRuleInput, user=Depends(current_user), db=Depends(get_db)):
    require(user, "manage_automation")
    for configured in data.actions:
        if configured.action in {"assign_internal_user", "add_watcher"}:
            active_internal_user(db, configured.config["user_id"])
    for identity in data.conditions.get("assignee_user_ids", []):
        active_internal_user(db, identity)
    row = AutomationRule(**data.model_dump(), author_id=user.id)
    db.add(row)
    db.flush()
    audit(
        db,
        user,
        "automation",
        row.id,
        "created",
        name=row.name,
        trigger=row.trigger,
        configured_action=row.action,
        schedule_time=row.schedule_time,
        schedule_frequency=row.schedule_frequency,
        schedule_weekdays=row.schedule_weekdays or [],
    )
    db.commit()
    return automation_payload(row)


@app.put(PREFIX + "/automations/{identity}")
def update_automation(
    identity: int, data: AutomationRuleInput, user=Depends(current_user), db=Depends(get_db)
):
    require(user, "manage_automation")
    for configured in data.actions:
        if configured.action in {"assign_internal_user", "add_watcher"}:
            active_internal_user(db, configured.config["user_id"])
    for identity in data.conditions.get("assignee_user_ids", []):
        active_internal_user(db, identity)
    row = db.get(AutomationRule, identity)
    if not row:
        fail("Automação não encontrada.", 404)
    schedule_before = {
        "time": row.schedule_time,
        "frequency": row.schedule_frequency or "daily",
        "weekdays": row.schedule_weekdays or [],
    }
    for key, value in data.model_dump().items():
        setattr(row, key, value)
    row.updated_at = datetime.now(timezone.utc).isoformat()
    audit(
        db,
        user,
        "automation",
        row.id,
        "updated",
        name=row.name,
        enabled=row.enabled,
        schedule_before=schedule_before,
        schedule_after={
            "time": row.schedule_time,
            "frequency": row.schedule_frequency,
            "weekdays": row.schedule_weekdays or [],
        },
    )
    db.commit()
    return automation_payload(row)


@app.delete(PREFIX + "/automations/{identity}")
def delete_automation(identity: int, user=Depends(current_user), db=Depends(get_db)):
    require(user, "manage_automation")
    row = db.get(AutomationRule, identity)
    if not row:
        fail("Automação não encontrada.", 404)
    audit(db, user, "automation", row.id, "deleted", name=row.name)
    db.delete(row)
    db.commit()
    return {"ok": True}


def internal_manager(user):
    if user.role not in {"admin", "manager"}:
        fail("Somente administradores e gestores podem configurar o quadro.", 403)


@app.get(PREFIX + "/board/columns")
def board_columns(user=Depends(current_user), db=Depends(get_db)):
    return [
        {
            "key": row.key,
            "title": row.title,
            "is_system": row.is_system,
            "category": row.category,
            "view_order": row.view_order,
            "wip_limit": row.wip_limit,
        }
        for row in db.scalars(select(KanbanColumn).order_by(KanbanColumn.view_order))
    ]


@app.post(PREFIX + "/board/columns", status_code=201)
def add_board_column(data: KanbanColumnCreate, user=Depends(current_user), db=Depends(get_db)):
    internal_manager(user)
    rows = list(db.scalars(select(KanbanColumn).order_by(KanbanColumn.workflow_order)))
    last_order = max((row.workflow_order for row in rows), default=0)
    row = KanbanColumn(
        key="custom_" + uuid4().hex[:16],
        title=data.title,
        is_system=False,
        category="in_progress",
        workflow_order=last_order + 100,
        view_order=max((column.view_order for column in rows), default=-1) + 1,
    )
    db.add(row)
    audit(db, user, "kanban", 1, "column_created", key=row.key, title=row.title)
    db.commit()
    return {
        "key": row.key,
        "title": row.title,
        "is_system": row.is_system,
        "category": row.category,
        "view_order": row.view_order,
        "wip_limit": row.wip_limit,
    }


@app.put(PREFIX + "/board/columns/order")
def order_board_columns(data: KanbanColumnOrder, user=Depends(current_user), db=Depends(get_db)):
    internal_manager(user)
    rows = list(db.scalars(select(KanbanColumn)))
    by_key = {row.key: row for row in rows}
    if len(data.keys) != len(rows) or set(data.keys) != set(by_key):
        fail("A ordem deve incluir todas as colunas atuais exatamente uma vez.")
    for index, key in enumerate(data.keys):
        by_key[key].view_order = -index - 1
    db.flush()
    for index, key in enumerate(data.keys):
        by_key[key].view_order = index
    audit(db, user, "kanban", 1, "columns_reordered", keys=data.keys)
    db.commit()
    return board_columns(user, db)


@app.put(PREFIX + "/board/columns/{key}")
def rename_board_column(
    key: str, data: KanbanColumnRename, user=Depends(current_user), db=Depends(get_db)
):
    internal_manager(user)
    row = get_column(db, key)
    if not row:
        fail("Coluna não encontrada.", 404)
    if data.category is not None and ((key == "done") != (data.category == "done")):
        fail("A categoria Concluído é reservada à coluna estrutural Concluído.")
    previous = {"title": row.title, "category": row.category, "wip_limit": row.wip_limit}
    if data.title is not None:
        row.title = data.title
    if data.category is not None:
        row.category = data.category
    if "wip_limit" in data.model_fields_set:
        row.wip_limit = data.wip_limit
    audit(
        db,
        user,
        "kanban",
        1,
        "column_updated",
        key=key,
        previous=previous,
        title=row.title,
        category=row.category,
        wip_limit=row.wip_limit,
    )
    db.commit()
    return {
        "key": row.key,
        "title": row.title,
        "is_system": row.is_system,
        "category": row.category,
        "view_order": row.view_order,
        "wip_limit": row.wip_limit,
    }


@app.delete(PREFIX + "/board/columns/{key}")
def delete_board_column(key: str, user=Depends(current_user), db=Depends(get_db)):
    internal_manager(user)
    row = get_column(db, key)
    if not row:
        fail("Coluna não encontrada.", 404)
    if row.is_system:
        fail("As colunas estruturais não podem ser excluídas.")
    if db.scalar(select(Task.id).where(Task.status == key).limit(1)):
        fail("Mova os cards para outra coluna antes de excluí-la.", 409)
    db.delete(row)
    db.flush()
    remaining = list(db.scalars(select(KanbanColumn).order_by(KanbanColumn.view_order)))
    for index, column in enumerate(remaining):
        column.view_order = -index - 1
    db.flush()
    for index, column in enumerate(remaining):
        column.view_order = index
    audit(db, user, "kanban", 1, "column_deleted", key=key, title=row.title)
    db.commit()
    return {"ok": True}


def saved_filter_payload(row):
    return {
        "id": row.id,
        "name": row.name,
        "query": row.query,
        "shared": row.shared,
        "shared_roles": row.shared_roles or [],
        "shared_group_ids": row.shared_group_ids or [],
        "owner_id": row.owner_id,
        "updated_at": row.updated_at,
    }


def validate_saved_filter(db, user, data):
    if data.shared:
        require(user, "manage_planning")
    validate_shared_groups(db, data.shared_group_ids)
    apply_query(
        select(Task),
        data.query,
        actor_user_id=user.id,
        actor_role=user.role,
        allow_configuration_history=user.role == "admin",
    )


def saved_filter_name_conflict(db, user_id, name, identity=None):
    query = select(SavedFilter.id).where(
        SavedFilter.owner_id == user_id,
        func.lower(SavedFilter.name) == name.casefold(),
    )
    if identity is not None:
        query = query.where(SavedFilter.id != identity)
    return db.scalar(query) is not None


@app.get(PREFIX + "/saved-filters")
def list_saved_filters(
    offset: int = Query(default=0, ge=0, le=100000),
    limit: int = Query(default=100, ge=1, le=200),
    user=Depends(current_user),
    db=Depends(get_db),
):
    query = select(SavedFilter).where(SavedFilter.owner_id == user.id)
    if user.role != "supplier":
        query = select(SavedFilter).where(
            (SavedFilter.owner_id == user.id) | SavedFilter.shared.is_(True)
        )
    rows = db.scalars(query.order_by(SavedFilter.updated_at.desc(), SavedFilter.id.desc()))
    visible = [
        row for row in rows
        if row.owner_id == user.id or shared_with_user(row, user, db)
    ]
    return [saved_filter_payload(row) for row in visible[offset : offset + limit]]


@app.post(PREFIX + "/saved-filters", status_code=201)
def create_saved_filter(data: SavedFilterInput, user=Depends(current_user), db=Depends(get_db)):
    validate_saved_filter(db, user, data)
    if saved_filter_name_conflict(db, user.id, data.name):
        fail("Você já tem um filtro salvo com esse nome.", 409, "DUPLICATE_FILTER")
    row = SavedFilter(owner_id=user.id, **data.model_dump())
    db.add(row)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        fail("Você já tem um filtro salvo com esse nome.", 409, "DUPLICATE_FILTER")
    audit(
        db,
        user,
        "saved_filter",
        row.id,
        "created",
        name=row.name,
        shared=row.shared,
        shared_roles=row.shared_roles or [],
        shared_group_ids=row.shared_group_ids or [],
    )
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        fail("Você já tem um filtro salvo com esse nome.", 409, "DUPLICATE_FILTER")
    return saved_filter_payload(row)


@app.put(PREFIX + "/saved-filters/{identity}")
def update_saved_filter(
    identity: int,
    data: SavedFilterInput,
    user=Depends(current_user),
    db=Depends(get_db),
):
    row = db.scalar(
        select(SavedFilter).where(SavedFilter.id == identity, SavedFilter.owner_id == user.id)
    )
    if not row:
        fail("Filtro salvo não encontrado.", 404)
    validate_saved_filter(db, user, data)
    if saved_filter_name_conflict(db, user.id, data.name, identity):
        fail("Você já tem um filtro salvo com esse nome.", 409, "DUPLICATE_FILTER")
    before = {"name": row.name, "query_length": len(row.query), "shared": row.shared}
    for key, value in data.model_dump().items():
        setattr(row, key, value)
    row.updated_at = datetime.now(timezone.utc).isoformat()
    audit(
        db,
        user,
        "saved_filter",
        row.id,
        "updated",
        name=row.name,
        before=before,
        shared=row.shared,
        shared_roles=row.shared_roles or [],
        shared_group_ids=row.shared_group_ids or [],
    )
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        fail("Você já tem um filtro salvo com esse nome.", 409, "DUPLICATE_FILTER")
    return saved_filter_payload(row)


@app.delete(PREFIX + "/saved-filters/{identity}")
def delete_saved_filter(identity: int, user=Depends(current_user), db=Depends(get_db)):
    row = db.scalar(
        select(SavedFilter).where(SavedFilter.id == identity, SavedFilter.owner_id == user.id)
    )
    if not row:
        fail("Filtro salvo não encontrado.", 404)
    audit(db, user, "saved_filter", row.id, "deleted", name=row.name, shared=row.shared)
    db.delete(row)
    db.commit()
    return {"ok": True}


def view_payload(row):
    return {
        "id": row.id,
        "name": row.name,
        "layout": row.layout,
        "config": row.config,
        "shared": row.shared,
        "shared_roles": row.shared_roles or [],
        "shared_group_ids": row.shared_group_ids or [],
        "position": row.position,
        "owner_id": row.user_id,
    }


@app.get(PREFIX + "/board/views")
def saved_views(user=Depends(current_user), db=Depends(get_db)):
    query = select(KanbanSavedView).where(KanbanSavedView.user_id == user.id)
    if user.role != "supplier":
        query = select(KanbanSavedView).where(
            (KanbanSavedView.user_id == user.id) | KanbanSavedView.shared.is_(True)
        )
    rows = db.scalars(query.order_by(KanbanSavedView.position, KanbanSavedView.id))
    return [
        view_payload(row)
        for row in rows
        if row.user_id == user.id
        or shared_with_user(row, user, db)
    ]


@app.post(PREFIX + "/board/views", status_code=201)
def create_saved_view(data: SavedViewInput, user=Depends(current_user), db=Depends(get_db)):
    if data.shared:
        require(user, "manage_planning")
    validate_shared_groups(db, data.shared_group_ids)
    row = KanbanSavedView(user_id=user.id, **data.model_dump())
    db.add(row)
    db.commit()
    return view_payload(row)


@app.put(PREFIX + "/board/views/order")
def order_saved_views(data: SavedViewOrder, user=Depends(current_user), db=Depends(get_db)):
    rows = list(db.scalars(select(KanbanSavedView).where(KanbanSavedView.user_id == user.id)))
    by_id = {row.id: row for row in rows}
    if len(data.ids) != len(rows) or set(data.ids) != set(by_id):
        fail("A ordem deve incluir todas as suas visualizações exatamente uma vez.")
    for index, identity in enumerate(data.ids):
        by_id[identity].position = index
    db.commit()
    return saved_views(user, db)


@app.put(PREFIX + "/board/views/{identity}")
def update_saved_view(
    identity: int, data: SavedViewInput, user=Depends(current_user), db=Depends(get_db)
):
    row = db.scalar(
        select(KanbanSavedView).where(
            KanbanSavedView.id == identity, KanbanSavedView.user_id == user.id
        )
    )
    if not row:
        fail("Visualização não encontrada.", 404)
    if data.shared:
        require(user, "manage_planning")
    validate_shared_groups(db, data.shared_group_ids)
    for key, value in data.model_dump().items():
        setattr(row, key, value)
    db.commit()
    return view_payload(row)


@app.delete(PREFIX + "/board/views/{identity}")
def delete_saved_view(identity: int, user=Depends(current_user), db=Depends(get_db)):
    row = db.scalar(
        select(KanbanSavedView).where(
            KanbanSavedView.id == identity, KanbanSavedView.user_id == user.id
        )
    )
    if not row:
        fail("Visualização não encontrada.", 404)
    db.delete(row)
    db.commit()
    return {"ok": True}


@app.put(PREFIX + "/tasks/{identity}/schedule")
def update_task_schedule(
    identity: int, data: TaskScheduleInput, user=Depends(current_user), db=Depends(get_db)
):
    if user.role == "supplier":
        row = get_task(db, user, identity, True, for_update=True)
        version(row, data.version)
        if row.status == "done":
            fail("Reabra a atividade antes de alterar a data de início.", 409)
        requested_due = data.due.isoformat() if data.due else None
        if requested_due != row.due:
            fail("Apenas gestores ou administradores podem alterar o prazo.", 403)
        previous_due = row.due
        row.planned_start = data.planned_start.isoformat() if data.planned_start else None
        row.version += 1
    else:
        require(user, "create_tasks")
        row = get_task(db, user, identity, True, for_update=True)
        version(row, data.version)
        if row.status == "done":
            fail("Reabra a atividade antes de alterar o cronograma.", 409)
        previous_due = row.due
        if data.planned_start and data.due and data.due < data.planned_start and requested_due_changed(row, data):
            fail("O prazo deve ser igual ou posterior ao início planejado.")
        row.planned_start = data.planned_start.isoformat() if data.planned_start else None
        row.due = data.due.isoformat() if data.due else None
        row.version += 1
    audit(
        db, user, "task", row.id, "schedule_changed", planned_start=row.planned_start, due=row.due
    )
    if previous_due != row.due:
        run_automations(
            db,
            user,
            row,
            "due_changed",
            event_context={"old_due": previous_due, "new_due": row.due},
        )
    db.commit()
    return task_payload(db, user, row)


def requested_due_changed(row, data) -> bool:
    return (data.due.isoformat() if data.due else None) != row.due


def eligible_creation_sprints(user):
    return select(Sprint).execution_options(skip_board_scope=True).where(
        Sprint.archived.is_(False),
        Sprint.state != "closed",
    )


@app.get(PREFIX + "/sprints/creation-options")
def sprint_creation_options(user=Depends(current_user), db=Depends(get_db)):
    rows = db.scalars(eligible_creation_sprints(user).order_by(Sprint.starts.desc(), Sprint.id.desc()))
    return [{"id": row.id, "name": row.name, "color": row.color, "starts": row.starts, "ends": row.ends, "state": row.state} for row in rows]


def link_task_to_sprint(db, user, task, sprint):
    origin = task.status
    task.sprint_id, task.status = sprint.id, "backlog_sprint"
    sprint.version += 1
    db.add(SprintTask(task_id=task.id, sprint_id=sprint.id))
    audit(
        db,
        user,
        "task",
        task.id,
        "included_in_sprint",
        sprint_id=sprint.id,
        origin=origin,
        destination=task.status,
        estimated_minutes=task.estimated_minutes,
    )
    run_automations(
        db, user, task, "sprint_scope_changed",
        event_context={"action": "added", "sprint_id": sprint.id},
    )


def link_labeled_tasks_to_sprint(db, sprint: Sprint):
    db.info["allow_cross_board_sprint_cleanup"] = True
    try:
        candidates = list(
            db.scalars(
                select(Task)
                .execution_options(skip_board_scope=True)
                .where(Task.archived.is_(False))
            )
        )
        for task in candidates:
            labels = task.labels or []
            if not any(
                isinstance(lbl, dict) and sprint_matches_label(sprint.name, lbl.get("text"))
                for lbl in labels
            ):
                continue
            existing_sids = list(
                dict.fromkeys(
                    [int(sid) for sid in (task.sprint_ids or []) if sid]
                    + ([int(task.sprint_id)] if task.sprint_id else [])
                )
            )
            if sprint.id not in existing_sids:
                existing_sids.append(sprint.id)
                task.sprint_ids = existing_sids
                task.sprint_id = existing_sids[-1]
            existing_links = list(db.scalars(select(SprintTask).where(SprintTask.task_id == task.id)))
            if not any(link.sprint_id == sprint.id for link in existing_links):
                has_active = any(link.active_key == "active" for link in existing_links)
                db.add(
                    SprintTask(
                        task_id=task.id,
                        sprint_id=sprint.id,
                        active_key=None if has_active else "active",
                    )
                )
        db.flush()
    finally:
        db.info.pop("allow_cross_board_sprint_cleanup", None)


@app.post(PREFIX + "/tasks", status_code=201)
def create_task(data: TaskCreate, user=Depends(current_user), db=Depends(get_db)):
    if user.role == "manager":
        require(user, "create_tasks")
    elif user.role == "supplier":
        professional = supplier_for(db, user)
        if not professional:
            fail("Perfil profissional não vinculado.", 403)
        if data.assignee_user_id is not None:
            fail("O profissional não pode definir responsável interno.", 403)
        if data.supplier_id != professional.id:
            fail("Você só pode criar atividades atribuídas ao seu próprio perfil.", 403)
    elif user.role != "admin":
        fail("Sem autorização para criar atividades.", 403)
    label_sprint_ids = resolve_sprint_ids_from_labels(db, data.labels or [])
    requested_sprint_ids = list(dict.fromkeys(
        [int(sid) for sid in (data.sprint_ids or []) if sid and sid > 0]
        + ([int(data.sprint_id)] if data.sprint_id is not None else [])
        + label_sprint_ids
    ))
    primary_sprint = None
    if requested_sprint_ids:
        matched_sprints = list(
            db.scalars(
                select(Sprint)
                .execution_options(skip_board_scope=True)
                .where(Sprint.id.in_(requested_sprint_ids), Sprint.archived.is_(False))
                .with_for_update()
            )
        )
        if len(matched_sprints) != len(requested_sprint_ids):
            fail("Uma ou mais sprints selecionadas não foram encontradas.")
        by_id = {s.id: s for s in matched_sprints}
        primary_sprint = by_id[requested_sprint_ids[-1]]
    if user.role == "supplier" and data.parent_id is not None:
        get_task(db, user, data.parent_id, for_update=True)
    validate_parent(db, None, data.parent_id, data.work_type)
    validate_board_order(db, data.report_os)
    project, order = resolve_card_project(db, data)
    validate_service(data.report_service, db=db)
    initial_status = (data.status or "backlog").strip()
    if initial_status not in {"backlog", "backlog_sprint", "todo", "production", "review", "done"}:
        if not get_column(db, initial_status):
            fail("Coluna de destino inválida.")
    if initial_status in {"review", "done"}:
        fail("Não é possível criar uma atividade diretamente em Homologação ou Concluído.", 422)
    if initial_status in {"backlog_sprint", "todo"} and not requested_sprint_ids:
        fail("Selecione ao menos uma sprint para criar uma tarefa em Backlog Sprint ou A fazer.")
    row = Task(
        title=data.title,
        description=data.description,
        report_os=order.code,
        report_project=project.name,
        project_id=project.id,
        report_service=data.report_service,
        work_type=data.work_type,
        parent_id=data.parent_id,
        labels=[label.model_dump() for label in data.labels or []],
        checklist=[item.model_dump() for item in data.checklist or []],
        due=data.due.isoformat() if data.due else None,
        planned_start=data.planned_start.isoformat() if data.planned_start else None,
        priority=data.priority,
        creator_id=user.id,
    )
    db.add(row)
    db.flush()
    set_supplier(db, user, row, data.supplier_id)
    set_internal_assignee(db, user, row, data.assignee_user_id)
    if data.estimate_policy != "absent":
        db.add(
            SchemaVersion(
                task_id=row.id,
                version=1,
                author_id=user.id,
                values={},
                fields=[
                    {
                        "id": "native_estimated_minutes",
                        "label": "Horas previstas",
                        "type": "native",
                        "native_key": "estimated_minutes",
                        "options": [],
                        "required_for": ["production"]
                        if data.estimate_policy == "required"
                        else [],
                        "visible_to": ["admin", "manager", "supplier"],
                        "editable_by": ["supplier"],
                    }
                ],
            )
        )
    audit(
        db,
        user,
        "task",
        row.id,
        "created",
        estimate_policy=data.estimate_policy,
        status=initial_status,
        initial={
            key: getattr(row, key)
            for key in [
                "title",
                "description",
                "report_os",
                "report_project",
                "report_service",
                "work_type",
                "parent_id",
                "labels",
                "due",
                "planned_start",
                "priority",
                "supplier_id",
                "assignee_user_id",
            ]
        },
    )
    if primary_sprint is not None:
        row.sprint_ids = requested_sprint_ids
        link_task_to_sprint(db, user, row, primary_sprint)
        for extra_sid in requested_sprint_ids:
            if extra_sid != primary_sprint.id:
                db.add(SprintTask(task_id=row.id, sprint_id=extra_sid, active_key=None))
    if data.status and row.status != initial_status:
        row.status = initial_status
        if initial_status not in STATUSES:
            row.board_origin_status = "todo" if requested_sprint_ids else "backlog"
    run_automations(db, user, row, "card_created")
    db.commit()
    return task_payload(db, user, row)


@app.put(PREFIX + "/tasks/{identity}/checklist")
def update_task_checklist(
    identity: int,
    data: ChecklistUpdate,
    user=Depends(current_user),
    db=Depends(get_db),
):
    row = get_task(db, user, identity, True, for_update=True)
    if data.version is not None:
        version(row, data.version)
    if row.status == "done":
        fail("Reabra a atividade antes de alterar a lista de verificação.", 409)
    row.checklist = [item.model_dump() for item in data.checklist]
    row.version += 1
    audit(db, user, "task", row.id, "checklist_updated", total=len(row.checklist), done=sum(1 for i in row.checklist if i.get("done")))
    db.commit()
    return task_payload(db, user, row)


@app.put(PREFIX + "/tasks/{identity}/sprints")
def update_task_sprints(
    identity: int,
    data: TaskSprintsUpdate,
    user=Depends(current_user),
    db=Depends(get_db),
):
    row = get_task(db, user, identity, True, for_update=True)
    if data.version is not None:
        version(row, data.version)
    if row.status == "done":
        fail("Reabra a atividade antes de alterar as sprints.", 409)
    previous_sids = list(row.sprint_ids or ([row.sprint_id] if row.sprint_id else []))
    cleaned_sids = list(dict.fromkeys(int(sid) for sid in data.sprint_ids if sid and sid > 0))
    if row.status in {"backlog_sprint", "todo"} and not cleaned_sids:
        fail("Atividades em Backlog Sprint ou A fazer precisam ter ao menos uma sprint vinculada.")
    if cleaned_sids:
        valid = list(
            db.scalars(
                select(Sprint)
                .execution_options(skip_board_scope=True)
                .where(Sprint.id.in_(cleaned_sids), Sprint.archived.is_(False))
            )
        )
        if len(valid) != len(cleaned_sids):
            fail("Uma ou mais sprints selecionadas não foram encontradas.")
        primary_sid = cleaned_sids[-1]
        row.sprint_ids = cleaned_sids
        row.sprint_id = primary_sid
        existing_links = list(db.scalars(select(SprintTask).where(SprintTask.task_id == row.id)))
        existing_by_sprint = {link.sprint_id: link for link in existing_links}
        for link in existing_links:
            if link.sprint_id not in cleaned_sids:
                db.delete(link)
            elif link.sprint_id != primary_sid and link.active_key is not None:
                link.active_key = None
        db.flush()
        if primary_sid in existing_by_sprint:
            existing_by_sprint[primary_sid].active_key = "active"
        for sid in cleaned_sids:
            if sid not in existing_by_sprint:
                db.add(SprintTask(task_id=row.id, sprint_id=sid, active_key="active" if sid == primary_sid else None))
    else:
        row.sprint_ids = []
        row.sprint_id = None
        for link in db.scalars(select(SprintTask).where(SprintTask.task_id == row.id)):
            db.delete(link)
    row.version += 1
    audit(
        db,
        user,
        "task",
        row.id,
        "sprints_updated",
        previous_sprint_ids=previous_sids,
        sprint_ids=cleaned_sids,
    )
    db.commit()
    return task_payload(db, user, row)


@app.put(PREFIX + "/tasks/{identity}/supplier")
def update_task_supplier(
    identity: int,
    data: TaskSupplierUpdate,
    user=Depends(current_user),
    db=Depends(get_db),
):
    require(user, "create_tasks")
    row = get_task(db, user, identity, True, for_update=True)
    version(row, data.version)
    if row.status == "done":
        fail("Reabra a atividade antes de alterar o profissional.", 409)
    set_supplier(db, user, row, data.supplier_id)
    db.commit()
    return task_payload(db, user, row)


@app.put(PREFIX + "/tasks/{identity}")
def update_task(identity: int, data: TaskEdit, user=Depends(current_user), db=Depends(get_db)):
    require(user, "create_tasks")
    row = get_task(db, user, identity, True, for_update=True)
    version(row, data.version)
    validate_parent(db, row, data.parent_id, data.work_type)
    if row.status == "done":
        fail("Reabra a atividade antes de editar.", 409)
    before = {
        key: getattr(row, key)
        for key in [
            "title",
            "description",
            "report_os",
            "report_project",
            "report_service",
            "work_type",
            "parent_id",
            "labels",
            "sprint_ids",
            "priority",
            "due",
            "planned_start",
            "supplier_id",
            "assignee_user_id",
        ]
    }
    set_supplier(db, user, row, data.supplier_id)
    set_internal_assignee(db, user, row, data.assignee_user_id)
    if data.report_os != row.report_os:
        validate_board_order(db, data.report_os)
    row.title, row.description, row.priority, row.work_type, row.parent_id = (
        data.title,
        data.description,
        data.priority,
        data.work_type,
        data.parent_id,
    )
    project, order = resolve_card_project(db, data)
    row.project_id = project.id
    validate_service(data.report_service, row.report_service, db=db)
    row.report_os, row.report_project, row.report_service = order.code, project.name, data.report_service
    if data.labels is not None:
        row.labels = [label.model_dump() for label in data.labels]
    if data.checklist is not None:
        row.checklist = [item.model_dump() for item in data.checklist]
    label_sprint_ids = resolve_sprint_ids_from_labels(db, row.labels or [])
    if data.sprint_ids is not None or label_sprint_ids:
        base_sids = (
            [int(sid) for sid in (data.sprint_ids or []) if sid and sid > 0]
            if data.sprint_ids is not None
            else [int(sid) for sid in (row.sprint_ids or []) if sid] + ([int(row.sprint_id)] if row.sprint_id else [])
        )
        cleaned_sids = list(dict.fromkeys([*base_sids, *label_sprint_ids]))
        if row.status in {"backlog_sprint", "todo"} and not cleaned_sids:
            fail("Atividades em Backlog Sprint ou A fazer precisam ter ao menos uma sprint vinculada.")
        if cleaned_sids:
            valid = list(
                db.scalars(
                    select(Sprint)
                    .execution_options(skip_board_scope=True)
                    .where(Sprint.id.in_(cleaned_sids), Sprint.archived.is_(False))
                )
            )
            if len(valid) != len(cleaned_sids):
                fail("Uma ou mais sprints selecionadas não foram encontradas.")
            primary_sid = cleaned_sids[-1]
            row.sprint_ids = cleaned_sids
            row.sprint_id = primary_sid
            existing_links = list(db.scalars(select(SprintTask).where(SprintTask.task_id == row.id)))
            existing_by_sprint = {link.sprint_id: link for link in existing_links}
            for link in existing_links:
                if link.sprint_id not in cleaned_sids:
                    db.delete(link)
                elif link.sprint_id != primary_sid and link.active_key is not None:
                    link.active_key = None
            db.flush()
            if primary_sid in existing_by_sprint:
                existing_by_sprint[primary_sid].active_key = "active"
            for sid in cleaned_sids:
                if sid not in existing_by_sprint:
                    db.add(SprintTask(task_id=row.id, sprint_id=sid, active_key="active" if sid == primary_sid else None))
        else:
            row.sprint_ids = []
            row.sprint_id = None
            for link in db.scalars(select(SprintTask).where(SprintTask.task_id == row.id)):
                db.delete(link)
    row.due = data.due.isoformat() if data.due else None
    if "planned_start" in data.model_fields_set:
        row.planned_start = data.planned_start.isoformat() if data.planned_start else None
    after = {key: getattr(row, key) for key in before}
    audit(
        db,
        user,
        "task",
        row.id,
        "edited",
        changes=changes(before, after),
        task_version=row.version + 1,
    )
    row.version += 1
    if before != after:
        run_automations(db, user, row, "task_updated")
        run_automations(
            db,
            user,
            row,
            "field_changed",
            event_context={
                "changed_fields": [key for key in before if before[key] != after[key]]
            },
        )
        if before["due"] != after["due"]:
            run_automations(
                db,
                user,
                row,
                "due_changed",
                event_context={"old_due": before["due"], "new_due": after["due"]},
            )
        if before["priority"] != after["priority"]:
            run_automations(
                db,
                user,
                row,
                "priority_changed",
                event_context={
                    "old_priority": before["priority"],
                    "new_priority": after["priority"],
                },
            )
        if (
            before["assignee_user_id"] != after["assignee_user_id"]
            or before["supplier_id"] != after["supplier_id"]
        ):
            run_automations(db, user, row, "assignee_changed")
    db.commit()
    return task_payload(db, user, row)


@app.post(PREFIX + "/tasks/{identity}/move")
def move(identity: int, data: Move, user=Depends(current_user), db=Depends(get_db)):
    row = get_task(db, user, identity, True)
    old_status = row.status
    move_task(db, user, row, data)
    if row.status != old_status:
        run_automations(db, user, row, "status_changed")
    db.commit()
    return task_payload(db, user, row)


@app.get(PREFIX + "/tasks/{identity}/hours")
def task_hours_history(
    identity: int,
    offset: int = Query(default=0, ge=0, le=100000),
    limit: int = Query(default=50, ge=1, le=200),
    user=Depends(current_user),
    db=Depends(get_db),
):
    get_task(db, user, identity)
    filters = [Hours.task_id == identity]
    if user.role == "supplier":
        filters.append(Hours.author_id == user.id)
    total = db.scalar(select(func.count(Hours.id)).where(*filters)) or 0
    query = select(Hours, User.username).join(User, User.id == Hours.author_id).where(*filters)
    entries = [
        {
            "version": row.version,
            "estimated_minutes": row.estimated_minutes,
            "used_minutes": row.used_minutes,
            "comment": row.comment or "",
            "author": username,
            "created_at": row.created_at,
        }
        for row, username in db.execute(
            query.order_by(Hours.version.desc()).offset(offset).limit(limit)
        ).all()
    ]
    return {"items": entries, "total": total, "offset": offset, "limit": limit}


@app.put(PREFIX + "/tasks/{identity}/hours")
def put_hours(identity: int, data: HoursInput, user=Depends(current_user), db=Depends(get_db)):
    row = get_task(db, user, identity, True)
    version(row, data.version)
    supplier = supplier_for(db, user)
    if user.role != "supplier" or not supplier or supplier.id != row.supplier_id:
        fail("Somente profissional atribuído informa horas.", 403)
    if row.status == "done" or row.approval == "approved":
        fail("Horas aprovadas exigem reabertura formal.", 409)
    if row.status not in {"todo", "production", "review"}:
        fail("Horas previstas podem ser preenchidas em A fazer; horas utilizadas, durante Fazendo ou Homologação.")
    if (
        row.status in {"todo", "production"}
        and estimate_required(db, row, "production")
        and data.estimated_minutes <= 0
        or row.status == "review"
        and data.used_minutes <= 0
    ):
        fail("Horas positivas são obrigatórias nesta etapa.")
    if row.status in {"backlog", "todo"} and data.used_minutes:
        fail("Horas utilizadas são informadas durante Fazendo ou Homologação.")
    before = {"estimated_minutes": row.estimated_minutes, "used_minutes": row.used_minutes}
    previous_hours_version = row.hours_version
    previous_approval = row.approval
    row.estimated_minutes, row.used_minutes = data.estimated_minutes, data.used_minutes
    row.hours_version += 1
    row.approval = "resubmitted" if row.approval == "rejected" else "pending"
    db.add(
        Hours(
            task_id=row.id,
            version=row.hours_version,
            estimated_minutes=row.estimated_minutes,
            used_minutes=row.used_minutes,
            comment=data.comment.strip() or None,
            author_id=user.id,
        )
    )
    audit(
        db,
        user,
        "task",
        row.id,
        "hours_submitted",
        hours_version=row.hours_version,
        previous_hours_version=previous_hours_version,
        operation="filled" if not previous_hours_version else "edited",
        estimated_minutes=row.estimated_minutes,
        used_minutes=row.used_minutes,
        previous_approval=previous_approval,
        approval=row.approval,
        changes=changes(
            before, {"estimated_minutes": row.estimated_minutes, "used_minutes": row.used_minutes}
        ),
    )
    run_automations(db, user, row, "hours_submitted")
    db.commit()
    return task_payload(db, user, row)


@app.post(PREFIX + "/tasks/{identity}/approval")
def approve(identity: int, data: Decision, user=Depends(current_user), db=Depends(get_db)):
    require(user, "approve_hours")
    if user.role != "admin":
        fail("Somente o administrador pode aprovar ou rejeitar horas.", 403)
    row = get_task(db, user, identity, True)
    existing = db.scalar(
        select(Approval).where(
            Approval.task_id == identity, Approval.hours_version == data.hours_version
        )
    )
    if existing:
        if (
            existing.approved == data.approved
            and existing.reason == data.reason
            and row.hours_version == data.hours_version
        ):
            return task_payload(db, user, row)
        fail("Esta versão já recebeu uma decisão.", 409)
    version(row, data.version)
    submitted = db.scalar(
        select(Hours).where(Hours.task_id == identity, Hours.version == row.hours_version)
    )
    if (
        not submitted
        or row.status != "review"
        or row.used_minutes <= 0
        or row.hours_version != data.hours_version
    ):
        fail("Aprovação exige apontamento atual em revisão.", 409)
    if not data.approved and not data.reason:
        fail("Informe a justificativa da rejeição.")
    snapshot = assignment(db, row)
    if not snapshot:
        fail("Atividade sem alocação.")
    db.add(
        Approval(
            task_id=row.id,
            hours_version=row.hours_version,
            assignment_id=snapshot.id,
            sprint_id=row.sprint_id,
            approved=data.approved,
            used_minutes=row.used_minutes,
            author_id=user.id,
            reason=data.reason,
        )
    )
    row.approval = "approved" if data.approved else "rejected"
    audit(
        db,
        user,
        "task",
        row.id,
        "hours_decided",
        approved=data.approved,
        reason=data.reason,
        hours_version=row.hours_version,
    )
    run_automations(db, user, row, "hours_decided")
    db.commit()
    return task_payload(db, user, row)


@app.put(PREFIX + "/tasks/{identity}/schema")
def update_schema(identity: int, data: CardSchema, user=Depends(current_user), db=Depends(get_db)):
    if not (allowed(user, "configure_cards") or allowed(user, "create_tasks")):
        fail("Sem permissão para configurar cards.", 403)
    row = get_task(db, user, identity, True)
    version(row, data.version)
    if row.status == "done":
        fail("Reabra o card para editar.", 409)
    fields = [field.model_dump() for field in data.fields]
    previous = current_schema(db, row)
    values = dict(previous.values) if previous else {}
    previous_fields = {field["id"]: field for field in previous.fields} if previous else {}
    new_fields = {field["id"]: field for field in fields}
    for key, value in data.values.items():
        if previous and previous.values.get(key) == value:
            continue
        definition = previous_fields.get(key) or new_fields.get(key)
        if (
            not definition
            or user.role not in definition["editable_by"]
            or user.role not in definition["visible_to"]
        ):
            fail("Campo não disponível para edição.", 403)
    values.update(data.values)
    validate_fields(fields, values)
    validate_references(db, user, row, fields, values)
    if previous:
        for field in previous.fields:
            replacement = next((item for item in fields if item["id"] == field["id"]), None)
            if previous.values.get(field["id"]) not in (None, "") and (
                not replacement or replacement["type"] != field["type"]
            ):
                fail("Não remova nem altere o tipo de campo preenchido.")
    db.add(
        SchemaVersion(
            task_id=identity,
            version=(previous.version + 1 if previous else 1),
            fields=fields,
            values=values,
            author_id=user.id,
        )
    )
    row.version += 1
    audit(
        db,
        user,
        "task",
        identity,
        "schema_versioned",
        schema_version=(previous.version + 1 if previous else 1),
        changes=field_changes(previous, fields, values),
    )
    changed_fields = [
        identity
        for identity, value in data.values.items()
        if (previous.values if previous else {}).get(identity) != value
    ]
    if changed_fields:
        run_automations(
            db,
            user,
            row,
            "field_changed",
            event_context={"changed_fields": changed_fields},
        )
    db.commit()
    return task_payload(db, user, row)


@app.put(PREFIX + "/tasks/{identity}/values")
def update_values(identity: int, data: FieldValues, user=Depends(current_user), db=Depends(get_db)):
    row = get_task(db, user, identity, True)
    version(row, data.version)
    previous = current_schema(db, row)
    if not previous or row.status == "done":
        fail("Card sem campos editáveis.")
    fields = {field["id"]: field for field in previous.fields}
    for key in data.values:
        if (
            key not in fields
            or user.role not in fields[key]["editable_by"]
            or user.role not in fields[key]["visible_to"]
        ):
            fail("Campo não disponível para edição.", 403)
    values = {**previous.values, **data.values}
    validate_fields(previous.fields, values)
    validate_references(db, user, row, previous.fields, values)
    db.add(
        SchemaVersion(
            task_id=identity,
            version=previous.version + 1,
            fields=previous.fields,
            values=values,
            author_id=user.id,
        )
    )
    row.version += 1
    audit(
        db,
        user,
        "task",
        identity,
        "values_versioned",
        schema_version=previous.version + 1,
        changes=field_changes(previous, previous.fields, values),
    )
    changed_fields = [
        identity
        for identity, value in data.values.items()
        if previous.values.get(identity) != value
    ]
    if changed_fields:
        run_automations(
            db,
            user,
            row,
            "field_changed",
            event_context={"changed_fields": changed_fields},
        )
    db.commit()
    return task_payload(db, user, row)


@app.get(PREFIX + "/sprints")
def sprints(user=Depends(current_user), db=Depends(get_db)):
    query = select(Sprint).execution_options(skip_board_scope=True).where(Sprint.archived.is_(False))
    return [
        {
            "id": row.id,
            "name": row.name,
            "color": row.color,
            "objective": row.objective,
            "starts": row.starts,
            "ends": row.ends,
            "state": row.state,
            "owner_id": row.owner_id,
            "version": row.version,
        }
        for row in db.scalars(query.order_by(Sprint.starts.desc(), Sprint.id.desc()))
    ]


@app.post(PREFIX + "/sprints", status_code=201)
def create_sprint(data: SprintInput, user=Depends(current_user), db=Depends(get_db)):
    internal_manager(user)
    if data.ends < data.starts:
        fail("Término deve ser posterior ou igual ao início.")
    row = Sprint(
        name=data.name,
        color=data.color,
        objective=data.objective,
        starts=data.starts.isoformat(),
        ends=data.ends.isoformat(),
        owner_id=user.id,
    )
    db.add(row)
    db.flush()
    link_labeled_tasks_to_sprint(db, row)
    audit(db, user, "sprint", row.id, "created")
    db.commit()
    return {"id": row.id}


@app.post(PREFIX + "/sprints/{identity}/tasks")
def include_task(identity: int, data: AssignSprint, user=Depends(current_user), db=Depends(get_db)):
    require(user, "manage_sprints")
    sprint = db.get(Sprint, identity, with_for_update=True)
    if not sprint or sprint.archived:
        fail("Sprint não encontrada.", 404)
    version(sprint, data.version)
    if sprint.state == "closed":
        fail("Sprint encerrada.", 409)
    task = get_task(db, user, data.task_id, True)
    version(task, data.task_version)
    if task.sprint_id or task.status != "backlog":
        fail("Atividade deve estar no backlog e sem sprint atual.", 409)
    link_task_to_sprint(db, user, task, sprint)
    db.commit()
    return task_payload(db, user, task)


@app.post(PREFIX + "/sprints/{identity}/action")
def sprint_action(
    identity: int, data: SprintAction, user=Depends(current_user), db=Depends(get_db)
):
    require(user, "manage_sprints")
    sprint = db.get(Sprint, identity, with_for_update=True)
    if not sprint or sprint.archived:
        fail("Sprint não encontrada.", 404)
    version(sprint, data.version)
    event_time = datetime.now(timezone.utc).isoformat()
    action_details = {}
    if data.action == "start" and sprint.state == "planned":
        sprint.state = "active"
        committed_task_ids = list(
            db.scalars(
                select(SprintTask.task_id).where(
                    SprintTask.sprint_id == identity, SprintTask.active_key == "active"
                )
            )
        )
        action_details["committed_task_ids"] = committed_task_ids
        committed_tasks = [db.get(Task, task_id) for task_id in committed_task_ids]
        action_details["committed_estimates"] = {
            str(task.id): task.estimated_minutes for task in committed_tasks if task
        }
        for task_id in committed_task_ids:
            task = db.get(Task, task_id)
            if task:
                run_automations(db, user, task, "sprint_started")
    elif data.action == "close" and sprint.state == "active":
        sprint.state = "closed"
        for link in db.scalars(
            select(SprintTask).where(
                SprintTask.sprint_id == identity, SprintTask.active_key == "active"
            )
        ):
            task = db.get(Task, link.task_id)
            if task:
                run_automations(db, user, task, "sprint_completed")
            previous_snapshot = link.snapshot
            completed = db.scalar(
                select(Audit)
                .where(
                    Audit.entity == "task",
                    Audit.entity_id == task.id,
                    Audit.action == "status_changed",
                )
                .order_by(Audit.id.desc())
            )
            completed_at = (
                completed.created_at
                if completed and completed.details.get("destination") == "done"
                else None
            )
            schema = current_schema(db, task)
            link.snapshot = {
                "previous_closure": previous_snapshot,
                "closed_at": event_time,
                "priority": task.priority,
                "title": task.title,
                "description": task.description,
                "labels": task.labels or [],
                "due": task.due,
                "completed_at": completed_at,
                "schema_version_id": schema.id if schema else None,
                "rate_cents": assignment(db, task).rate_cents if assignment(db, task) else None,
                "status": task.status,
                "estimated_minutes": task.estimated_minutes,
                "used_minutes": task.used_minutes,
                "cost_cents": cost_cents(db, task, identity),
                "approval": task.approval,
                "hours_version": task.hours_version,
                "supplier_id": task.supplier_id,
            }
            link.final_status, link.active_key = task.status, None
            if task.status != "done":
                previous_status = task.status
                task.sprint_id, task.status = None, "backlog"
                audit(
                    db,
                    user,
                    "task",
                    task.id,
                    "returned_to_backlog",
                    sprint_id=identity,
                    previous_status=previous_status,
                    timestamp=event_time,
                )
                run_automations(
                    db, user, task, "sprint_scope_changed",
                    event_context={"action": "removed", "sprint_id": identity},
                )
    elif data.action == "reopen" and sprint.state == "closed":
        require(user, "reopen_sprints")
        if not data.reason:
            fail("Justifique a reabertura.")
        sprint.state = "active"
        for link in db.scalars(select(SprintTask).where(SprintTask.sprint_id == identity)):
            task = db.get(Task, link.task_id)
            if task.sprint_id == identity:
                link.active_key = "active"
    else:
        fail("Ação inválida para o estado da sprint.")
    audit(
        db,
        user,
        "sprint",
        identity,
        data.action,
        reason=data.reason,
        timestamp=event_time,
        **action_details,
    )
    db.commit()
    return {"ok": True}


@app.get(PREFIX + "/audit")
def audit_history(entity: str, identity: int, user=Depends(current_user), db=Depends(get_db)):
    if user.role == "supplier":
        fail("Auditoria restrita a usuários internos.", 403)
    allowed_entities = {
        "task", "security", "supplier", "sprint", "board",
        "user", "rate", "automation", "release", "component",
    }
    if entity not in allowed_entities:
        fail("Entidade de auditoria inválida.")
    if entity != "task" and user.role != "admin":
        fail("Auditoria desta entidade restrita a administradores.", 403)
    if entity == "task":
        if not db.get(Task, identity):
            fail("Atividade não encontrada.", 404)
    entries = db.scalars(
        select(Audit).where(Audit.entity == entity, Audit.entity_id == identity).order_by(Audit.id)
    )
    financial = user.role in {"admin", "manager"} and allowed(user, "view_financial")
    users = {actor.id: actor.username for actor in db.scalars(select(User))}
    schema = current_schema(db, db.get(Task, identity)) if entity == "task" else None
    fields = {field["id"]: field for field in schema.fields} if schema else {}
    return [
        {
            "id": row.id,
            "actor_id": row.actor_id,
            "actor_name": row.details.get("actor_name")
            or users.get(row.actor_id, f"Usuário #{row.actor_id}"),
            "action": row.action,
            "created_at": row.created_at,
            "details": visible_details(row.details, user, financial, fields),
        }
        for row in entries
    ]


def dashboard_widget_payload(row):
    return {
        "id": row.id,
        "name": row.name,
        "group_by": row.group_by,
        "group_by_secondary": row.group_by_secondary,
        "jql": row.jql or "",
        "measure": row.measure,
        "chart": row.chart,
        "result_columns": row.result_columns or [],
        "max_results": row.max_results,
        "shared": row.shared,
        "shared_roles": row.shared_roles or [],
        "shared_group_ids": row.shared_group_ids or [],
        "position": row.position,
        "owner_id": row.user_id,
        "dashboard_id": row.dashboard_id,
    }


def visible_widget_query(user, dashboard_id=None):
    query = select(DashboardWidget).where(DashboardWidget.user_id == user.id)
    if user.role != "supplier":
        query = select(DashboardWidget).where(
            (DashboardWidget.user_id == user.id) | DashboardWidget.shared.is_(True)
        )
    if dashboard_id is not None:
        query = query.where(DashboardWidget.dashboard_id == dashboard_id)
    return query


def widget_visible_to(row, user, db):
    return row.user_id == user.id or shared_with_user(row, user, db)


def default_dashboard(db, user):
    row = db.scalar(
        select(Dashboard).where(
            Dashboard.user_id == user.id, Dashboard.is_default.is_(True)
        )
    )
    if row is None:
        row = Dashboard(user_id=user.id, name="Visão geral", is_default=True)
        db.add(row)
        db.flush()
    return row


def accessible_dashboard(db, user, identity):
    row = db.get(Dashboard, identity)
    if row is None:
        return None
    if row.user_id == user.id:
        return row
    if user.role == "supplier":
        return None
    widgets = db.scalars(
        select(DashboardWidget).where(
            DashboardWidget.dashboard_id == row.id,
            DashboardWidget.shared.is_(True),
        )
    )
    return row if any(
        widget_visible_to(widget, user, db)
        and (widget.measure != "cost_cents" or allowed(user, "view_financial"))
        for widget in widgets
    ) else None


def dashboard_payload(row, *, owner_name=None, read_only=False):
    return {
        "id": row.id,
        "name": row.name,
        "owner_id": row.user_id,
        "owner_name": owner_name,
        "is_default": row.is_default,
        "read_only": read_only,
    }


@app.get(PREFIX + "/dashboard/dashboards")
def list_dashboards(user=Depends(current_user), db=Depends(get_db)):
    if user.role == "supplier":
        return []
    own = list(
        db.scalars(
            select(Dashboard)
            .where(Dashboard.user_id == user.id)
            .order_by(Dashboard.is_default.desc(), Dashboard.name, Dashboard.id)
        )
    )
    if not any(row.is_default for row in own):
        own.insert(0, default_dashboard(db, user))
        db.commit()
    payloads = [dashboard_payload(row) for row in own]
    shared = db.scalars(
        select(Dashboard)
        .join(DashboardWidget, DashboardWidget.dashboard_id == Dashboard.id)
        .where(Dashboard.user_id != user.id, DashboardWidget.shared.is_(True))
        .distinct()
        .order_by(Dashboard.name, Dashboard.id)
    )
    for row in shared:
        if accessible_dashboard(db, user, row.id):
            owner = db.get(User, row.user_id)
            payloads.append(
                dashboard_payload(row, owner_name=owner.username if owner else None, read_only=True)
            )
    return payloads


@app.post(PREFIX + "/dashboard/dashboards", status_code=201)
def create_dashboard(data: DashboardInput, user=Depends(current_user), db=Depends(get_db)):
    if user.role == "supplier":
        fail("Profissionais não podem criar dashboards.", 403, "FORBIDDEN")
    default_dashboard(db, user)
    row = Dashboard(user_id=user.id, name=data.name, is_default=False)
    db.add(row)
    try:
        db.flush()
        audit(db, user, "dashboard", row.id, "created", name=row.name)
        db.commit()
    except IntegrityError:
        db.rollback()
        fail("Já existe um dashboard com esse nome.", 409, "DASHBOARD_NAME_CONFLICT")
    return dashboard_payload(row)


@app.put(PREFIX + "/dashboard/dashboards/{identity}")
def rename_dashboard(identity: int, data: DashboardInput, user=Depends(current_user), db=Depends(get_db)):
    row = db.scalar(
        select(Dashboard).where(Dashboard.id == identity, Dashboard.user_id == user.id)
    )
    if row is None:
        fail("Dashboard não encontrado.", 404)
    previous = row.name
    row.name = data.name
    try:
        audit(db, user, "dashboard", row.id, "renamed", previous=previous, name=row.name)
        db.commit()
    except IntegrityError:
        db.rollback()
        fail("Já existe um dashboard com esse nome.", 409, "DASHBOARD_NAME_CONFLICT")
    return dashboard_payload(row)


@app.delete(PREFIX + "/dashboard/dashboards/{identity}")
def delete_dashboard(identity: int, user=Depends(current_user), db=Depends(get_db)):
    row = db.scalar(
        select(Dashboard).where(Dashboard.id == identity, Dashboard.user_id == user.id)
    )
    if row is None:
        fail("Dashboard não encontrado.", 404)
    if row.is_default:
        fail("O dashboard padrão não pode ser removido.", 409, "DEFAULT_DASHBOARD")
    if db.scalar(
        select(DashboardWidget.id).where(DashboardWidget.dashboard_id == row.id).limit(1)
    ) is not None:
        fail("Remova os widgets antes de excluir este dashboard.", 409, "DASHBOARD_NOT_EMPTY")
    audit(db, user, "dashboard", row.id, "deleted", name=row.name)
    db.delete(row)
    db.commit()
    return {"ok": True}


@app.get(PREFIX + "/dashboard/widgets")
def list_dashboard_widgets(
    dashboard_id: int | None = None, user=Depends(current_user), db=Depends(get_db)
):
    if user.role == "supplier":
        return []
    had_default = db.scalar(
        select(Dashboard.id).where(
            Dashboard.user_id == user.id, Dashboard.is_default.is_(True)
        )
    )
    selected = default_dashboard(db, user) if dashboard_id is None else accessible_dashboard(db, user, dashboard_id)
    if selected is None:
        fail("Dashboard não encontrado.", 404)
    if dashboard_id is None and had_default is None:
        db.commit()
    rows = [
        row
        for row in db.scalars(
            visible_widget_query(user, selected.id).order_by(DashboardWidget.position, DashboardWidget.id)
        )
        if widget_visible_to(row, user, db)
        and (row.measure != "cost_cents" or allowed(user, "view_financial"))
    ]
    positions = {
        row.widget_id: row.position
        for row in db.scalars(
            select(DashboardWidgetPosition).where(DashboardWidgetPosition.user_id == user.id)
        )
    }
    payloads = []
    for row in rows:
        payload = dashboard_widget_payload(row)
        payload["position"] = positions.get(row.id, row.position)
        payloads.append(payload)
    return sorted(payloads, key=lambda item: (item["position"], item["id"]))


@app.post(PREFIX + "/dashboard/widgets", status_code=201)
def create_dashboard_widget(
    data: DashboardWidgetInput, user=Depends(current_user), db=Depends(get_db)
):
    if user.role == "supplier":
        fail("Relatórios personalizados estão disponíveis apenas a usuários internos.", 403, "FORBIDDEN")
    if data.shared:
        require(user, "manage_planning")
    from .dashboard_widgets import filtered_widget_query

    filtered_widget_query(select(Task), data.jql, user.role, user.id)
    validate_shared_groups(db, data.shared_group_ids)
    if data.measure == "cost_cents":
        require(user, "view_financial")
    payload = data.model_dump()
    requested_dashboard = payload.pop("dashboard_id")
    selected = (
        default_dashboard(db, user)
        if requested_dashboard is None
        else accessible_dashboard(db, user, requested_dashboard)
    )
    if selected is None or selected.user_id != user.id:
        fail("Só é possível adicionar widgets a um dashboard próprio.", 403, "FORBIDDEN")
    row = DashboardWidget(user_id=user.id, dashboard_id=selected.id, **payload)
    db.add(row)
    db.flush()
    audit(db, user, "dashboard_widget", row.id, "created", name=row.name, shared=row.shared)
    db.commit()
    return dashboard_widget_payload(row)


@app.put(PREFIX + "/dashboard/widgets/order")
def reorder_dashboard_widgets(
    data: DashboardWidgetOrderInput, user=Depends(current_user), db=Depends(get_db)
):
    if user.role == "supplier":
        fail("Relatórios personalizados estão disponíveis apenas a usuários internos.", 403, "FORBIDDEN")
    selected = (
        default_dashboard(db, user)
        if data.dashboard_id is None
        else accessible_dashboard(db, user, data.dashboard_id)
    )
    if selected is None:
        fail("Dashboard não encontrado.", 404)
    visible = [
        row
        for row in db.scalars(visible_widget_query(user, selected.id))
        if widget_visible_to(row, user, db)
        and (row.measure != "cost_cents" or allowed(user, "view_financial"))
    ]
    visible_ids = {row.id for row in visible}
    if set(data.ids) != visible_ids:
        fail("Os widgets visíveis mudaram. Atualize o painel antes de reorganizar.", 409)

    saved = {
        row.widget_id: row
        for row in db.scalars(
            select(DashboardWidgetPosition).where(DashboardWidgetPosition.user_id == user.id)
        )
    }
    for position, widget_id in enumerate(data.ids):
        row = saved.get(widget_id)
        if row is None:
            db.add(
                DashboardWidgetPosition(
                    user_id=user.id, widget_id=widget_id, position=position
                )
            )
        else:
            row.position = position
    audit(db, user, "dashboard_widget_layout", user.id, "reordered", count=len(data.ids))
    db.commit()
    return list_dashboard_widgets(selected.id, user, db)


@app.put(PREFIX + "/dashboard/widgets/{identity}")
def update_dashboard_widget(
    identity: int, data: DashboardWidgetInput, user=Depends(current_user), db=Depends(get_db)
):
    if user.role == "supplier":
        fail("Relatórios personalizados estão disponíveis apenas a usuários internos.", 403, "FORBIDDEN")
    row = db.scalar(
        select(DashboardWidget).where(
            DashboardWidget.id == identity, DashboardWidget.user_id == user.id
        )
    )
    if not row:
        fail("Widget não encontrado.", 404)
    requested_dashboard = data.dashboard_id
    if requested_dashboard is not None:
        selected = accessible_dashboard(db, user, requested_dashboard)
        if selected is None or selected.user_id != user.id:
            fail("Só é possível mover widgets para um dashboard próprio.", 403, "FORBIDDEN")
    if data.shared:
        require(user, "manage_planning")
    from .dashboard_widgets import filtered_widget_query

    filtered_widget_query(select(Task), data.jql, user.role, user.id)
    validate_shared_groups(db, data.shared_group_ids)
    if data.measure == "cost_cents":
        require(user, "view_financial")
    for key, value in data.model_dump(exclude={"dashboard_id"}).items():
        setattr(row, key, value)
    if requested_dashboard is not None:
        row.dashboard_id = requested_dashboard
    audit(db, user, "dashboard_widget", row.id, "updated", name=row.name, shared=row.shared)
    db.commit()
    return dashboard_widget_payload(row)


@app.delete(PREFIX + "/dashboard/widgets/{identity}")
def delete_dashboard_widget(identity: int, user=Depends(current_user), db=Depends(get_db)):
    if user.role == "supplier":
        fail("Relatórios personalizados estão disponíveis apenas a usuários internos.", 403, "FORBIDDEN")
    row = db.scalar(
        select(DashboardWidget).where(
            DashboardWidget.id == identity, DashboardWidget.user_id == user.id
        )
    )
    if not row:
        fail("Widget não encontrado.", 404)
    audit(db, user, "dashboard_widget", row.id, "deleted", name=row.name)
    db.delete(row)
    db.commit()
    return {"ok": True}


@app.get(PREFIX + "/dashboard/widgets/{identity}/data")
def dashboard_widget_data(
    identity: int,
    jql: str = Query(default="", max_length=1000),
    q: str = "",
    status: str | None = None,
    sprint_id: int | None = None,
    supplier_id: int | None = None,
    starts: date | None = None,
    ends: date | None = None,
    order_id: int | None = None,
    project_id: int | None = None,
    user=Depends(current_user),
    db=Depends(get_db),
):
    if user.role == "supplier":
        fail("Relatórios personalizados estão disponíveis apenas a usuários internos.", 403, "FORBIDDEN")
    row = db.scalar(visible_widget_query(user).where(DashboardWidget.id == identity))
    if not row or not widget_visible_to(row, user, db):
        fail("Widget não encontrado.", 404)
    if row.measure == "cost_cents":
        require(user, "view_financial")
    from .services import cost_cents
    from .dashboard_widgets import (
        created_resolved_series,
        current_status_age_days,
        current_status_entry_times,
        widget_group_keys,
        widget_group_sort_key,
        widget_measure_value,
    )

    grouped = {}
    group_counts = {}
    task_query = filtered_tasks(db, user, q, status, sprint_id, supplier_id, starts, ends, order_id=order_id, project_id=project_id)
    from .dashboard_widgets import filtered_widget_query

    task_query = filtered_widget_query(task_query, row.jql or "", user.role, user.id)
    task_query = filtered_widget_query(task_query, jql, user.role, user.id)
    if row.chart == "filter_results":
        total_results = db.scalar(
            select(func.count()).select_from(task_query.order_by(None).subquery())
        ) or 0
        tasks = list(
            db.scalars(task_query.order_by(Task.priority, Task.id).limit(row.max_results))
        )
        from .dashboard_widgets import WORK_TYPE_LABELS

        column_labels = {
            "key": "Chave",
            "summary": "Resumo",
            "status": "Etapa",
            "priority": "Prioridade",
            "assignee": "Responsável",
            "supplier": "Profissional",
            "sprint": "Sprint",
            "due": "Prazo",
            "created_at": "Criado em",
            "work_type": "Tipo",
        }
        rows = []
        for task in tasks:
            status_column = get_column(db, task.status)
            assignee = db.get(User, task.assignee_user_id) if task.assignee_user_id else None
            supplier = db.get(Supplier, task.supplier_id) if task.supplier_id else None
            sprint = db.get(Sprint, task.sprint_id) if task.sprint_id else None
            values = {
                "key": f"Atividade {task.activity_number}",
                "summary": task.title,
                "status": status_column.title if status_column else task.status,
                "priority": task.priority,
                "assignee": assignee.username if assignee else "Não atribuído",
                "supplier": supplier.name if supplier else "Não atribuído",
                "sprint": sprint.name if sprint else "Sem sprint",
                "due": task.due or "Sem prazo",
                "created_at": task.created_at,
                "work_type": WORK_TYPE_LABELS.get(task.work_type, task.work_type),
            }
            rows.append(
                {key: values[key] for key in row.result_columns if key in column_labels}
            )
        return {
            "id": row.id,
            "name": row.name,
            "group_by": row.group_by,
            "measure": row.measure,
            "chart": row.chart,
            "result_columns": [key for key in row.result_columns if key in column_labels],
            "max_results": row.max_results,
            "total": total_results,
            "data": rows,
        }
    tasks = list(db.scalars(task_query))
    status_entered_at_by_task = (
        current_status_entry_times(db, tasks)
        if row.measure == "avg_current_status_days"
        else {}
    )
    resolved_at_by_task = {}
    if tasks and (
        row.group_by == "resolved_month"
        or row.measure in {"avg_resolution_days", "created_vs_resolved"}
    ):
        task_ids = [task.id for task in tasks]
        events = db.scalars(
            select(Audit)
            .where(
                Audit.entity == "task",
                Audit.entity_id.in_(task_ids),
                Audit.action == "status_changed",
            )
            .order_by(Audit.created_at.desc(), Audit.id.desc())
        )
        for event in events:
            if event.entity_id not in resolved_at_by_task and (event.details or {}).get("destination") == "done":
                resolved_at_by_task[event.entity_id] = event.created_at
    if row.measure == "created_vs_resolved":
        return {
            "id": row.id,
            "name": row.name,
            "group_by": row.group_by,
            "measure": row.measure,
            "chart": row.chart,
            "data": created_resolved_series(tasks, resolved_at_by_task),
        }
    for task in tasks:
        resolved_at = resolved_at_by_task.get(task.id)
        if row.measure == "cost_cents":
            amount = cost_cents(db, task)
        elif row.measure == "avg_current_status_days":
            amount = current_status_age_days(status_entered_at_by_task.get(task.id))
        else:
            amount = widget_measure_value(task, row.measure, resolved_at=resolved_at)
        if amount is None:
            continue
        primary_keys = widget_group_keys(
            db,
            task,
            row.group_by,
            show_parent_details=user.role != "supplier",
            resolved_at=resolved_at,
        )
        secondary_keys = widget_group_keys(
            db,
            task,
            row.group_by_secondary,
            show_parent_details=user.role != "supplier",
            resolved_at=resolved_at,
        ) if row.group_by_secondary else [None]
        for primary in primary_keys:
            for secondary in secondary_keys:
                key = (primary, secondary) if row.group_by_secondary else primary
                grouped[key] = grouped.get(key, 0) + amount
                if row.measure in {"avg_open_age_days", "avg_resolution_days", "avg_current_status_days"}:
                    group_counts[key] = group_counts.get(key, 0) + 1
    if row.measure in {"avg_open_age_days", "avg_resolution_days", "avg_current_status_days"}:
        grouped = {
            key: round(total / group_counts[key], 1)
            for key, total in grouped.items()
            if group_counts.get(key)
        }
    return {
        "id": row.id,
        "name": row.name,
        "group_by": row.group_by,
        "group_by_secondary": row.group_by_secondary,
        "measure": row.measure,
        "chart": row.chart,
        "data": [
            ({"row": key[0], "column": key[1], "value": value} if row.group_by_secondary else {"name": key, "value": value})
            for key, value in sorted(
                grouped.items(),
                key=(lambda item: (
                    widget_group_sort_key((item[0][0], item[1]), row.group_by),
                    widget_group_sort_key((item[0][1], item[1]), row.group_by_secondary),
                )) if row.group_by_secondary else (
                    lambda item: widget_group_sort_key(item, row.group_by)
                ),
            )
        ],
    }


@app.get(PREFIX + "/dashboard")
def dashboard(
    field_filters: str = Query(default="[]", max_length=12000),
    jql: str = Query(default="", max_length=1000),
    status: str | None = None,
    sprint_id: int | None = None,
    supplier_id: int | None = None,
    starts: date | None = None,
    ends: date | None = None,
    order_id: int | None = None,
    project_id: int | None = None,
    board_id: int | None = None,
    all_boards: bool = False,
    user=Depends(current_user),
    db=Depends(get_db),
):
    from .reporting import records, indicators
    from .report_filters import filter_context

    if user.role == "admin":
        accessible_boards = list(db.scalars(select(Board).where(Board.active.is_(True)).order_by(Board.id)))
    else:
        accessible_boards = list(
            db.scalars(
                select(Board)
                .where(
                    Board.active.is_(True),
                    Board.id.in_(select(BoardMember.board_id).where(BoardMember.user_id == user.id)),
                )
                .order_by(Board.id)
            )
        )
    accessible_by_id = {b.id: b for b in accessible_boards}

    previous_board_id = db.info.get("board_id")
    selected_board = None
    target_board_ids: list[int] | None = None
    if all_boards:
        target_board_ids = [b.id for b in accessible_boards]
    elif board_id is not None:
        if board_id not in accessible_by_id:
            fail("Quadro não encontrado.", 404, "NOT_FOUND")
        selected_board = accessible_by_id[board_id]
        target_board_ids = [board_id]
        db.info["board_id"] = board_id
    else:
        selected_board = accessible_by_id.get(previous_board_id)

    try:
        context = filter_context(db, user, field_filters, sprint_id)
        rows = records(
            db,
            user,
            status,
            sprint_id,
            supplier_id,
            starts,
            ends,
            context,
            jql=jql,
            order_id=order_id,
            project_id=project_id,
            board_ids=target_board_ids,
        )
        result = indicators(db, rows)
        can_view_financial = user.role in {"admin", "manager"} and allowed(user, "view_financial")
        if can_view_financial:
            result["cost_cents"] = sum(row.get("cost_cents") or 0 for row in rows)

        all_suppliers = list(db.scalars(select(Supplier).order_by(Supplier.name, Supplier.id)))
        suppliers_by_id = {s.id: s for s in all_suppliers}
        by_supplier: dict[int, dict] = {}

        # Include professionals explicitly linked to the selected O.S. (even with 0 logged hours)
        if selected_board and selected_board.order_code and supplier_id is None:
            target_code = selected_board.order_code.strip().lower()
            for sup in all_suppliers:
                if not sup.active:
                    continue
                if user.role == "supplier" and sup.user_id != user.id:
                    continue
                codes = {c.strip().lower() for c in (sup.order_codes or []) if c and c.strip()}
                if target_code in codes:
                    entry = {
                        "supplier_id": sup.id,
                        "supplier_name": sup.name,
                        "tasks_count": 0,
                        "estimated_minutes": 0,
                        "used_minutes": 0,
                        "approved_minutes": 0,
                    }
                    if can_view_financial:
                        entry["cost_cents"] = 0
                    by_supplier[sup.id] = entry

        for row in rows:
            identity = row.get("supplier_id")
            if identity is None:
                continue
            sup = suppliers_by_id.get(identity)
            totals = by_supplier.get(identity)
            if totals is None:
                totals = {
                    "supplier_id": identity,
                    "supplier_name": sup.name if sup else f"Profissional #{identity}",
                    "tasks_count": 0,
                    "estimated_minutes": 0,
                    "used_minutes": 0,
                    "approved_minutes": 0,
                }
                if can_view_financial:
                    totals["cost_cents"] = 0
                by_supplier[identity] = totals
            totals["tasks_count"] += 1
            totals["estimated_minutes"] += int(row.get("estimated_minutes") or 0)
            totals["used_minutes"] += int(row.get("used_minutes") or 0)
            if row.get("approval") == "approved":
                totals["approved_minutes"] += int(row.get("used_minutes") or 0)
            if can_view_financial:
                totals["cost_cents"] += int(row.get("cost_cents") or 0)

        result["by_supplier"] = sorted(
            by_supplier.values(),
            key=lambda item: (item["supplier_name"].casefold(), item["supplier_id"]),
        )

        result["sprint_evolution"] = []
        visible_sprints = list(
            db.scalars(select(Sprint).where(Sprint.archived.is_(False)).order_by(Sprint.starts, Sprint.id))
        )
        for sprint in visible_sprints:
            sprint_rows = [
                row
                for row in rows
                if sprint.id in (row.get("sprint_ids") or ([row["sprint_id"]] if row.get("sprint_id") else []))
            ]
            if sprint_rows:
                summary = indicators(db, sprint_rows)
                result["sprint_evolution"].append(
                    {
                        "name": sprint.name,
                        "planned": summary["planned"],
                        "done": summary["done"],
                        "completion_percent": summary["completion_percent"],
                    }
                )
        return result
    finally:
        db.info["board_id"] = previous_board_id


def _resolve_report_board_scope(db, user, order_id: int | None):
    if user.role == "admin":
        accessible_boards = list(db.scalars(select(Board).where(Board.active.is_(True))))
    else:
        accessible_boards = list(
            db.scalars(
                select(Board).where(
                    Board.active.is_(True),
                    Board.id.in_(select(BoardMember.board_id).where(BoardMember.user_id == user.id)),
                )
            )
        )
    accessible_board_ids = [b.id for b in accessible_boards]
    order_code = None
    order_board_ids = None
    order_project_ids = None
    if order_id is not None:
        order_row = db.get(CatalogOrder, order_id)
        if not order_row:
            fail("O.S. não encontrada.", 404, "NOT_FOUND")
        order_code = order_row.code
        order_board_ids = [
            b.id
            for b in accessible_boards
            if b.order_code and b.order_code.strip().lower() == order_code.strip().lower()
        ]
        order_project_ids = list(
            db.scalars(select(CatalogProject.id).where(CatalogProject.order_id == order_id))
        )
    return accessible_board_ids, order_board_ids, order_code, order_project_ids


def _validate_cycle_statuses(db, cycle_start_status: str, cycle_end_status: str):
    status_keys = {row.key for row in db.scalars(select(KanbanColumn))}
    if (
        cycle_start_status not in status_keys
        or cycle_end_status not in status_keys
        or cycle_start_status == cycle_end_status
    ):
        fail("Selecione duas etapas diferentes existentes no quadro.")


@app.get(PREFIX + "/reports/agile/all")
def agile_all_sprints_report(
    jql: str = "",
    order_id: int | None = None,
    starts: date | None = None,
    ends: date | None = None,
    cycle_start_status: str = Query(default="production", max_length=60),
    cycle_end_status: str = Query(default="done", max_length=60),
    user=Depends(current_user),
    db=Depends(get_db),
):
    if user.role == "supplier":
        fail("Relatórios disponíveis apenas a usuários internos.", 403)
    _validate_cycle_statuses(db, cycle_start_status, cycle_end_status)
    accessible_board_ids, order_board_ids, order_code, order_project_ids = _resolve_report_board_scope(db, user, order_id)

    from .agile_reporting import all_sprints_agile_report

    return all_sprints_agile_report(
        db,
        jql,
        cycle_start_status=cycle_start_status,
        cycle_end_status=cycle_end_status,
        allow_configuration_history=user.role == "admin",
        actor_user_id=user.id,
        actor_role=user.role,
        board_ids=accessible_board_ids,
        order_board_ids=order_board_ids,
        order_project_ids=order_project_ids,
        order_code=order_code,
        starts=starts,
        ends=ends,
    )


@app.get(PREFIX + "/reports/agile/{sprint_id}")
def agile_sprint_report(
    sprint_id: int,
    jql: str = "",
    order_id: int | None = None,
    starts: date | None = None,
    ends: date | None = None,
    cycle_start_status: str = Query(default="production", max_length=60),
    cycle_end_status: str = Query(default="done", max_length=60),
    user=Depends(current_user),
    db=Depends(get_db),
):
    if user.role == "supplier":
        fail("Relatórios disponíveis apenas a usuários internos.", 403)
    _validate_cycle_statuses(db, cycle_start_status, cycle_end_status)
    accessible_board_ids, order_board_ids, order_code, order_project_ids = _resolve_report_board_scope(db, user, order_id)

    from .agile_reporting import sprint_agile_report

    return sprint_agile_report(
        db,
        sprint_id,
        jql,
        cycle_start_status=cycle_start_status,
        cycle_end_status=cycle_end_status,
        allow_configuration_history=user.role == "admin",
        actor_user_id=user.id,
        actor_role=user.role,
        board_ids=accessible_board_ids,
        order_board_ids=order_board_ids,
        order_project_ids=order_project_ids,
        order_code=order_code,
        starts=starts,
        ends=ends,
    )


@app.get(PREFIX + "/reports/planning/{kind}/{identity}")
def planning_progress_report(
    kind: str,
    identity: int,
    jql: str = "",
    user=Depends(current_user),
    db=Depends(get_db),
):
    if user.role == "supplier":
        fail("Relatórios disponíveis apenas a usuários internos.", 403)
    from .planning_reporting import planning_report

    return planning_report(
        db,
        kind,
        identity,
        jql,
        allow_configuration_history=user.role == "admin",
        actor_user_id=user.id,
    )


@app.get(PREFIX + "/exports/{format}")
def export(
    format: str,
    financial: bool = False,
    analysis: bool = False,
    idle_days: int = Query(default=7, ge=1, le=3650),
    min_phase_hours: str | None = Query(default=None, max_length=30),
    overdue_only: bool = False,
    only_reopened: bool = False,
    approval_state: str | None = Query(
        default=None, pattern="^(pending|approved|rejected|resubmitted)$"
    ),
    field_filters: str = Query(default="[]", max_length=12000),
    jql: str = Query(default="", max_length=1000),
    status: str | None = None,
    sprint_id: int | None = None,
    supplier_id: int | None = None,
    starts: date | None = None,
    ends: date | None = None,
    order_id: int | None = None,
    project_id: int | None = None,
    user=Depends(current_user),
    db=Depends(get_db),
):
    if user.role == "supplier":
        fail("Relatórios disponíveis apenas para usuários internos.", 403)
    require(user, "export_data")
    if financial:
        require(user, "export_financial")
        require(user, "view_financial")
        if user.role not in {"admin", "manager"}:
            fail("Exportação financeira restrita.", 403)
    if format not in {"xlsx", "pdf", "html"}:
        fail("Formato indisponível.", 404)
    from .reporting import records, indicators, resolve_report_board_ids
    from .exports import build_export

    from .report_filters import filter_context

    board_ids = resolve_report_board_ids(db, user, order_id)
    context = filter_context(db, user, field_filters, sprint_id, board_ids=board_ids)
    rows = records(
        db,
        user,
        status,
        sprint_id,
        supplier_id,
        starts,
        ends,
        context,
        jql=jql,
        order_id=order_id,
        project_id=project_id,
        board_ids=board_ids,
    )
    from .report_filters import filter_summary

    if any(
        item["financial"] and any(rule.field == item["key"] for rule in context[0])
        for item in context[1]
    ):
        require(user, "export_financial")
    filters = {
        "campos": filter_summary(*context),
        "jql": jql,
        "status": status,
        "sprint_id": sprint_id,
        "supplier_id": supplier_id,
        "order_id": order_id,
        "project_id": project_id,
        "starts": str(starts or ""),
        "ends": str(ends or ""),
    }
    if analysis or format == "html":
        from .analytics import report as operational_report
        from .analytics_exports import build_export as build_operational_export

        criteria = {
            "field_filters": field_filters,
            "jql": jql,
            "status": status,
            "sprint_id": sprint_id,
            "supplier_id": supplier_id,
            "order_id": order_id,
            "project_id": project_id,
            "starts": starts,
            "ends": ends,
            "min_phase_hours": min_phase_hours,
            "overdue_only": overdue_only,
            "only_reopened": only_reopened,
            "approval_state": approval_state,
        }
        result = operational_report(db, user, criteria, idle_days=idle_days)
        filters.update(
            min_phase_hours=min_phase_hours,
            overdue_only=overdue_only,
            only_reopened=only_reopened,
            approval_state=approval_state,
            idle_days=idle_days,
        )
        buffer, media = build_operational_export(format, result, financial, filters)
        rows = result["items"]
    else:
        buffer, media = build_export(format, rows, indicators(db, rows), financial, filters)
    audit(
        db,
        user,
        "export",
        user.id,
        "exported",
        format=format,
        financial=financial,
        count=len(rows),
    )
    db.commit()
    buffer.seek(0)
    return StreamingResponse(
        buffer,
        media_type=media,
        headers={"Content-Disposition": f'attachment; filename="os-manager.{format}"'},
    )


from .collaboration import router as collaboration_router

app.include_router(collaboration_router)

from .report_routes import router as report_router

app.include_router(report_router)
app.include_router(catalog_router(current_user, require_admin))


@app.put(PREFIX + "/sprints/{identity}")
def update_sprint(
    identity: int,
    data: SprintInput,
    expected_version: int,
    user=Depends(current_user),
    db=Depends(get_db),
):
    require(user, "manage_sprints")
    row = db.scalar(select(Sprint).execution_options(skip_board_scope=True).where(Sprint.id == identity).with_for_update())
    if not row or row.archived:
        fail("Sprint não encontrada.", 404)
    version(row, expected_version)
    if data.ends < data.starts:
        fail("Período inválido.")
    row.name, row.objective, row.starts, row.ends = (
        data.name,
        data.objective,
        data.starts.isoformat(),
        data.ends.isoformat(),
    )
    row.color = data.color
    link_labeled_tasks_to_sprint(db, row)
    audit(db, user, "sprint", identity, "edited")
    db.commit()
    return {"ok": True}


@app.delete(PREFIX + "/sprints/{identity}")
def archive_sprint(
    identity: int, expected_version: int, user=Depends(current_user), db=Depends(get_db)
):
    internal_manager(user)
    row = db.scalar(select(Sprint).execution_options(skip_board_scope=True).where(Sprint.id == identity).with_for_update())
    if not row or row.archived:
        fail("Sprint não encontrada.", 404)
    version(row, expected_version)
    linked_task_subquery = select(SprintTask.task_id).where(SprintTask.sprint_id == identity)
    tasks = {
        task.id: task
        for task in db.scalars(
            select(Task)
            .execution_options(skip_board_scope=True)
            .where((Task.sprint_id == identity) | (Task.id.in_(linked_task_subquery)))
            .order_by(Task.id)
            .with_for_update()
        )
    }
    for task in db.scalars(
        select(Task)
        .execution_options(skip_board_scope=True)
        .where(Task.archived.is_(False), Task.sprint_ids.is_not(None))
        .order_by(Task.id)
        .with_for_update()
    ):
        if task.id not in tasks and any(int(sid) == identity for sid in (task.sprint_ids or [])):
            tasks[task.id] = task
    for link in db.scalars(select(SprintTask).where(SprintTask.sprint_id == identity)):
        task = tasks.get(link.task_id)
        if link.active_key is not None:
            if task is not None:
                link.final_status = task.status
            link.active_key = None
    db.info["allow_cross_board_sprint_cleanup"] = True
    previous_board = db.info.get("board_id")
    try:
        for task in tasks.values():
            remaining_ids = [int(sid) for sid in (task.sprint_ids or []) if int(sid) != identity]
            task.sprint_ids = remaining_ids
            task.sprint_id = remaining_ids[-1] if remaining_ids else None
            db.info["board_id"] = task.board_id
            audit(db, user, "task", task.id, "removed_from_sprint", sprint_id=identity)
        db.info["board_id"] = previous_board
        row.archived = True
        audit(db, user, "sprint", identity, "archived", detached_task_ids=list(tasks))
        db.commit()
    finally:
        db.info["board_id"] = previous_board
        db.info.pop("allow_cross_board_sprint_cleanup", None)
    return {"ok": True}


@app.delete(PREFIX + "/tasks/{identity}")
def archive_task(
    identity: int, expected_version: int, user=Depends(current_user), db=Depends(get_db)
):
    if user.role not in {"admin", "manager", "supplier"}:
        fail("Sem autorização para excluir esta atividade.", 403, "FORBIDDEN")
    if user.role == "manager":
        require(user, "create_tasks")
    row = get_task(db, user, identity, for_update=True)
    version(row, expected_version)
    if row.status == "done" or row.approval == "approved":
        fail("Não é possível excluir uma atividade concluída ou com horas aprovadas.", 409)
    active_child = db.scalar(
        select(Task.id).where(Task.parent_id == row.id, Task.archived.is_(False)).limit(1)
    )
    if active_child is not None:
        fail(
            "Esta atividade tem cards filhos ativos. Mova os filhos para outro card pai "
            "ou arquive-os antes de excluir esta atividade.",
            409,
            "ACTIVE_CHILD_CARDS",
        )
    row.archived = True
    audit(db, user, "task", identity, "archived")
    db.commit()
    return {"ok": True}


@app.post(PREFIX + "/tasks/reorder")
def reorder(items: list[ReorderItem], user=Depends(current_user), db=Depends(get_db)):
    if not items or len(items) > 200 or len({item.id for item in items}) != len(items):
        fail("Lista de ordenação inválida.")
    rows = [get_task(db, user, item.id, True) for item in items]
    if user.role not in {"admin", "manager", "supplier"}:
        fail("Sem autorização para reordenar.", 403)
    if len({(row.sprint_id, row.status) for row in rows}) != 1:
        fail("Ordene somente cards da mesma etapa e sprint.")
    if any(row.status == "done" for row in rows):
        fail("Reabra a atividade antes de reordenar um card concluído.", 409)
    for row, item in zip(rows, items):
        version(row, item.version)
    positions = sorted(row.priority for row in rows)
    base = positions[0]
    for index, row in enumerate(rows):
        previous_priority = row.priority
        row.priority = base + index
        row.version += 1
        audit(
            db,
            user,
            "task",
            row.id,
            "reordered",
            priority=row.priority,
            previous_priority=previous_priority,
        )
    db.commit()
    return {"ok": True}


@app.get(PREFIX + "/config")
def application_config(user=Depends(current_user)):
    from .settings import APP_TIMEZONE

    return {"timezone": APP_TIMEZONE, "locale": "pt-BR"}


@app.get(PREFIX + "/tasks/{identity}/schema")
def get_card_schema(identity: int, user=Depends(current_user), db=Depends(get_db)):
    if not (allowed(user, "create_tasks") or allowed(user, "configure_cards")):
        fail("Sem autorização para configurar cards.", 403)
    row = get_task(db, user, identity)
    schema = current_schema(db, row)
    return {"fields": schema.fields if schema else [], "version": schema.version if schema else 0}


@app.get(PREFIX + "/sprints/{identity}/history")
def sprint_history(identity: int, user=Depends(current_user), db=Depends(get_db)):
    sprint = db.get(Sprint, identity)
    if not sprint or sprint.archived:
        fail("Sprint não encontrada.", 404)
    from .reporting import records

    rows = records(db, user, sprint_id=identity)
    if user.role == "supplier" and not rows:
        fail("Sprint não encontrada.", 404)
    return rows
