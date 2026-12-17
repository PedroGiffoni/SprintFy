import hashlib
import re
from fastapi import APIRouter, Depends, File, UploadFile
from fastapi.responses import Response
from sqlalchemy import select
from pydantic import Field
from .db import get_db
from .automation import run_automations
from .models import Attachment, Comment, Supplier, Task, User
from .schemas import Input
from .security import current_user, allowed, list_visible_boards, supplier_for
from .services import get_task, fail, audit

router = APIRouter(prefix="/api/v1")


class CommentInput(Input):
    body: str = Field(min_length=1, max_length=5000)


def _record_comment_added(db, user, task, comment):
    audit(db, user, "task", task.id, "comment_added", comment_id=comment.id, body=comment.body)
    run_automations(
        db,
        user,
        task,
        "comment_added",
        event_context={"comment_id": comment.id, "comment_body": comment.body},
    )


def _record_attachment_added(db, user, task, attachment):
    audit(
        db,
        user,
        "task",
        task.id,
        "attachment_added",
        attachment_id=attachment.id,
        name=attachment.name,
        size=attachment.size,
        sha256=attachment.sha256,
    )
    run_automations(
        db,
        user,
        task,
        "attachment_added",
        event_context={
            "attachment_id": attachment.id,
            "media_type": attachment.media_type,
            "size": attachment.size,
        },
    )


def can_write(user):
    if user.role not in {"supplier", "admin", "manager"} and not allowed(user, "create_tasks"):
        fail("Sem autorização para colaborar nesta atividade.", 403)


@router.get("/directory/users")
def directory(user=Depends(current_user), db=Depends(get_db)):
    query = select(User).where(User.active.is_(True))
    if user.role == "supplier":
        query = query.where(User.id == user.id)
    return [{"id": row.id, "name": row.username} for row in db.scalars(query.limit(200))]


@router.get("/tasks/{identity}/comments")
def comments(identity: int, user=Depends(current_user), db=Depends(get_db)):
    get_task(db, user, identity)
    rows = list(
        db.scalars(
            select(Comment).where(Comment.task_id == identity).order_by(Comment.id)
        )
    )
    author_ids = {row.author_id for row in rows}
    users_by_id = (
        {u.id: u for u in db.scalars(select(User).where(User.id.in_(author_ids)))}
        if author_ids
        else {}
    )
    suppliers_by_user = (
        {
            s.user_id: s.name
            for s in db.scalars(select(Supplier).where(Supplier.user_id.in_(author_ids)))
            if s.user_id is not None
        }
        if author_ids
        else {}
    )
    return [
        {
            "id": row.id,
            "body": row.body,
            "author_id": row.author_id,
            "author_name": (
                suppliers_by_user.get(row.author_id)
                or (users_by_id[row.author_id].display_name if row.author_id in users_by_id and users_by_id[row.author_id].display_name else None)
                or (users_by_id[row.author_id].username if row.author_id in users_by_id else f"Usuário #{row.author_id}")
            ),
            "author_role": users_by_id[row.author_id].role if row.author_id in users_by_id else "",
            "author_photo_url": (
                f"/api/v1/tasks/{identity}/comments/{row.id}/author-photo?v={users_by_id[row.author_id].profile_photo_version}"
                if row.author_id in users_by_id
                and users_by_id[row.author_id].profile_photo is not None
                and users_by_id[row.author_id].profile_photo_type is not None
                else None
            ),
            "created_at": row.created_at,
        }
        for row in rows
    ]


