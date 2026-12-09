from .conftest import REPORT_CARD_FIELDS
from pypdf import PdfReader
from io import BytesIO
from concurrent.futures import ThreadPoolExecutor
from openpyxl import load_workbook

P = "/api/v1"


def create(clients, supplier=1):
    response = clients["admin"].post(
        P + "/tasks",
        json={**REPORT_CARD_FIELDS, "title": "Teste de aceite", "supplier_id": supplier, "estimate_policy": "required"},
    )
    assert response.status_code == 201, response.text
    return response.json()


def get(clients, task, user="admin"):
    return clients[user].get(f"{P}/tasks/{task['id']}").json()


def move(clients, task, status, user="manager", **extra):
    return clients[user].post(
        f"{P}/tasks/{task['id']}/move",
        json={"version": task["version"], "status": status, **extra},
    )


def hours(clients, task, estimated, used):
    return clients["supplier"].put(
        f"{P}/tasks/{task['id']}/hours",
        json={
            "version": task["version"],
            "estimated_minutes": estimated,
            "used_minutes": used,
        },
    )


def review(clients):
    task = create(clients)
    task = move(clients, task, "todo").json()
    task = hours(clients, task, 600, 0).json()
    task = move(clients, task, "production", "supplier").json()
    task = hours(clients, task, 600, 480).json()
    return move(clients, task, "review", "supplier").json()


def decision(clients, task, approved=True, user="manager", reason=""):
    return clients[user].post(
        f"{P}/tasks/{task['id']}/approval",
        json={
            "version": task["version"],
            "hours_version": task["hours_version"],
            "approved": approved,
            "reason": reason,
        },
    )


def test_initial_password_policy_for_new_accounts(clients):
    admin = clients["admin"]
    path = P + "/users"
    for role in ("supplier", "manager"):
        account = {"username": f"novaconta-{role}", "role": role}
        for invalid in ("abc1234", "abcdefgh", "12345678", "abc1234!"):
            assert admin.post(path, json={**account, "password": invalid}).status_code == 422
        assert admin.post(path, json={**account, "password": "abcd1234"}).status_code == 201

    for role in ("admin", "internal"):
        account = {"username": f"novaconta-{role}", "role": role}
        assert admin.post(path, json={**account, "password": "abc1234"}).status_code == 422
        assert admin.post(path, json={**account, "password": "abcd1234"}).status_code == 201


def test_new_accounts_get_role_defaults_without_explicit_grants(clients):
    admin = clients["admin"]
    for role in ("manager", "admin"):
        login = {"username": f"perfil-{role}", "password": "Senha123"}
        response = admin.post(P + "/users", json={**login, "role": role, "board_id": 1})
        assert response.status_code == 201, response.text
        authenticated = clients["other"].post(P + "/auth/login", json=login)
        assert authenticated.status_code == 200, authenticated.text
        account = authenticated.json()
        assert {"approve_hours", "view_financial", "create_tasks"} <= set(account["permissions"])
        assert ("manage_users" in account["permissions"]) == (role == "admin")
        assert account["active_board_id"] == 1
        board_response = clients["other"].get(P + "/boards")
        assert board_response.status_code == 200, board_response.text
        assert 1 in {board["id"] for board in board_response.json()}


def test_admin_can_create_or_activate_professional_access(clients):
    admin = clients["admin"]
    account_path = P + "/users"
    login_path = P + "/auth/login"
    catalogue = {
        "name": "Pessoa de teste", "email": "teste@example.com", "function": "Dev",
        "seniority": "Pleno", "rate_cents": 10000, "active": True,
    }
    for existing in (False, True):
        professional = admin.post(P + "/professionals", json={
            **catalogue, "email": f"teste-{existing}@example.com",
        })
        assert professional.status_code == 201, professional.text
        credentials = {"username": f"novo-profissional-{existing}", "password": "Presente8"}
        access = {"professional_id": professional.json()["id"], "board_id": 1}
        account = admin.post(account_path, json={
            **credentials, "role": "supplier", **({} if existing else access),
        })
        assert account.status_code == 201, account.text
        if existing:
            pending = clients["other"].post(login_path, json=credentials)
            assert pending.status_code == 403
            assert pending.json()["detail"]["code"] == "PROFESSIONAL_ACCESS_DENIED"
            url = f"{account_path}/{account.json()['id']}/professional-access"
            assert clients["manager"].put(url, json=access).status_code == 403
            assert admin.put(url, json={**access, "professional_id": 1}).status_code == 409
            assert admin.put(url, json=access).status_code == 200
            assert admin.put(url, json=access).status_code == 200
        signed_in = clients["other"].post(login_path, json=credentials)
        assert signed_in.status_code == 200, signed_in.text
        assert signed_in.json()["active_board_id"] == 1


