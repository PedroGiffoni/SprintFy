from datetime import date
from typing import Literal
from fastapi import APIRouter, Depends, Query, Response
from .db import get_db
from .security import current_user, require
from .monthly_reports import build_monthly_report
from .services import fail
from .reporting import records, resolve_report_board_ids
from .report_filters import catalogue, filter_context, filter_summary


def internal_reports(user=Depends(current_user)):
    if user.role == "supplier":
        fail("Relatórios disponíveis apenas para usuários internos.", 403)


router = APIRouter(
    prefix="/api/v1/reports", tags=["Relatórios"], dependencies=[Depends(internal_reports)]
)


@router.get("/fields")
def report_fields(
    sprint_id: int | None = None,
    order_id: int | None = None,
    user=Depends(current_user),
    db=Depends(get_db),
):
    board_ids = resolve_report_board_ids(db, user, order_id)
    return catalogue(db, user, records(db, user, sprint_id=sprint_id, order_id=order_id, board_ids=board_ids))


@router.get("/preview")
def preview(
    field_filters: str = Query(default="[]", max_length=12000),
    jql: str = Query(default="", max_length=1000),
    status: str | None = None,
    sprint_id: int | None = None,
    supplier_id: int | None = None,
    starts: date | None = None,
    ends: date | None = None,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=25, ge=1, le=100),
    order_id: int | None = None,
    project_id: int | None = None,
    user=Depends(current_user),
    db=Depends(get_db),
):
    board_ids = resolve_report_board_ids(db, user, order_id)
    context = filter_context(db, user, field_filters, sprint_id, board_ids=board_ids)
    rows = records(
        db, user, status, sprint_id, supplier_id, starts, ends, context, jql=jql, order_id=order_id, project_id=project_id, board_ids=board_ids
    )
    keys = [
        "id",
        "title",
        "status",
        "due",
        "estimated_minutes",
        "used_minutes",
        "approval",
        "cost_cents",
    ]
    return {
        "total": len(rows),
        "offset": offset,
        "limit": limit,
        "filters": filter_summary(*context),
        "items": [
            {key: row[key] for key in keys if key in row} for row in rows[offset : offset + limit]
        ],
    }


@router.get("/analysis")
def analysis(
    field_filters: str = Query(default="[]", max_length=12000),
    jql: str = Query(default="", max_length=1000),
    status: str | None = None,
    sprint_id: int | None = None,
    supplier_id: int | None = None,
    starts: date | None = None,
    ends: date | None = None,
    idle_days: int = Query(default=7, ge=1, le=3650),
    min_phase_hours: str | None = Query(default=None, max_length=30),
    overdue_only: bool = False,
    only_reopened: bool = False,
    approval_state: str | None = Query(
        default=None, pattern="^(pending|approved|rejected|resubmitted)$"
    ),
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=25, ge=1, le=100),
    order_id: int | None = None,
    project_id: int | None = None,
    user=Depends(current_user),
    db=Depends(get_db),
):
    from .analytics import report

    result = report(
        db,
        user,
        {
            "field_filters": field_filters,
            "jql": jql,
            "status": status,
            "sprint_id": sprint_id,
            "supplier_id": supplier_id,
            "order_id": order_id,
            "project_id": project_id,
            "starts": starts,
            "ends": ends,
            "min_phase_hours": min_phase_hours,
            "overdue_only": overdue_only,
            "only_reopened": only_reopened,
            "approval_state": approval_state,
        },
        idle_days=idle_days,
    )
    result["items"] = result["items"][offset : offset + limit]
    result.update(offset=offset, limit=limit)
    return result


@router.get("/cards/{identity}")
def card_analysis(
    identity: int, sprint_id: int | None = None, user=Depends(current_user), db=Depends(get_db)
):
    from .analytics import card_detail

    return card_detail(db, user, identity, sprint_id)


@router.get("/monthly/{kind}.html")
def monthly_html(
    kind: Literal["atividades", "tecnico-mensal"],
    month: str = Query(pattern=r"^(19[0-9]{2}|20[0-9]{2})-(0[1-9]|1[0-2])$"),
    financial: bool = False,
    supplier_id: int | None = None,
    sprint_id: int | None = None,
    order_id: int | None = None,
    project_id: int | None = None,
    user=Depends(current_user),
    db=Depends(get_db),
):
    if user.role not in {"admin", "manager"}:
        fail("Relatórios mensais disponíveis apenas para administradores e gestores.", 403)
    if financial:
        if kind != "tecnico-mensal" or user.role not in {"admin", "manager"}:
            fail("Exportação financeira restrita ao relatório técnico mensal.", 403)
        require(user, "view_financial")
        require(user, "export_financial")
    html = build_monthly_report(
        db, user, month, kind, financial, supplier_id=supplier_id, sprint_id=sprint_id,
        order_id=order_id, project_id=project_id,
    )
    return Response(
        html,
        media_type="text/html",
        headers={
            "Content-Disposition": f'attachment; filename="sprintfy-relatorio-{kind}-{month}.html"',
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )
