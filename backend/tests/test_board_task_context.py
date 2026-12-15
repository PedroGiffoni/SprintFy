from contextlib import contextmanager

from app.db import get_db
from app.main import app
from app.models import Audit, Board, BoardMember, User, Supplier
from app.services import audit
from .conftest import REPORT_CARD_FIELDS


def card(client):
    response = client.post("/api/v1/tasks", json={**REPORT_CARD_FIELDS, "title": "Entrega compartilhada"})
    assert response.status_code == 201, response.text
    return response.json()


def change_status(task_id, actor_id=4, board_id=1):
    with contextmanager(app.dependency_overrides[get_db])() as db:
        db.info["board_id"] = board_id
        audit(db, db.get(User, actor_id), "task", task_id, "status_changed", origin="production", destination="review")
        db.commit()


def test_new_task_requires_board_order_and_rejects_other_order(clients):
    admin = clients["admin"]
    with contextmanager(app.dependency_overrides[get_db])() as db:
        db.get(Board, 1).order_code = None
        db.commit()
    response = admin.post("/api/v1/tasks", json={**REPORT_CARD_FIELDS, "title": "Sem contrato"})
    assert response.status_code == 422
    assert "Vincule uma O.S." in response.text
    with contextmanager(app.dependency_overrides[get_db])() as db:
        db.get(Board, 1).order_code = "OS 02"
        db.commit()
    response = admin.post("/api/v1/tasks", json={**REPORT_CARD_FIELDS, "title": "Outro contrato"})
    assert response.status_code == 422
    assert "mesma vinculada" in response.text


def test_assignment_requires_both_order_and_board_membership(clients):
    admin = clients["admin"]
    assert [row["id"] for row in admin.get("/api/v1/boards/1/suppliers?assignable=true").json()] == [1, 2]
    with contextmanager(app.dependency_overrides[get_db])() as db:
        db.get(Supplier, 1).order_codes = ["OUTRA"]
        db.commit()
    response = admin.post("/api/v1/tasks", json={**REPORT_CARD_FIELDS, "title": "Inválida"})
    assert response.status_code == 422
    with contextmanager(app.dependency_overrides[get_db])() as db:
        db.get(Supplier, 1).order_codes = ["OS 01"]
        db.query(BoardMember).filter_by(board_id=1, user_id=4).delete()
        db.commit()
    response = admin.post("/api/v1/tasks", json={**REPORT_CARD_FIELDS, "title": "Fora do quadro"})
    assert response.status_code == 422
    assert [row["id"] for row in admin.get("/api/v1/boards/1/suppliers?assignable=true").json()] == [2]


def test_status_updates_are_online_role_scoped_and_not_duplicated(clients):
    task = card(clients["admin"])
    cursors = {role: client.get("/api/v1/workspace/updates").json()["cursor"] for role, client in clients.items()}
    change_status(task["id"])
    for role in ("admin", "manager", "supplier"):
        response = clients[role].get(f"/api/v1/workspace/updates?after={cursors[role]}")
        assert response.status_code == 200, response.text
        result = response.json()
        assert result["changed"]
        if role in {"admin", "manager"}:
            assert len(result["statuses"]) == 1
            assert result["statuses"][0]["destination"] == "review"
            assert any(row["action"] == "status_changed" for row in clients[role].get("/api/v1/notifications").json())
        else:
            assert result["statuses"] == []
            assert clients[role].get("/api/v1/notifications").json() == []
        assert not clients[role].get(f'/api/v1/workspace/updates?after={result["cursor"]}').json()["changed"]
    # Opening the application later establishes a baseline, without old toasts.
    assert clients["admin"].get("/api/v1/workspace/updates").json()["statuses"] == []


def test_manager_without_board_access_cannot_receive_updates(clients):
    task = card(clients["admin"])
    before = clients["no_grant"].get("/api/v1/workspace/updates").json()["cursor"]
    with contextmanager(app.dependency_overrides[get_db])() as db:
        db.add(Board(id=2, name="Privado", author_id=1, order_code="OS 01"))
        db.flush()
        db.info["board_id"] = 2
        audit(db, db.get(User, 4), "board", 2, "updated")
        db.commit()
    result = clients["no_grant"].get(f"/api/v1/workspace/updates?after={before}").json()
    assert not result["changed"]
    assert result["statuses"] == []
    change_status(task["id"], actor_id=2)
    cursor = clients["manager"].get("/api/v1/workspace/updates").json()["cursor"]
    change_status(task["id"], actor_id=2)
    assert clients["manager"].get(f"/api/v1/workspace/updates?after={cursor}").json()["statuses"] == []


def test_update_pagination_keeps_every_intermediate_status(clients):
    task = card(clients["admin"])
    admin = clients["admin"]
    cursor = admin.get("/api/v1/workspace/updates").json()["cursor"]
    with contextmanager(app.dependency_overrides[get_db])() as db:
        db.add_all(Audit(board_id=1, actor_id=4, entity="task", entity_id=task["id"], action="status_changed",
            details={"actor_name": "supplier", "origin": "production", "destination": "review"}) for _ in range(105))
        db.commit()
    first = admin.get(f"/api/v1/workspace/updates?after={cursor}").json()
    assert len(first["statuses"]) == 100 and first["more"]
    second = admin.get(f'/api/v1/workspace/updates?after={first["cursor"]}').json()
    assert len(second["statuses"]) == 5 and not second["more"]
    assert {event["id"] for event in first["statuses"]}.isdisjoint(event["id"] for event in second["statuses"])