def test_professional_kanban_lists_other_cards_without_granting_task_access(clients):
    own = create(clients)
    other = create(clients, supplier=2)
    professional = clients["supplier"]

    ordinary = professional.get(P + "/tasks")
    assert ordinary.status_code == 200, ordinary.text
    assert [row["id"] for row in ordinary.json()] == [own["id"]]

    board = professional.get(P + "/tasks", params={"kanban": True})
    assert board.status_code == 200, board.text
    cards = {row["id"]: row for row in board.json()}
    assert set(cards) == {own["id"], other["id"]}
    assert not cards[own["id"]].get("board_read_only")
    summary = cards[other["id"]]
    assert summary["board_read_only"] is True
    assert summary["title"] == other["title"]
    assert summary["fields"] == []
    assert {"values", "worklog_comment", "approval_reason", "cost_cents"}.isdisjoint(summary)
    assert professional.get(f"{P}/tasks/{other['id']}").status_code == 404
    assert move(clients, other, "todo", "supplier").status_code == 404
    assert professional.get(P + "/tasks", params={
        "kanban": True, "jql": 'comment ~ "privado"',
    }).status_code == 422

    filtered = professional.get(P + "/tasks", params={
        "kanban": True, "jql": f"supplier = {summary['supplier_id']}",
    })
    assert filtered.status_code == 200, filtered.text
    assert [row["id"] for row in filtered.json()] == [other["id"]]

    private_board = clients["admin"].post(P + "/boards", json={"name": "Quadro privado"})
    assert private_board.status_code == 201, private_board.text
    assert professional.get(
        P + "/tasks", params={"kanban": True},
        headers={"X-Board-ID": str(private_board.json()["id"])},
    ).status_code == 403


def test_professional_creates_own_subtask_and_logs_hours_independently(clients):
    professional = clients["supplier"]
    parent = create(clients)
    other_parent = create(clients, supplier=2)
    data = {**REPORT_CARD_FIELDS, "title": "Atividade atômica", "work_type": "subtask", "parent_id": parent["id"]}
    assert professional.get(P + "/catalog").status_code == 200
    assert professional.post(P + "/tasks", json={**data, "supplier_id": 2}).status_code == 403
    assert professional.post(P + "/tasks", json={**data, "assignee_user_id": 1}).status_code == 403
    assert professional.post(P + "/tasks", json={**data, "parent_id": other_parent["id"]}).status_code == 404

    response = professional.post(P + "/tasks", json=data)
    assert response.status_code == 201, response.text
    child = response.json()
    assert child["parent_id"] == parent["id"]
    assert child["supplier_id"] == parent["supplier_id"]

    for status in ("backlog_sprint", "todo", "production"):
        response = move(clients, child, status, "supplier")
        assert response.status_code == 200, response.text
        child = response.json()
    response = hours(clients, child, 0, 45)
    assert response.status_code == 200, response.text
    assert response.json()["used_minutes"] == 45
    assert get(clients, parent)["used_minutes"] == 0


