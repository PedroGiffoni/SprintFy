from contextlib import contextmanager
from importlib.util import spec_from_file_location, module_from_spec
from pathlib import Path
from types import SimpleNamespace

import pytest
import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations
from fastapi.testclient import TestClient

from app.db import Base, get_db
from app.main import app
from app.models import Audit, Board, BoardMember, Hours, KanbanColumn, Role, SchemaVersion, Supplier, Task, User
from app.security import allowed, DEFAULT_ACCOUNT_GRANTS
from .conftest import REPORT_CARD_FIELDS


@pytest.mark.parametrize("approved_hours", [True, False])
def test_only_admin_can_decide_hours_even_with_legacy_grants(clients, approved_hours):
    task = clients["admin"].post("/api/v1/tasks", json={**REPORT_CARD_FIELDS, "title": "Horas para decidir"}).json()
    with contextmanager(app.dependency_overrides[get_db])() as db:
        row = db.get(Task, task["id"])
        row.status, row.used_minutes, row.hours_version = "review", 60, 1
        db.add(Hours(task_id=row.id, version=1, estimated_minutes=0, used_minutes=60, author_id=4))
        db.commit()
    data = {"version": task["version"], "hours_version": 1, "approved": True, "reason": ""}
    for role in ("manager", "supplier", "other", "no_grant"):
        assert "approve_hours" not in clients[role].get("/api/v1/auth/me").json()["permissions"]
        assert clients[role].post(f'/api/v1/tasks/{task["id"]}/approval', json=data).status_code == 403
        assert clients[role].post(f'/api/v1/tasks/{task["id"]}/approval', json={**data, "approved": False, "reason": "Revisar"}).status_code == 403
    data.update(version=clients["admin"].get(f'/api/v1/tasks/{task["id"]}').json()["version"], approved=approved_hours, reason="" if approved_hours else "Corrigir horas")
    approved = clients["admin"].post(f'/api/v1/tasks/{task["id"]}/approval', json=data)
    assert approved.status_code == 200, approved.text
    assert approved.json()["approval"] == ("approved" if approved_hours else "rejected")


def test_no_manager_can_receive_approval_permission_and_internal_is_rejected(clients):
    assert not allowed(SimpleNamespace(role="manager", grants=["approve_hours"]), "approve_hours")
    assert "approve_hours" not in DEFAULT_ACCOUNT_GRANTS["manager"]
    admin = clients["admin"]
    assert admin.put("/api/v1/users/2/grants", json=["approve_hours"]).status_code == 403
    assert admin.post("/api/v1/users", json={"username": "novo-gestor", "password": "Gestor123", "role": "manager", "grants": ["approve_hours"]}).status_code == 403
    assert admin.post("/api/v1/users", json={"username": "novo-interno", "password": "Interno123", "role": "internal"}).status_code == 422


def new_professional(clients, codes):
    with contextmanager(app.dependency_overrides[get_db])() as db:
        db.add_all([Board(id=2, name="Mais um quadro da OS 01", order_code="OS 01", author_id=1), Board(id=3, name="Quadro da OS 02", order_code="OS 02", author_id=1)])
        professional = Supplier(name="Novo profissional", function="Dev", order_codes=codes)
        db.add(professional)
        db.commit()
        return professional.id


def test_professional_account_inherits_all_os_boards_without_board_selection(clients):
    professional_id = new_professional(clients, ["OS 01"])
    admin = clients["admin"]
    created = admin.post("/api/v1/users", json={"username": "prof-novo", "password": "Prof12345", "role": "supplier", "professional_id": professional_id})
    assert created.status_code == 201, created.text
    client = TestClient(app)
    try:
        login = client.post("/api/v1/auth/login", json={"username": "prof-novo", "password": "Prof12345"})
        assert login.status_code == 200, login.text
        assert {board["id"] for board in client.get("/api/v1/boards").json()} == {1, 2}
        assert client.get("/api/v1/board/columns", headers={"X-Board-ID": "3"}).status_code == 403
    finally:
        client.close()
    override = admin.post("/api/v1/users", json={"username": "nao-forcar", "password": "Prof12345", "role": "supplier", "professional_id": professional_id, "board_id": 3})
    assert override.status_code == 422


