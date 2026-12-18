from contextlib import contextmanager

import pytest

from app.db import get_db
from app.main import app
from app.models import Board, BoardMember, Supplier, User


@pytest.fixture
def board_people(clients):
    with contextmanager(app.dependency_overrides[get_db])() as db:
        admin = db.get(User, 1)
        db.add(User(id=6, username="interno-quadro", role="internal", grants=[], password_hash=admin.password_hash))
        db.add_all([
            Board(id=2, name="Quadro A", order_code="OS A", author_id=1, description=""),
            Board(id=3, name="Quadro B", order_code="OS B", author_id=1, description=""),
            Board(id=4, name="Quadro vazio", author_id=1, description=""),
        ])
        db.flush()
        db.add_all([
            BoardMember(board_id=2, user_id=2, granted_by=1),
            BoardMember(board_id=2, user_id=4, granted_by=1),
            BoardMember(board_id=2, user_id=6, granted_by=1),
            BoardMember(board_id=3, user_id=5, granted_by=1),
            Supplier(id=3, name="Profissional da O.S. sem conta", function="Dados", order_codes=[" os a "]),
            Supplier(id=4, name="Profissional inativo", function="Dados", order_codes=["OS A"], active=False),
            Supplier(id=5, name="Profissional de outra O.S.", function="Dados", order_codes=["OS B"]),
        ])
        db.commit()
    return clients


def test_board_suppliers_include_members_and_order_professionals_only(board_people):
    response = board_people["admin"].get("/api/v1/boards/2/suppliers")
    assert response.status_code == 200, response.text
    rows = response.json()
    assert {row["id"] for row in rows} == {1, 3}
    assert next(row for row in rows if row["id"] == 1)["user_id"] == 4
    assert next(row for row in rows if row["id"] == 3)["user_id"] is None
    assert next(row for row in rows if row["id"] == 1)["rate_cents"] == 12000
    assert all({"id", "name", "function", "email", "active", "order_codes", "user_id", "photo_url"} <= row.keys() for row in rows)


def test_empty_board_does_not_fall_back_to_global_suppliers(board_people):
    response = board_people["admin"].get("/api/v1/boards/4/suppliers")
    assert response.status_code == 200
    assert response.json() == []
    assert len(board_people["admin"].get("/api/v1/suppliers").json()) > 0


def test_board_access_and_financial_visibility_are_preserved(board_people):
    assert board_people["no_grant"].get("/api/v1/boards/2/suppliers").status_code == 404
    assert board_people["manager"].get("/api/v1/boards/3/suppliers").status_code == 404
    manager_response = board_people["manager"].get("/api/v1/boards/2/suppliers")
    assert manager_response.status_code == 200
    assert next(row for row in manager_response.json() if row["id"] == 1)["rate_cents"] == 12000

    from fastapi.testclient import TestClient
    internal = TestClient(app)
    try:
        response = internal.post("/api/v1/auth/login", json={"username": "interno-quadro", "password": "TestPassword!2026"})
        assert response.status_code == 200, response.text
        response = internal.get("/api/v1/boards/2/suppliers")
        assert response.status_code == 200
        assert {row["id"] for row in response.json()} == {1, 3}
        assert all("rate_cents" not in row for row in response.json())
        assert internal.get("/api/v1/boards/3/suppliers").status_code == 404
    finally:
        internal.close()


def test_supplier_sees_only_own_profile_in_accessible_board(board_people):
    response = board_people["supplier"].get("/api/v1/boards/2/suppliers")
    assert response.status_code == 200
    assert [row["id"] for row in response.json()] == [1]
    assert "rate_cents" not in response.json()[0]
    assert board_people["supplier"].get("/api/v1/boards/3/suppliers").status_code == 404
    assert board_people["other"].get("/api/v1/boards/2/suppliers").status_code == 404


def test_removing_member_or_order_link_updates_the_list(board_people):
    admin = board_people["admin"]
    assert admin.delete("/api/v1/boards/2/members/4").status_code == 200
    assert {row["id"] for row in admin.get("/api/v1/boards/2/suppliers").json()} == {3}
    assert admin.delete("/api/v1/boards/2/professionals/3").status_code == 200
    assert admin.get("/api/v1/boards/2/suppliers").json() == []


def test_board_suppliers_are_not_truncated_to_first_hundred(board_people):
    with contextmanager(app.dependency_overrides[get_db])() as db:
        db.add_all(Supplier(name=f"Membro da O.S. {index:03d}", function="Dados", order_codes=["OS A"]) for index in range(105))
        db.commit()
    response = board_people["admin"].get("/api/v1/boards/2/suppliers")
    assert response.status_code == 200
    assert len(response.json()) == 107