def test_hours_transitions_and_snapshot(clients):
    task = create(clients)
    task = move(clients, task, "backlog_sprint").json()
    task = move(clients, task, "todo").json()
    invalid = move(clients, task, "production", "supplier")
    assert invalid.status_code == 422
    assert "horas previstas" in invalid.text
    assert get(clients, task)["status"] == "todo"
    assert get(clients, task)["version"] == task["version"]
    task = hours(clients, task, 600, 0).json()
    task = move(clients, task, "production", "supplier").json()
    assert move(clients, task, "review", "supplier").status_code == 422
    task = hours(clients, task, 600, 480).json()
    task = move(clients, task, "review", "supplier").json()
    assert clients["admin"].post(P + "/suppliers/1/rates", json={"cents": 15000}).status_code == 201
    assert get(clients, task)["cost_cents"] == 0
    assert decision(clients, task, user="no_grant").status_code == 403
    rejected = decision(clients, task, False, reason="Confira o total").json()
    assert rejected["status"] == "review" and rejected["approval"] == "rejected"
    task = hours(clients, rejected, 600, 480).json()
    assert task["approval"] == "resubmitted"
    approved_response = decision(clients, task)
    assert approved_response.status_code == 200, approved_response.text
    approved = approved_response.json()
    assert approved["cost_cents"] == 96000
    assert decision(clients, task).status_code == 200
    assert move(clients, approved, "done", "supplier").status_code == 403
    invalid_resolution = move(clients, approved, "done", resolution="Won't Fix")
    assert invalid_resolution.status_code == 422
    assert get(clients, approved)["status"] == "review"
    done = move(clients, approved, "done", resolution="Fixed").json()
    assert done["status"] == "done"
    assert done["resolution"] == "Fixed"
    reopened = move(clients, done, "review", reason="CorreÃ§Ã£o autorizada").json()
    assert reopened["cost_cents"] == 0 and reopened["approval"] == "pending"
    assert reopened["resolution"] is None
    assert hours(clients, reopened, 600, 420).status_code == 200


def test_backward_transition_is_allowed_by_default(clients):
    task = create(clients)
    task = move(clients, task, "backlog_sprint").json()
    task = move(clients, task, "todo").json()
    task = hours(clients, task, 600, 0).json()
    task = move(clients, task, "production", "supplier").json()

    returned = move(clients, task, "todo").json()
    assert returned["status"] == "todo"
    history = clients["admin"].get(
        P + "/audit", params={"entity": "task", "identity": task["id"]}
    )
    assert history.status_code == 200
    assert any(
        event.get("action") == "status_changed"
        and event.get("details", {}).get("origin") == "production"
        and event.get("details", {}).get("destination") == "todo"
        for event in history.json()
    )


def test_horizontal_financial_exports_and_csrf(clients):
    task = create(clients)
    other = create(clients, 2)
    payload = clients["supplier"].get(P + "/tasks").json()
    assert [row["id"] for row in payload] == [task["id"]]
    assert "rate_cents" not in str(payload) and "cost_cents" not in str(payload)
    assert clients["supplier"].get(f"{P}/tasks/{other['id']}").status_code == 404
    assert clients["supplier"].get(P + "/suppliers/1/rates").status_code == 403
    assert clients["supplier"].get(P + "/exports/xlsx?financial=true").status_code == 403
    assert "cost" not in clients["supplier"].get(P + "/dashboard").text
    response = clients["supplier"].get(P + "/exports/xlsx")
    assert response.status_code == 403
    client = clients["admin"]
    token = client.headers.pop("X-CSRF-Token")
    assert client.post(P + "/tasks", json={**REPORT_CARD_FIELDS, "title": "CSRF"}).status_code == 403
    client.headers["X-CSRF-Token"] = token
    assert (
        clients["manager"]
        .put(
            f"{P}/tasks/{task['id']}/hours",
            json={
                "version": task["version"],
                "estimated_minutes": 60,
                "used_minutes": 0,
            },
        )
        .status_code
        == 403
    )


