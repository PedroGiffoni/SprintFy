from contextlib import contextmanager

from app.db import get_db
from app.main import app
from app.models import Board, BoardMember, KanbanColumn
from .conftest import REPORT_CARD_FIELDS


PNG = b"\x89PNG\r\n\x1a\n" + b"attachment-test"


def create_card(clients, role="admin", supplier=1, board=1, **extra):
    payload = {
        **REPORT_CARD_FIELDS,
        "title": "Card de auditoria",
        "description": "Descrição inicial de auditoria",
        "supplier_id": supplier,
        **extra,
    }
    res = clients[role].post("/api/v1/tasks", headers={"X-Board-ID": str(board)}, json=payload)
    return res


def move_to_done(clients, task_id, version, supplier_id=1):
    with contextmanager(app.dependency_overrides[get_db])() as db:
        db.add(
            KanbanColumn(
                board_id=1,
                key="backlog_sprint",
                title="Backlog Sprint",
                is_system=True,
                category="todo",
                workflow_order=50,
                view_order=10,
            )
        )
        db.commit()
    sprint_res = clients["admin"].post(
        "/api/v1/sprints",
        json={"name": "Sprint Audit", "starts": "2026-01-01", "ends": "2026-01-15", "color": "#0284c7"},
    )
    assert sprint_res.status_code == 201, sprint_res.text
    sid = sprint_res.json()["id"]
    # Advance step-by-step: backlog -> backlog_sprint -> todo -> production -> review -> done
    s_bs = clients["admin"].post(
        f"/api/v1/tasks/{task_id}/move",
        json={"version": version, "status": "backlog_sprint", "priority": 3, "sprint_ids": [sid], "sprint_id": sid},
    )
    assert s_bs.status_code == 200, s_bs.text
    s_todo = clients["admin"].post(
        f"/api/v1/tasks/{task_id}/move",
        json={"version": s_bs.json()["version"], "status": "todo", "priority": 3},
    )
    assert s_todo.status_code == 200, s_todo.text
    moved = clients["admin"].post(
        f"/api/v1/tasks/{task_id}/move",
        json={"version": s_todo.json()["version"], "status": "production", "priority": 3},
    )
    assert moved.status_code == 200, moved.text
    hours = clients["supplier"].put(
        f"/api/v1/tasks/{task_id}/hours",
        json={"version": moved.json()["version"], "estimated_minutes": 60, "used_minutes": 60, "comment": "Feito"},
    )
    assert hours.status_code == 200, hours.text
    rev = clients["admin"].post(
        f"/api/v1/tasks/{task_id}/move",
        json={"version": hours.json()["version"], "status": "review", "priority": 3},
    )
    assert rev.status_code == 200, rev.text
    appr = clients["admin"].post(
        f"/api/v1/tasks/{task_id}/approval",
        json={
            "version": rev.json()["version"],
            "hours_version": rev.json()["hours_version"],
            "approved": True,
            "reason": "",
        },
    )
    assert appr.status_code == 200, appr.text
    done = clients["admin"].post(
        f"/api/v1/tasks/{task_id}/move",
        json={"version": appr.json()["version"], "status": "done", "priority": 3, "resolution": "Done"},
    )
    assert done.status_code == 200, done.text
    return done.json()


def test_supplier_can_edit_planned_start_even_when_overdue_but_cannot_change_due(clients):
    created = create_card(clients, due="2020-01-10")
    assert created.status_code == 201, created.text
    task = created.json()

    # Supplier updates planned_start even while overdue
    res = clients["supplier"].put(
        f'/api/v1/tasks/{task["id"]}/schedule',
        json={"version": task["version"], "planned_start": "2020-01-05", "due": "2020-01-10"},
    )
    assert res.status_code == 200, res.text
    updated = res.json()
    assert updated["planned_start"] == "2020-01-05"

    # List endpoint also returns planned_start so column cards expose it
    board_rows = {row["id"]: row for row in clients["admin"].get("/api/v1/tasks").json()}
    assert board_rows[task["id"]]["planned_start"] == "2020-01-05"

    # Supplier cannot alter due
    blocked_due = clients["supplier"].put(
        f'/api/v1/tasks/{task["id"]}/schedule',
        json={"version": updated["version"], "planned_start": "2020-01-06", "due": "2020-01-12"},
    )
    assert blocked_due.status_code == 403

    # Other supplier cannot edit someone else's planned_start
    other_attempt = clients["other"].put(
        f'/api/v1/tasks/{task["id"]}/schedule',
        json={"version": updated["version"], "planned_start": "2020-01-06", "due": "2020-01-10"},
    )
    assert other_attempt.status_code in (403, 404)


def test_tasks_parent_id_filter(clients):
    parent = create_card(clients, title="Card Pai", work_type="task")
    assert parent.status_code == 201
    parent_id = parent.json()["id"]

    child1 = create_card(clients, title="Sub 1", work_type="subtask", parent_id=parent_id)
    child2 = create_card(clients, title="Sub 2", work_type="subtask", parent_id=parent_id)
    unrelated = create_card(clients, title="Outro card", work_type="task")
    assert child1.status_code == 201 and child2.status_code == 201 and unrelated.status_code == 201

    subtasks = clients["admin"].get(f"/api/v1/tasks?parent_id={parent_id}").json()
    assert {item["id"] for item in subtasks} == {child1.json()["id"], child2.json()["id"]}


