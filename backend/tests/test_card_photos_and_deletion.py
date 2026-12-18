from contextlib import contextmanager

import pytest
from sqlalchemy import select

from app.db import get_db
from app.main import app
from app.models import Audit, Board, BoardMember, Hours, Task
from .conftest import REPORT_CARD_FIELDS

PNG = b"\x89PNG\r\n\x1a\n" + b"photo-test"


def create(clients, supplier=1, board=1):
    response = clients["admin"].post("/api/v1/tasks", headers={"X-Board-ID": str(board)}, json={**REPORT_CARD_FIELDS, "title": "Card com foto", "supplier_id": supplier})
    assert response.status_code == 201, response.text
    return response.json()


def test_photo_is_available_without_board_header_but_preserves_board_permissions(clients):
    with contextmanager(app.dependency_overrides[get_db])() as db:
        db.add_all([Board(id=2, name="Z quadro compartilhado", order_code="OS 01", author_id=1), Board(id=3, name="Z quadro privado", order_code="OS 01", author_id=1)])
        db.flush()
        db.add_all([BoardMember(board_id=2, user_id=2, granted_by=1), BoardMember(board_id=2, user_id=4, granted_by=1), BoardMember(board_id=3, user_id=4, granted_by=1)])
        db.commit()
    task = create(clients, board=2)
    cursor = clients["manager"].get("/api/v1/workspace/updates").json()["cursor"]
    uploaded = clients["supplier"].put("/api/v1/me/profile/photo", content=PNG, headers={"Content-Type": "image/png", "X-Board-ID": "3"})
    assert uploaded.status_code == 200, uploaded.text
    update = clients["manager"].get(f"/api/v1/workspace/updates?after={cursor}").json()
    assert update["changed"] and update["statuses"] == []
    row = clients["admin"].get(f'/api/v1/tasks/{task["id"]}', headers={"X-Board-ID": "2"}).json()
    url = row["responsible_photo_url"]
    # Image requests have no X-Board-ID; the card belongs to a different board.
    for role in ("admin", "manager", "supplier"):
        photo = clients[role].get(url)
        assert photo.status_code == 200, photo.text
        assert photo.content == PNG
        assert photo.headers["cache-control"] == "private, no-store"
    assert clients["no_grant"].get(url).status_code == 404
    assert clients["other"].get(url).status_code == 404
    clients["supplier"].put("/api/v1/me/profile/photo", content=PNG + b"new", headers={"Content-Type": "image/png"})
    new_row = clients["admin"].get(f'/api/v1/tasks/{task["id"]}', headers={"X-Board-ID": "2"}).json()
    assert new_row["responsible_photo_url"] != url
    assert clients["admin"].get(new_row["responsible_photo_url"]).content == PNG + b"new"
    clients["supplier"].delete("/api/v1/me/profile/photo")
    assert clients["admin"].get(new_row["responsible_photo_url"]).status_code == 404


@pytest.mark.parametrize("role", ["admin", "manager", "supplier"])
def test_allowed_roles_archive_card_preserving_hours_and_audit(clients, role):
    task = create(clients)
    with contextmanager(app.dependency_overrides[get_db])() as db:
        db.add(Hours(task_id=task["id"], version=1, estimated_minutes=0, used_minutes=60, author_id=4))
        db.commit()
    response = clients[role].delete(f'/api/v1/tasks/{task["id"]}?expected_version={task["version"]}')
    assert response.status_code == 200, response.text
    assert clients["admin"].get(f'/api/v1/tasks/{task["id"]}').status_code == 404
    with contextmanager(app.dependency_overrides[get_db])() as db:
        assert db.get(Task, task["id"]).archived
        assert db.scalar(select(Hours).where(Hours.task_id == task["id"])).used_minutes == 60
        event = db.scalar(select(Audit).where(Audit.entity == "task", Audit.entity_id == task["id"], Audit.action == "archived"))
        assert event.actor_id == {"admin": 1, "manager": 2, "supplier": 4}[role]


def test_professional_cannot_delete_another_professionals_card(clients):
    own, other = create(clients), create(clients, supplier=2)
    assert clients["supplier"].delete(f'/api/v1/tasks/{other["id"]}?expected_version={other["version"]}').status_code == 404
    rows = {row["id"]: row for row in clients["supplier"].get("/api/v1/tasks?kanban=true").json()}
    assert rows[own["id"]]["can_delete"]
    assert not rows[other["id"]]["can_delete"]
    assert not rows[other["id"]].get("responsible_photo_url")


def test_delete_respects_concurrency_and_active_children(clients):
    parent = create(clients)
    child = create(clients)
    with contextmanager(app.dependency_overrides[get_db])() as db:
        db.get(Task, child["id"]).parent_id = parent["id"]
        db.commit()
    response = clients["manager"].delete(f'/api/v1/tasks/{parent["id"]}?expected_version={parent["version"]}')
    assert response.status_code == 409
    assert response.json()["detail"]["code"] == "ACTIVE_CHILD_CARDS"
    assert clients["supplier"].delete(f'/api/v1/tasks/{child["id"]}?expected_version=999').status_code == 409