def test_sprint_close_preserves_history_and_uniqueness(clients):
    admin = clients["admin"]
    task = create(clients)
    ids = [
        admin.post(
            P + "/sprints",
            json={
                "name": name,
                "objective": "Aceite",
                "starts": "2026-01-01",
                "ends": "2026-01-15",
            },
        ).json()["id"]
        for name in ["A", "B"]
    ]
    included = admin.post(
        f"{P}/sprints/{ids[0]}/tasks",
        json={"version": 1, "task_id": task["id"], "task_version": task["version"]},
    )
    assert included.status_code == 200, included.text
    task = included.json()
    assert (
        admin.post(
            f"{P}/sprints/{ids[1]}/tasks",
            json={"version": 1, "task_id": task["id"], "task_version": task["version"]},
        ).status_code
        == 409
    )
    assert (
        admin.post(
            f"{P}/sprints/{ids[0]}/action", json={"version": 2, "action": "start"}
        ).status_code
        == 200
    )
    assert (
        admin.post(
            f"{P}/sprints/{ids[0]}/action", json={"version": 3, "action": "close"}
        ).status_code
        == 200
    )
    returned = get(clients, task)
    assert returned["sprint_id"] is None and returned["status"] == "backlog"
    assert "returned_to_backlog" in admin.get(f"{P}/audit?entity=task&identity={task['id']}").text


def test_card_schema_preserves_values_and_native_rules(clients):
    task = create(clients)
    field = {
        "id": "evidence",
        "label": "EvidÃªncia",
        "type": "short_text",
        "required_for": ["production"],
    }
    response = clients["admin"].put(
        f"{P}/tasks/{task['id']}/schema",
        json={
            "version": task["version"],
            "fields": [field],
            "values": {"evidence": "Documento"},
        },
    )
    assert response.status_code == 200, response.text
    task = response.json()
    assert (
        clients["admin"]
        .put(
            f"{P}/tasks/{task['id']}/schema",
            json={"version": task["version"], "fields": [], "values": {}},
        )
        .status_code
        == 422
    )
    task = move(clients, task, "todo").json()
    task = move(clients, task, "production").json()
    assert task["estimated_minutes"] == 0
    assert move(clients, task, "review").status_code == 422


def test_stale_drag_and_concurrent_approval(clients):
    task = create(clients)
    assert move(clients, task, "todo").status_code == 200
    assert move(clients, task, "todo").status_code == 409
    task = review(clients)
    with ThreadPoolExecutor(max_workers=2) as executor:
        results = list(executor.map(lambda _: decision(clients, task).status_code, range(2)))
    assert all(result in {200, 409} for result in results), results
    assert 200 in results
    assert get(clients, task)["cost_cents"] == 96000


def test_exports_filters_and_financial_scope(clients):
    task = review(clients)
    task = decision(clients, task).json()
    create(clients, 2)
    admin = clients["admin"]
    xlsx = admin.get(P + "/exports/xlsx?financial=true&supplier_id=1&status=review")
    sheet = load_workbook(BytesIO(xlsx.content)).active
    assert sheet.max_row == 2 and sheet.cell(2, 6).value == 96000
    pdf = admin.get(P + "/exports/pdf?financial=true&supplier_id=1")
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")
    assert clients["no_grant"].get(P + "/exports/xlsx").status_code == 403


def test_pdf_content_respects_financial_permission(clients):
    task = review(clients)
    decision(clients, task)
    financial = clients["admin"].get(P + "/exports/pdf?financial=true")
    text = " ".join(page.extract_text() for page in PdfReader(BytesIO(financial.content)).pages)
    assert "96000" in text and "Custo aprovado" in text
    operational = clients["manager"].get(P + "/exports/pdf")
    text = " ".join(page.extract_text() for page in PdfReader(BytesIO(operational.content)).pages)
    assert "96000" not in text and "Custo aprovado" not in text and "centavos/hora" not in text