def test_attachment_multi_board_download_and_delete(clients):
    with contextmanager(app.dependency_overrides[get_db])() as db:
        db.add(Board(id=2, name="Quadro Secundário", order_code="OS 01", author_id=1))
        db.flush()
        db.add_all([BoardMember(board_id=2, user_id=2, granted_by=1), BoardMember(board_id=2, user_id=4, granted_by=1)])
        db.commit()

    created = create_card(clients, board=2)
    assert created.status_code == 201
    task_id = created.json()["id"]

    upload_res = clients["supplier"].post(
        f"/api/v1/tasks/{task_id}/attachments",
        headers={"X-Board-ID": "2"},
        files={"file": ("evidencia.png", PNG, "image/png")},
    )
    assert upload_res.status_code == 201, upload_res.text
    att_id = upload_res.json()["id"]

    # Download without X-Board-ID must still work for board members and deny non-members
    for role in ("admin", "manager", "supplier"):
        dl = clients[role].get(f"/api/v1/attachments/{att_id}")
        assert dl.status_code == 200, (role, dl.text)
        assert dl.content == PNG
    assert clients["no_grant"].get(f"/api/v1/attachments/{att_id}").status_code == 404
    assert clients["other"].get(f"/api/v1/attachments/{att_id}").status_code == 404

    deleted = clients["supplier"].delete(
        f"/api/v1/tasks/{task_id}/attachments/{att_id}",
        headers={"X-Board-ID": "2"},
    )
    assert deleted.status_code == 200, deleted.text
    assert clients["admin"].get(f"/api/v1/attachments/{att_id}").status_code == 404


def test_create_task_security_and_custom_column(clients):
    # Supplier cannot create a card assigned to another supplier
    forbidden = create_card(clients, role="supplier", supplier=2)
    assert forbidden.status_code == 403

    # Cannot create card directly in review or done
    assert create_card(clients, status="review").status_code == 422
    assert create_card(clients, status="done").status_code == 422

    # Custom column creation preserves origin status across moves
    col_res = clients["admin"].post("/api/v1/board/columns", json={"title": "Triagem"})
    assert col_res.status_code == 201, col_res.text
    col_key = col_res.json()["key"]

    custom_card = create_card(clients, status=col_key)
    assert custom_card.status_code == 201, custom_card.text
    card = custom_card.json()
    assert card["status"] == col_key

    # Moving to backlog and back to custom column succeeds
    b_res = clients["admin"].post(
        f'/api/v1/tasks/{card["id"]}/move',
        json={"version": card["version"], "status": "backlog", "priority": 3},
    )
    assert b_res.status_code == 200, b_res.text
    back_res = clients["admin"].post(
        f'/api/v1/tasks/{card["id"]}/move',
        json={"version": b_res.json()["version"], "status": col_key, "priority": 3},
    )
    assert back_res.status_code == 200, back_res.text


def test_done_card_blocks_archive_and_comments(clients):
    created = create_card(clients)
    assert created.status_code == 201
    done_card = move_to_done(clients, created.json()["id"], created.json()["version"])

    # Cannot archive done card
    arch = clients["admin"].delete(f'/api/v1/tasks/{done_card["id"]}?expected_version={done_card["version"]}')
    assert arch.status_code == 409

    # Cannot comment on done card
    comment = clients["supplier"].post(
        f'/api/v1/tasks/{done_card["id"]}/comments',
        json={"body": "Comentário pós-conclusão"},
    )
    assert comment.status_code == 409

    # Cannot edit planned_start on done card
    sched = clients["admin"].put(
        f'/api/v1/tasks/{done_card["id"]}/schedule',
        json={"version": done_card["version"], "planned_start": "2026-01-02", "due": None},
    )
    assert sched.status_code == 409


def test_audit_endpoint_entity_permissions(clients):
    assert clients["admin"].get("/api/v1/audit?entity=invalid_entity&identity=1").status_code in (400, 422)
    assert clients["manager"].get("/api/v1/audit?entity=user&identity=1").status_code == 403
    assert clients["admin"].get("/api/v1/audit?entity=user&identity=1").status_code == 200


def test_comment_author_photo_across_boards(clients):
    with contextmanager(app.dependency_overrides[get_db])() as db:
        db.add(Board(id=2, name="Quadro Chat", order_code="OS 01", author_id=1))
        db.flush()
        db.add_all([BoardMember(board_id=2, user_id=2, granted_by=1), BoardMember(board_id=2, user_id=4, granted_by=1)])
        db.commit()

    photo_res = clients["supplier"].put(
        "/api/v1/me/profile/photo",
        content=PNG,
        headers={"Content-Type": "image/png"},
    )
    assert photo_res.status_code == 200, photo_res.text

    created = create_card(clients, board=2)
    assert created.status_code == 201
    task_id = created.json()["id"]

    msg = clients["supplier"].post(
        f"/api/v1/tasks/{task_id}/comments",
        headers={"X-Board-ID": "2"},
        json={"body": "Mensagem com foto do autor"},
    )
    assert msg.status_code == 201

    list_res = clients["manager"].get(
        f"/api/v1/tasks/{task_id}/comments",
        headers={"X-Board-ID": "2"},
    )
    assert list_res.status_code == 200
    items = list_res.json()
    assert len(items) == 1
    assert items[0]["author_photo_url"].startswith(f"/api/v1/tasks/{task_id}/comments/{items[0]['id']}/author-photo")

    photo_url = items[0]["author_photo_url"]
    # Photo URL works without X-Board-ID for authorized users and returns 404 for unauthorized
    for role in ("admin", "manager", "supplier"):
        dl = clients[role].get(photo_url)
        assert dl.status_code == 200, (role, dl.text)
        assert dl.content == PNG
    assert clients["no_grant"].get(photo_url).status_code == 404
    assert clients["other"].get(photo_url).status_code == 404