@router.get("/tasks/{identity}/comments/{comment_id}/author-photo")
def comment_author_photo(
    identity: int,
    comment_id: int,
    user=Depends(current_user),
    db=Depends(get_db),
):
    visible_boards = [board.id for board in list_visible_boards(db, user)]
    task_query = select(Task).execution_options(skip_board_scope=True).where(
        Task.id == identity,
        Task.board_id.in_(visible_boards),
        Task.archived.is_(False),
    )
    if user.role == "supplier":
        professional = supplier_for(db, user)
        task_query = task_query.where(Task.supplier_id == (professional.id if professional else -1))
    if not db.scalar(task_query):
        fail("Atividade não encontrada.", 404, "NOT_FOUND")
    comment = db.get(Comment, comment_id)
    if not comment or comment.task_id != identity:
        fail("Comentário não encontrado.", 404, "NOT_FOUND")
    author = db.get(User, comment.author_id)
    if not author or not author.profile_photo or not author.profile_photo_type:
        fail("Foto de perfil não encontrada.", 404, "NOT_FOUND")
    return Response(
        author.profile_photo,
        media_type=author.profile_photo_type,
        headers={
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.post("/tasks/{identity}/comments", status_code=201)
def add_comment(identity: int, data: CommentInput, user=Depends(current_user), db=Depends(get_db)):
    task = get_task(db, user, identity, True, for_update=True)
    can_write(user)
    if task.status == "done":
        fail("Reabra a atividade antes de comentar.", 409)
    row = Comment(task_id=identity, body=data.body, author_id=user.id)
    db.add(row)
    db.flush()
    _record_comment_added(db, user, task, row)
    db.commit()
    return {"id": row.id}


@router.get("/tasks/{identity}/attachments")
def attachments(identity: int, user=Depends(current_user), db=Depends(get_db)):
    get_task(db, user, identity)
    return [
        {
            "id": row.id,
            "name": row.name,
            "size": row.size,
            "sha256": row.sha256,
            "author_id": row.author_id,
            "created_at": row.created_at,
        }
        for row in db.scalars(
            select(Attachment).where(Attachment.task_id == identity).order_by(Attachment.id)
        )
    ]


@router.post("/tasks/{identity}/attachments", status_code=201)
async def add_attachment(
    identity: int,
    file: UploadFile = File(...),
    user=Depends(current_user),
    db=Depends(get_db),
):
    task = get_task(db, user, identity, True, for_update=True)
    can_write(user)
    if task.status == "done":
        fail("Reabra a atividade antes de anexar.", 409)
    content = await file.read(5 * 1024 * 1024 + 1)
    if not content or len(content) > 5 * 1024 * 1024:
        fail("Anexo deve conter de 1 byte a 5 MiB.")
    kind = file.content_type
    valid = (
        (kind == "application/pdf" and content.startswith(b"%PDF-"))
        or (kind == "image/png" and content.startswith(b"\x89PNG\r\n\x1a\n"))
        or (kind == "image/jpeg" and content.startswith(b"\xff\xd8\xff"))
    )
    if kind == "text/plain":
        try:
            content.decode("utf-8")
            valid = b"\x00" not in content
        except UnicodeDecodeError:
            pass
    if not valid:
        fail("Envie PDF, PNG, JPEG ou texto UTF-8 válido.")
    name = re.sub(r"[^\w .()-]", "_", (file.filename or "anexo").replace("\\", "/").split("/")[-1])[
        :120
    ]
    row = Attachment(
        task_id=identity,
        name=name,
        media_type=kind,
        content=content,
        size=len(content),
        sha256=hashlib.sha256(content).hexdigest(),
        author_id=user.id,
    )
    db.add(row)
    db.flush()
    _record_attachment_added(db, user, task, row)
    db.commit()
    return {"id": row.id}


@router.delete("/tasks/{identity}/attachments/{attachment_id}")
def delete_attachment(
    identity: int,
    attachment_id: int,
    user=Depends(current_user),
    db=Depends(get_db),
):
    task = get_task(db, user, identity, True, for_update=True)
    can_write(user)
    if task.status == "done":
        fail("Reabra a atividade antes de remover anexos.", 409)
    row = db.get(Attachment, attachment_id)
    if not row or row.task_id != identity:
        fail("Anexo não encontrado.", 404)
    if user.role == "supplier" and row.author_id != user.id:
        fail("Você só pode remover anexos enviados por você.", 403)
    if user.role == "manager" and row.author_id != user.id and not allowed(user, "create_tasks"):
        fail("Permissão insuficiente para remover este anexo.", 403)
    audit(db, user, "task", task.id, "attachment_removed", attachment_id=row.id, name=row.name)
    db.delete(row)
    db.commit()
    return {"ok": True}


@router.get("/attachments/{identity}")
def download_attachment(identity: int, user=Depends(current_user), db=Depends(get_db)):
    row = db.get(Attachment, identity)
    if not row:
        fail("Anexo não encontrado.", 404)
    visible_boards = [board.id for board in list_visible_boards(db, user)]
    task_query = select(Task).execution_options(skip_board_scope=True).where(
        Task.id == row.task_id,
        Task.board_id.in_(visible_boards),
        Task.archived.is_(False),
    )
    if user.role == "supplier":
        professional = supplier_for(db, user)
        task_query = task_query.where(Task.supplier_id == (professional.id if professional else -1))
    if not db.scalar(task_query):
        fail("Atividade não encontrada.", 404, "NOT_FOUND")
    return Response(
        row.content,
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": f"attachment; filename=\"attachment-{identity}\"; filename*=UTF-8''"
            + __import__("urllib.parse", fromlist=["quote"]).quote(row.name),
            "X-Content-Type-Options": "nosniff",
        },
    )