def test_estimate_absent_optional_and_required_are_per_card(clients):
    for policy in ["absent", "optional", "required"]:
        response = clients["admin"].post(
            P + "/tasks",
            json={
                **REPORT_CARD_FIELDS,
                "title": "Estimativa " + policy,
                "supplier_id": 1,
                "estimate_policy": policy,
            },
        )
        assert response.status_code == 201, response.text
        task = response.json()
        assert len(task["fields"]) == (0 if policy == "absent" else 1)
        task = move(clients, task, "todo").json()
        result = move(clients, task, "production", "supplier")
        if policy == "required":
            assert result.status_code == 422
            assert get(clients, task)["status"] == "todo"
            # Only an authorized creator can change the field requirement.
            assert (
                clients["supplier"]
                .put(
                    f"{P}/tasks/{task['id']}/schema",
                    json={
                        "version": task["version"],
                        "fields": [],
                    },
                )
                .status_code
                == 403
            )
            fields = task["fields"]
            fields[0]["required_for"] = []
            task = (
                clients["admin"]
                .put(
                    f"{P}/tasks/{task['id']}/schema",
                    json={
                        "version": task["version"],
                        "fields": fields,
                    },
                )
                .json()
            )
            result = move(clients, task, "production", "supplier")
        assert result.status_code == 200, result.text
        task = result.json()
        assert task["estimated_minutes"] == 0
        assert move(clients, task, "review", "supplier").status_code == 422
        result = hours(clients, task, 0, 480)
        assert result.status_code == 200, result.text
        task = move(clients, result.json(), "review", "supplier").json()
        assert decision(clients, task).json()["cost_cents"] == 96000


def test_default_card_has_no_estimate_field(clients):
    response = clients["admin"].post(P + "/tasks", json={**REPORT_CARD_FIELDS, "title": "Sem estimativa", "supplier_id": 1})
    assert response.status_code == 201
    assert response.json()["fields"] == []


def test_monthly_html_uses_approved_cards_and_frozen_rates(clients):
    import json
    import re
    from app.settings import local_today

    admin = clients["admin"]
    task = review(clients)
    assert admin.post(P + "/suppliers/1/rates", json={"cents": 15000}).status_code == 201
    assert decision(clients, task).status_code == 200
    pending = review(clients)
    month = local_today().strftime("%Y-%m")
    params = {"month": month}
    activity_url = P + "/reports/monthly/atividades.html"
    technical_url = P + "/reports/monthly/tecnico-mensal.html"

    def data(response):
        assert response.status_code == 200, response.text[:300]
        assert response.headers["Content-Disposition"].startswith("attachment;")
        return json.loads(re.search(r'<script type="application/json" id="dados">(.*?)</script>', response.text, re.S)[1])

    assert data(admin.get(activity_url, params=params))["ativs"] == []
    completed = move(clients, get(clients, task), "done", resolution="Fixed")
    assert completed.status_code == 200, completed.text
    activities = data(admin.get(activity_url, params=params))
    assert activities["kind"] == "atividades"
    assert [row["id"] for row in activities["ativs"]] == [f"card-{task['id']}"]
    row = activities["ativs"][0]
    assert row["minutes"] == 480 and "costCents" not in row and "rateCents" not in row
    assert (row["os"], row["projeto"], row["cat"]) == ("OS 01", "Projeto de teste", REPORT_CARD_FIELDS["report_service"])
    assert f"card-{pending['id']}" not in [item["id"] for item in activities["ativs"]]
    technical = data(admin.get(technical_url, params={**params, "financial": "true"}))
    assert technical["ativs"][0]["rateCents"] == 12000
    assert technical["ativs"][0]["costCents"] == 96000
    catalogue = admin.get(P + "/catalog").json()
    order_id = catalogue["orders"][0]["id"]
    project_id = catalogue["projects"][0]["id"]
    selected = {**params, "order_id": order_id, "project_id": project_id, "supplier_id": 1}
    for url in (activity_url, technical_url):
        filtered = data(admin.get(url, params=selected))
        assert [row["id"] for row in filtered["ativs"]] == [f"card-{task['id']}"]
        assert filtered["projetos"] == [{"nome": "Projeto de teste", "os": "OS 01"}]
        assert data(admin.get(url, params={**selected, "project_id": 999999}))["ativs"] == []
        assert data(admin.get(url, params={**selected, "supplier_id": 999999}))["ativs"] == []
    assert data(admin.get(technical_url, params=params))["financial"] is False
    assert admin.get(activity_url, params={**params, "financial": "true"}).status_code == 403
    assert clients["supplier"].get(activity_url, params=params).status_code == 403
    assert clients["no_grant"].get(activity_url, params=params).status_code == 200
    assert clients["no_grant"].get(technical_url, params={**params, "financial": "true"}).status_code == 403
    assert data(admin.get(activity_url, params={"month": "2000-01"}))["ativs"] == []
    current = completed.json()
    path = f"{P}/tasks/{task['id']}?expected_version={current['version']}"
    assert clients["manager"].delete(path).status_code == 403
    assert admin.delete(path).status_code == 200
    assert admin.get(f"{P}/tasks/{task['id']}").status_code == 404
    archived = data(admin.get(technical_url, params={**params, "financial": "true"}))
    assert archived["ativs"][0]["costCents"] == 96000
    other = admin.post(P + "/boards", json={"name": "Outro quadro do relatório"})
    assert other.status_code == 201
    assert data(admin.get(activity_url, params=params, headers={"X-Board-ID": str(other.json()["id"])}))["ativs"] == []


