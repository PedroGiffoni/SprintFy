from datetime import timedelta
from sqlalchemy import or_, select
from .models import CatalogProject, Task, SprintTask
from .services import scoped_tasks, fail


def filter_catalog(query, order_id=None, project_id=None):
    if order_id is not None:
        query = query.where(
            Task.project_id.in_(select(CatalogProject.id).where(CatalogProject.order_id == order_id))
        )
    if project_id is not None:
        query = query.where(Task.project_id == project_id)
    return query


def filtered_tasks(
    db,
    user,
    q="",
    status=None,
    sprint_id=None,
    supplier_id=None,
    starts=None,
    ends=None,
    *,
    order_id=None,
    project_id=None,
    board_cards=False,
):
    if starts and ends and ends < starts:
        fail("Período de filtro inválido.")
    query = (
        select(Task).where(Task.archived.is_(False), Task.board_id == user.active_board_id)
        if board_cards else scoped_tasks(db, user)
    )
    if q:
        query = query.where(Task.title.contains(q, autoescape=True))
    if status is not None:
        query = query.where(Task.status == status)
    if supplier_id is not None:
        query = query.where(Task.supplier_id == supplier_id)
    if sprint_id is not None:
        query = query.where(
            or_(
                Task.sprint_id == sprint_id,
                Task.id.in_(select(SprintTask.task_id).where(SprintTask.sprint_id == sprint_id)),
            )
        )
    if starts:
        query = query.where(Task.created_at >= starts.isoformat())
    if ends:
        query = query.where(Task.created_at < (ends + timedelta(days=1)).isoformat())
    return filter_catalog(query, order_id, project_id)