def test_professional_without_os_cannot_activate_and_existing_link_can_be_reconciled(clients):
    professional_id = new_professional(clients, [])
    admin = clients["admin"]
    assert admin.post("/api/v1/users", json={"username": "sem-os", "password": "Prof12345", "role": "supplier", "professional_id": professional_id}).status_code == 422
    with contextmanager(app.dependency_overrides[get_db])() as db:
        db.add(BoardMember(board_id=3, user_id=4, granted_by=1))
        db.commit()
    assert admin.put("/api/v1/users/4/professional-access", json={"professional_id": 1}).status_code == 200
    with contextmanager(app.dependency_overrides[get_db])() as db:
        assert {row.board_id for row in db.scalars(sa.select(BoardMember).where(BoardMember.user_id == 4))} == {1, 2}


def test_groups_retired_and_cannot_be_recreated(clients):
    admin = clients["admin"]
    assert admin.get("/api/v1/user-groups").json() == []
    assert admin.get("/api/v1/directory/groups").json() == []
    assert admin.post("/api/v1/user-groups", json={"name": "Antigo"}).status_code == 410


def test_role_migration_preserves_identity_history_and_boards(clients):
    path = Path(__file__).parents[1] / "migrations/versions/0060_three_account_roles.py"
    spec = spec_from_file_location("migration_three_roles", path)
    migration = module_from_spec(spec)
    spec.loader.exec_module(migration)
    with contextmanager(app.dependency_overrides[get_db])() as db:
        db.add(User(id=8, username="interno-legado", role="internal", password_hash="hash", grants=["create_tasks", "approve_hours"]))
        db.flush()
        db.add(BoardMember(board_id=1, user_id=8, granted_by=1))
        task = Task(title="Histórico preservado", creator_id=8, board_id=1)
        db.add(task)
        db.flush()
        db.add(Audit(board_id=1, actor_id=8, entity="task", entity_id=task.id, action="created", details={"texto": "internal"}))
        db.add(SchemaVersion(task_id=task.id, version=1, fields=[{"id": "restrito", "visible_to": ["internal"], "editable_by": ["internal"], "label": "internal"}], values={"restrito": "Preservado"}, author_id=8))
        db.commit()
        task_id = task.id
        with Operations.context(MigrationContext.configure(db.connection())):
            migration.upgrade()
        db.commit()
        db.expire_all()
        converted = db.get(User, 8)
        assert converted.role == "manager" and converted.username == "interno-legado"
        assert converted.password_hash == "hash" and converted.grants == ["create_tasks"]
        assert db.get(BoardMember, (1, 8)) is not None
        assert db.get(Task, task_id).creator_id == 8
        assert db.scalar(sa.select(Audit).where(Audit.entity_id == task_id)).details == {"texto": "internal"}
        versions = list(db.scalars(sa.select(SchemaVersion).where(SchemaVersion.task_id == task_id).order_by(SchemaVersion.version)))
        assert len(versions) == 2
        assert versions[0].fields[0]["visible_to"] == ["internal"]
        assert versions[1].fields[0]["visible_to"] == ["manager"]
        assert versions[1].fields[0]["label"] == "internal"
        assert versions[1].values == versions[0].values
        assert db.get(Role, "internal") is None
        assert "approve_hours" not in db.get(User, 2).grants


def test_changing_professional_os_replaces_board_access(clients):
    new_professional(clients, [])
    admin = clients["admin"]
    payload = {"name": "Fornecedor exemplo", "email": "prof@example.test", "function": "Dev", "seniority": "Pleno", "active": True, "order_codes": ["OS 02"]}
    response = admin.put("/api/v1/professionals/1", json=payload)
    assert response.status_code == 200, response.text
    with contextmanager(app.dependency_overrides[get_db])() as db:
        assert {row.board_id for row in db.scalars(sa.select(BoardMember).where(BoardMember.user_id == 4))} == {3}
    # The previously selected board is no longer permitted.
    assert clients["supplier"].get("/api/v1/board/columns", headers={"X-Board-ID": "1"}).status_code == 403
    assert clients["supplier"].get("/api/v1/board/columns", headers={"X-Board-ID": "3"}).status_code == 200


def test_new_board_of_same_os_automatically_includes_professional(clients):
    # The real board template includes Backlog Sprint; supply it to this legacy fixture.
    with contextmanager(app.dependency_overrides[get_db])() as db:
        db.add(KanbanColumn(board_id=1, key="backlog_sprint", title="Backlog Sprint", is_system=True, category="todo", workflow_order=50, view_order=10))
        db.commit()
    response = clients["admin"].post("/api/v1/boards", json={"name": "Novo quadro da mesma O.S.", "order_code": "OS 01", "user_ids": []})
    assert response.status_code == 201, response.text
    assert {4, 5} <= {member["id"] for member in response.json()["members"]}