def test_card_requires_monthly_reporting_fields(clients):
    admin = clients["admin"]
    for field in (*REPORT_CARD_FIELDS, "supplier_id"):
        payload = {**REPORT_CARD_FIELDS, "title": "Card completo", "supplier_id": 1}
        payload.pop(field)
        response = admin.post(P + "/tasks", json=payload)
        assert response.status_code == 422
        assert f"body.{field}" in response.json()["detail"]["fields"]


def test_card_creation_uses_only_an_explicit_eligible_sprint_in_its_board(clients):
    admin, professional = clients["admin"], clients["supplier"]
    payload = {**REPORT_CARD_FIELDS, "title": "Nova demanda", "supplier_id": 1}

    def create_sprint(name, state="planned", board_id=1):
        headers = {"X-Board-ID": str(board_id)}
        created = admin.post(P + "/sprints", headers=headers, json={
            "name": name, "objective": "Vincular cards do quadro", "starts": "2026-10-01", "ends": "2026-10-10",
        })
        assert created.status_code == 201, created.text
        identity = created.json()["id"]
        actions = {"planned": (), "active": ("start",), "closed": ("start", "close")}
        for action in actions[state]:
            row = next(sprint for sprint in admin.get(P + "/sprints", headers=headers).json() if sprint["id"] == identity)
            response = admin.post(f"{P}/sprints/{identity}/action", headers=headers, json={
                "action": action, "version": row["version"],
            })
            assert response.status_code == 200, response.text
        return identity

    active = create_sprint("Sprint ativa", "active")
    planned = create_sprint("Sprint planejada")
    closed = create_sprint("Sprint encerrada", "closed")
    board = admin.post(P + "/boards", json={"name": "Quadro separado"})
    assert board.status_code == 201, board.text
    foreign = create_sprint("Sprint do outro quadro", "active", board.json()["id"])

    options = professional.get(P + "/sprints/creation-options")
    assert options.status_code == 200, options.text
    assert {row["id"] for row in options.json()} == {active, planned}

    backlog = professional.post(P + "/tasks", json=payload)
    assert backlog.status_code == 201, backlog.text
    assert backlog.json()["sprint_id"] is None
    assert backlog.json()["status"] == "backlog"

    for client, sprint_id in ((professional, active), (admin, planned)):
        result = client.post(P + "/tasks", json={**payload, "sprint_id": sprint_id})
        assert result.status_code == 201, result.text
        assert result.json()["sprint_id"] == sprint_id
        assert result.json()["status"] == "backlog_sprint"
        report = admin.get(f"{P}/reports/agile/{sprint_id}")
        assert report.status_code == 200, report.text
        assert report.json()["summary"]["committed_cards"] == 1
        assert [row["task_id"] for row in report.json()["issues"]["not_completed"]] == [result.json()["id"]]

    for sprint_id in (closed, foreign):
        assert professional.post(P + "/tasks", json={**payload, "sprint_id": sprint_id}).status_code == 422
