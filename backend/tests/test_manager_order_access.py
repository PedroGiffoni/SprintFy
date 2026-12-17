from contextlib import contextmanager
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.db import get_db
from app.main import app
from app.models import Board, BoardMember, CatalogOrder, KanbanColumn, ManagerOrderAccess, User


def setup_orders(clients):
    with contextmanager(app.dependency_overrides[get_db])() as db:
        first = db.scalar(select(CatalogOrder).where(CatalogOrder.code == "OS 01"))
        second = CatalogOrder(code="OS 02", name="Segundo contrato")
        third = CatalogOrder(code="OS 03", name="Terceiro contrato")
        db.add_all([second, third])
        db.add(KanbanColumn(board_id=1, key="backlog_sprint", title="Backlog Sprint", is_system=True, category="todo", workflow_order=50, view_order=10))
        db.flush()
        db.add_all([Board(id=2, name="Outro quadro da primeira O.S.", order_code="OS 01", author_id=1), Board(id=3, name="Segundo contrato", order_code="OS 02", author_id=1), Board(id=4, name="Terceiro contrato", order_code="OS 03", author_id=1)])
        db.commit()
        return first.id, second.id, third.id


def test_manager_gets_all_boards_of_multiple_orders_and_only_admin_edits(clients):
    first, second, third = setup_orders(clients)
    response = clients["admin"].post("/api/v1/users", json={"username": "gestor-multi", "password": "Gestor123", "role": "manager", "order_ids": [first, second]})
    assert response.status_code == 201, response.text
    identity = response.json()["id"]
    manager = TestClient(app)
    try:
        login = manager.post("/api/v1/auth/login", json={"username": "gestor-multi", "password": "Gestor123"})
        assert login.status_code == 200, login.text
        manager.headers["X-CSRF-Token"] = login.json()["csrf"]
        assert {board["id"] for board in manager.get("/api/v1/boards").json()} == {1, 2, 3}
        assert manager.get("/api/v1/board/columns", headers={"X-Board-ID": "4"}).status_code == 403
        assert "approve_hours" not in login.json()["permissions"]
        assert manager.put(f"/api/v1/users/{identity}/manager-access", json={"order_ids": [third], "grants": []}).status_code == 403
    finally:
        manager.close()
    listed = next(user for user in clients["admin"].get("/api/v1/users").json() if user["id"] == identity)
    assert set(listed["order_ids"]) == {first, second}


def test_editing_orders_replaces_os_access_and_permissions_atomically(clients):
    first, second, third = setup_orders(clients)
    admin = clients["admin"]
    identity = admin.post("/api/v1/users", json={"username": "gestor-editavel", "password": "Gestor123", "role": "manager", "order_ids": [first, second]}).json()["id"]
    with contextmanager(app.dependency_overrides[get_db])() as db:
        db.add(Board(id=5, name="Acesso manual preservado", author_id=1))
        db.flush()
        db.add(BoardMember(board_id=5, user_id=identity, granted_by=1))
        db.commit()
    denied = admin.put(f"/api/v1/users/{identity}/manager-access", json={"order_ids": [third], "grants": ["approve_hours"]})
    assert denied.status_code == 403
    invalid = admin.put(f"/api/v1/users/{identity}/manager-access", json={"order_ids": [99999], "grants": ["create_tasks"]})
    assert invalid.status_code == 422
    with contextmanager(app.dependency_overrides[get_db])() as db:
        assert set(db.scalars(select(ManagerOrderAccess.order_id).where(ManagerOrderAccess.user_id == identity))) == {first, second}
        assert "view_financial" in db.get(User, identity).grants
    saved = admin.put(f"/api/v1/users/{identity}/manager-access", json={"order_ids": [second], "grants": ["create_tasks"]})
    assert saved.status_code == 200, saved.text
    with contextmanager(app.dependency_overrides[get_db])() as db:
        assert set(db.scalars(select(BoardMember.board_id).where(BoardMember.user_id == identity))) == {3, 5}
        assert db.get(User, identity).grants == ["create_tasks"]


@pytest.mark.parametrize("extra", [{"order_ids": []}, {"order_ids": [0]}, {"order_ids": [1, 1]}, {"order_ids": [99999]}, {"order_ids": [1], "board_id": 1}])
def test_invalid_manager_order_selection_does_not_create_account(clients, extra):
    response = clients["admin"].post("/api/v1/users", json={"username": "gestor-invalido", "password": "Gestor123", "role": "manager", **extra})
    assert response.status_code == 422, response.text
    assert all(user["username"] != "gestor-invalido" for user in clients["admin"].get("/api/v1/users").json())


def test_new_board_inherits_managers_of_its_order(clients):
    _, second, _ = setup_orders(clients)
    identity = clients["admin"].post("/api/v1/users", json={"username": "gestor-futuro", "password": "Gestor123", "role": "manager", "order_ids": [second]}).json()["id"]
    created = clients["admin"].post("/api/v1/boards", json={"name": "Novo quadro da segunda O.S.", "order_code": "OS 02", "user_ids": []})
    assert created.status_code == 201, created.text
    assert identity in {member["id"] for member in created.json()["members"]}


def test_new_order_does_not_give_all_managers_unselected_access(clients):
    first, _, _ = setup_orders(clients)
    admin = clients["admin"]
    identity = admin.post("/api/v1/users", json={"username": "gestor-escopo", "password": "Gestor123", "role": "manager", "order_ids": [first]}).json()["id"]
    created = admin.post("/api/v1/catalog/orders", json={"code": "OS 04", "name": "Contrato novo"})
    assert created.status_code == 201, created.text
    board = next(board for board in admin.get("/api/v1/boards").json() if board["order_code"] == "OS 04")
    assert identity not in {member["id"] for member in board["members"]}
    updated = admin.put(f"/api/v1/users/{identity}/manager-access", json={"order_ids": [first, created.json()["id"]], "grants": ["create_tasks"]})
    assert updated.status_code == 200, updated.text
    board = next(board for board in admin.get("/api/v1/boards").json() if board["order_code"] == "OS 04")
    assert identity in {member["id"] for member in board["members"]}


def test_migration_preserves_old_manager_memberships(clients):
    first, second, _ = setup_orders(clients)
    with contextmanager(app.dependency_overrides[get_db])() as db:
        db.add(BoardMember(board_id=3, user_id=2, granted_by=1))
        db.commit()
        connection = db.connection()
        ManagerOrderAccess.__table__.drop(connection)
        spec = spec_from_file_location("manager_order_migration", Path(__file__).parents[1] / "migrations/versions/0061_manager_order_access.py")
        migration = module_from_spec(spec)
        spec.loader.exec_module(migration)
        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade()
        db.commit()
        assert set(db.scalars(select(ManagerOrderAccess.order_id).where(ManagerOrderAccess.user_id == 2))) == {first, second}
        assert db.get(BoardMember, (1, 2)) and db.get(BoardMember, (3, 2))
