import importlib.util
from pathlib import Path

import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations

from app.catalog import SERVICE_DETAILS, SERVICE_NAMES
from .conftest import REPORT_CARD_FIELDS


SERVICE = {
    "name": "Diagnóstico de governança de dados",
    "profile": "Analista de Dados",
    "category": "Serviço especializado",
    "complexity": "Média",
    "scope": "Avaliar o processo atual.",
    "deliverables": "Relatório de recomendações.",
    "evidence": "Documento versionado.",
    "acceptance": "Validação pelo responsável.",
}


def test_builtin_details_preserve_names_and_admin_access(clients):
    admin = clients["admin"]
    response = admin.get("/api/v1/catalog/services")
    assert response.status_code == 200, response.text
    assert len(response.json()) == len(SERVICE_NAMES) == len(SERVICE_DETAILS) == 70
    assert {row["name"] for row in response.json()} == set(SERVICE_NAMES)
    assert all(row["id"] < 0 for row in response.json())
    for role in ["manager", "no_grant", "supplier"]:
        assert clients[role].get("/api/v1/catalog/services").status_code == 403
        assert clients[role].post("/api/v1/catalog/services", json=SERVICE).status_code == 403


def test_create_service_persists_details_and_updates_card_options(clients):
    admin = clients["admin"]
    response = admin.post("/api/v1/catalog/services", json={**SERVICE, "name": f"  {SERVICE['name']}  "})
    assert response.status_code == 201, response.text
    created = response.json()
    assert created["id"] > 0
    assert {key: value for key, value in created.items() if key != "id"} == SERVICE
    assert created in admin.get("/api/v1/catalog/services").json()
    assert SERVICE["name"] in clients["manager"].get("/api/v1/catalog").json()["services"]
    assert len(admin.get("/api/v1/catalog").json()["services"]) == 71

    card = admin.post("/api/v1/tasks", json={**REPORT_CARD_FIELDS, "title": "Card com serviço novo", "report_service": SERVICE["name"]})
    assert card.status_code == 201, card.text
    assert card.json()["report_service"] == SERVICE["name"]
    legacy = admin.post("/api/v1/tasks", json={**REPORT_CARD_FIELDS, "title": "Card com serviço existente"})
    assert legacy.status_code == 201, legacy.text
    edited = admin.put(f"/api/v1/tasks/{legacy.json()['id']}", json={**REPORT_CARD_FIELDS, "title": "Card atualizado", "version": legacy.json()["version"], "report_service": SERVICE["name"]})
    assert edited.status_code == 200, edited.text
    assert edited.json()["report_service"] == SERVICE["name"]


def test_service_duplicates_and_validation(clients):
    admin = clients["admin"]
    assert admin.post("/api/v1/catalog/services", json=SERVICE).status_code == 201
    assert admin.post("/api/v1/catalog/services", json={**SERVICE, "name": SERVICE["name"].upper()}).status_code == 409
    assert admin.post("/api/v1/catalog/services", json={**SERVICE, "name": SERVICE_NAMES[0].upper()}).status_code == 409
    assert admin.post("/api/v1/catalog/services", json={**SERVICE, "name": " "}).status_code == 422
    assert admin.post("/api/v1/catalog/services", json={**SERVICE, "name": "x" * 201}).status_code == 422
    assert admin.post("/api/v1/catalog/services", json={**SERVICE, "scope": "x" * 10001}).status_code == 422


def test_catalog_service_migration_is_reversible_and_enforces_unique_name():
    path = Path(__file__).parents[1] / "migrations" / "versions" / "0059_catalog_services.py"
    spec = importlib.util.spec_from_file_location("catalog_services_migration", path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    engine = sa.create_engine("sqlite:///:memory:")
    with engine.begin() as connection:
        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade()
        values = {**SERVICE, "id": 1}
        table = sa.Table("catalog_services", sa.MetaData(), autoload_with=connection)
        connection.execute(table.insert(), values)
        try:
            with connection.begin_nested():
                connection.execute(table.insert(), {**values, "id": 2, "name": SERVICE["name"].lower()})
        except sa.exc.IntegrityError:
            pass
        else:
            raise AssertionError("Nomes duplicados não devem ser aceitos pelo banco")
        assert connection.execute(sa.select(table.c.name)).scalar_one() == SERVICE["name"]
        with Operations.context(MigrationContext.configure(connection)):
            migration.downgrade()
        assert "catalog_services" not in sa.inspect(connection).get_table_names()
    engine.dispose()
