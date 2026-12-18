def test_sprint_color_create_edit_and_validation(clients):
    client = clients["admin"]
    payload = {"name": "Sprint colorida", "starts": "2026-12-14", "ends": "2026-12-28", "color": "#9933FF"}
    response = client.post("/api/v1/sprints", json=payload)
    assert response.status_code == 201, response.text
    identity = response.json()["id"]
    row = next(item for item in client.get("/api/v1/sprints").json() if item["id"] == identity)
    assert row["color"] == "#9933FF"
    changed = client.put(f"/api/v1/sprints/{identity}?expected_version={row['version']}", json={**payload, "color": "#22AA44"})
    assert changed.status_code == 200, changed.text
    row = next(item for item in client.get("/api/v1/sprints").json() if item["id"] == identity)
    assert row["color"] == "#22AA44"
    assert any(item["color"] == "#22AA44" for item in client.get("/api/v1/sprints/creation-options").json() if item["id"] == identity)
    assert client.post("/api/v1/sprints", json={**payload, "color": "red"}).status_code == 422
    assert client.put(f"/api/v1/sprints/{identity}?expected_version={row['version']}", json={**payload, "color": "#123"}).status_code == 422


def test_sprint_default_color(clients):
    client = clients["admin"]
    response = client.post("/api/v1/sprints", json={"name": "Sprint padrão", "starts": "2026-12-14", "ends": "2026-12-28"})
    assert response.status_code == 201, response.text
    row = next(item for item in client.get("/api/v1/sprints").json() if item["id"] == response.json()["id"])
    assert row["color"] == "#005EB8"


def test_sprint_color_migration_backfills_existing_rows():
    import importlib.util
    from pathlib import Path
    import sqlalchemy as sa
    from alembic.migration import MigrationContext
    from alembic.operations import Operations

    path = Path(__file__).parents[1] / "migrations" / "versions" / "0058_sprint_color.py"
    spec = importlib.util.spec_from_file_location("sprint_color_migration", path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    engine = sa.create_engine("sqlite:///:memory:")
    with engine.begin() as connection:
        connection.execute(sa.text("CREATE TABLE sprints (id INTEGER PRIMARY KEY, name TEXT)"))
        connection.execute(sa.text("INSERT INTO sprints (id, name) VALUES (1, 'Legada')"))
        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade()
        assert connection.execute(sa.text("SELECT color FROM sprints WHERE id=1")).scalar_one() == "#005EB8"
        with Operations.context(MigrationContext.configure(connection)):
            migration.downgrade()
        assert "color" not in {column["name"] for column in sa.inspect(connection).get_columns("sprints")}
    engine.dispose()
