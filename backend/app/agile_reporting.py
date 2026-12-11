"""Derived Agile charts built only from sprint membership and immutable audit events."""

from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from statistics import median

from sqlalchemy import and_, func, or_, select

from .models import Audit, KanbanColumn, Sprint, SprintTask, Supplier, Task
from .services import fail, sprint_matches_label


def _chart_breakdowns(db, links, tasks, sprint_pairs_by_sprint):
    cols = list(db.scalars(select(KanbanColumn).execution_options(skip_board_scope=True)))
    col_title_by_board = {(col.board_id, col.key): col.title for col in cols}
    col_title_fallback = {
        "backlog": "Backlog",
        "backlog_sprint": "Backlog Sprint",
        "todo": "A fazer",
        "in_progress": "Fazendo",
        "doing": "Fazendo",
        "review": "Em revisão",
        "approval": "Aguardando aprovação",
        "production": "Em produção",
        "done": "Concluído",
    }
    col_order = {}
    for col in cols:
        col_title_fallback.setdefault(col.key, col.title)
        col_order.setdefault(col.key, col.view_order)

    suppliers_by_id = {s.id: s.name for s in db.scalars(select(Supplier))}

    status_acc = {}
    supplier_acc = {}
    for link in links:
        task = tasks.get(link.task_id)
        if not task:
            continue
        status_key = link.final_status or task.status or "backlog"
        status_label = (
            col_title_by_board.get((task.board_id, status_key))
            or col_title_fallback.get(status_key)
            or status_key
        )
        minutes = _used_minutes(task, link.snapshot)
        st_entry = status_acc.setdefault(
            status_key, {"key": status_key, "label": status_label, "count": 0, "minutes": 0}
        )
        st_entry["count"] += 1
        st_entry["minutes"] += minutes

        supplier_name = suppliers_by_id.get(task.supplier_id) if task.supplier_id else None
        supplier_label = supplier_name or "Não atribuído"
        sup_entry = supplier_acc.setdefault(
            supplier_label,
            {
                "name": supplier_label,
                "total": 0,
                "completed": 0,
                "open": 0,
                "minutes": 0,
                "completed_minutes": 0,
            },
        )
        sup_entry["total"] += 1
        sup_entry["minutes"] += minutes
        if status_key == "done":
            sup_entry["completed"] += 1
            sup_entry["completed_minutes"] += minutes
        else:
            sup_entry["open"] += 1

    by_status = [
        {
            "key": entry["key"],
            "label": entry["label"],
            "count": entry["count"],
            "hours": round(entry["minutes"] / 60, 2),
        }
        for entry in sorted(
            status_acc.values(), key=lambda item: (col_order.get(item["key"], 99), item["label"])
        )
    ]
    by_supplier = [
        {
            "name": entry["name"],
            "total": entry["total"],
            "completed": entry["completed"],
            "open": entry["open"],
            "hours": round(entry["minutes"] / 60, 2),
            "completed_hours": round(entry["completed_minutes"] / 60, 2),
        }
        for entry in sorted(
            supplier_acc.values(),
            key=lambda item: (-item["total"], -item["minutes"], item["name"]),
        )
    ]
    by_sprint = []
    for sp, pairs in sprint_pairs_by_sprint:
        unique_pairs = {}
        for lnk, t in pairs:
            unique_pairs.setdefault(t.id, (lnk, t))
        dedup_pairs = list(unique_pairs.values())
        if not dedup_pairs:
            continue
        planned_minutes = sum(_task_minutes(t, lnk.snapshot) for lnk, t in dedup_pairs)
        used_minutes = sum(_used_minutes(t, lnk.snapshot) for lnk, t in dedup_pairs)
        completed_count = sum(
            1 for lnk, t in dedup_pairs if (lnk.final_status or t.status) == "done"
        )
        done_minutes = sum(
            _task_minutes(t, lnk.snapshot)
            for lnk, t in dedup_pairs
            if (lnk.final_status or t.status) == "done"
        )
        done_used_minutes = sum(
            _used_minutes(t, lnk.snapshot)
            for lnk, t in dedup_pairs
            if (lnk.final_status or t.status) == "done"
        )
        total_count = len(dedup_pairs)
        by_sprint.append(
            {
                "sprint_id": sp.id,
                "sprint": sp.name,
                "starts": sp.starts,
                "ends": sp.ends,
                "total": total_count,
                "completed": completed_count,
                "open": total_count - completed_count,
                "planned_hours": round(planned_minutes / 60, 2),
                "completed_hours": round(done_minutes / 60, 2),
                "used_hours": round(used_minutes / 60, 2),
                "completed_used_hours": round(done_used_minutes / 60, 2),
            }
        )
    return by_status, by_supplier, by_sprint


def _instant(value):
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except (TypeError, ValueError):
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def _status_at(task, events, boundary):
    status = "backlog"
    created = _instant(task.created_at)
    if created and created > boundary:
        return None
    status_events = [
        event for event in events if (event.details or {}).get("destination") is not None
    ]
    if not status_events:
        return task.status
    for event in status_events:
        happened = _instant(event.created_at)
        if happened and happened <= boundary:
            status = (event.details or {}).get("destination", status)
    return status


def _task_minutes(task, snapshot=None):
    snap = snapshot or {}
    est = snap.get("estimated_minutes")
    if est is not None and est > 0:
        return int(est)
    if task is not None:
        if getattr(task, "estimated_minutes", 0) > 0:
            return int(task.estimated_minutes)
        if getattr(task, "used_minutes", 0) > 0:
            return int(task.used_minutes)
    return 0


def _used_minutes(task, snapshot=None):
    if task is not None and getattr(task, "used_minutes", 0) > 0:
        return int(task.used_minutes)
    snap = snapshot or {}
    used = snap.get("used_minutes")
    if used is not None and used > 0:
        return int(used)
    return 0


def _percentile(values, fraction):
    ordered = sorted(values)
    if not ordered:
        return None
    position = (len(ordered) - 1) * fraction
    lower = int(position)
    upper = min(lower + 1, len(ordered) - 1)
    weight = position - lower
    return ordered[lower] * (1 - weight) + ordered[upper] * weight


def _forecast(remaining_hours, completed_hours_by_sprint):
    history = completed_hours_by_sprint[-6:]
    median_velocity = median(history) if history else None
    lower_velocity = _percentile(history, 0.25)
    upper_velocity = _percentile(history, 0.75)
    ready = remaining_hours == 0 or (
        len(history) >= 3 and lower_velocity is not None and lower_velocity > 0
    )
    if remaining_hours == 0:
        expected = minimum = maximum = 0.0
    elif ready:
        expected = remaining_hours / median_velocity if median_velocity else None
        minimum = remaining_hours / upper_velocity if upper_velocity else None
        maximum = remaining_hours / lower_velocity if lower_velocity else None
    else:
        expected = minimum = maximum = None
    return {
        "status": "no_remaining_work" if remaining_hours == 0 else "ready" if ready else "insufficient_history" if len(history) < 3 else "zero_lower_velocity",
        "history_sprints": len(history),
        "remaining_planned_hours": round(remaining_hours, 2),
        "median_completed_hours_per_sprint": round(median_velocity, 2) if median_velocity is not None else None,
        "p25_completed_hours_per_sprint": round(lower_velocity, 2) if lower_velocity is not None else None,
        "p75_completed_hours_per_sprint": round(upper_velocity, 2) if upper_velocity is not None else None,
        "expected_sprints": round(expected, 2) if expected is not None else None,
        "minimum_sprints": round(minimum, 2) if minimum is not None else None,
        "maximum_sprints": round(maximum, 2) if maximum is not None else None,
        "method": "Mediana e percentis 25/75 das horas concluídas por sprint nas até seis sprints anteriores.",
    }


def sprint_agile_report(
    db,
    identity,
    jql="",
    *,
    cycle_start_status="production",
    cycle_end_status="done",
    allow_configuration_history=True,
    actor_user_id=None,
    actor_role=None,
    board_ids=None,
    order_board_ids=None,
    order_project_ids=None,
    order_code=None,
    starts=None,
    ends=None,
):
    if cycle_start_status == cycle_end_status:
        fail("As etapas inicial e final do ciclo devem ser diferentes.")
    sprint = db.scalar(
        select(Sprint).execution_options(skip_board_scope=True).where(Sprint.id == identity)
    )
    if not sprint or sprint.archived:
        fail("Sprint não encontrada.", 404)

    def _scope_task_query(stmt):
        if board_ids is not None:
            stmt = stmt.execution_options(skip_board_scope=True)
            if not board_ids:
                return stmt.where(Task.id == -1)
            stmt = stmt.where(Task.board_id.in_(board_ids))
        if order_code:
            order_predicates = [func.lower(Task.report_os) == order_code.strip().lower()]
            if order_board_ids:
                order_predicates.append(Task.board_id.in_(order_board_ids))
            if order_project_ids:
                order_predicates.append(Task.project_id.in_(order_project_ids))
            stmt = stmt.where(or_(*order_predicates))
        if starts:
            stmt = stmt.where(Task.created_at >= starts.isoformat())
        if ends:
            stmt = stmt.where(Task.created_at < (ends + timedelta(days=1)).isoformat())
        return stmt

    links = list(db.scalars(select(SprintTask).where(SprintTask.sprint_id == identity)))
    link_by_task_id = {link.task_id: link for link in links}
    direct_tasks = list(
        db.scalars(
            _scope_task_query(select(Task).where(Task.archived.is_(False)))
        )
    )
    for dt in direct_tasks:
        dt_sprint_ids = [int(sid) for sid in (dt.sprint_ids or []) if sid]
        label_matched = any(
            isinstance(lbl, dict) and sprint_matches_label(sprint.name, lbl.get("text"))
            for lbl in (dt.labels or [])
        )
        if dt.sprint_id != identity and identity not in dt_sprint_ids and not label_matched:
            continue
        if dt.id not in link_by_task_id:
            synthetic = SprintTask(task_id=dt.id, sprint_id=identity, active_key=None, final_status=None, snapshot={})
            links.append(synthetic)
            link_by_task_id[dt.id] = synthetic
    task_ids = [link.task_id for link in links]
    if jql.strip():
        from .query_language import apply_query

        matched_ids = set(
            db.scalars(
                apply_query(
                    _scope_task_query(select(Task.id)),
                    jql,
                    allow_configuration_history=allow_configuration_history,
                    actor_user_id=actor_user_id,
                    actor_role=actor_role,
                )
            )
        )
        links = [row for row in links if row.task_id in matched_ids]
        task_ids = [row.task_id for row in links]
    tasks = (
        {
            row.id: row
            for row in db.scalars(_scope_task_query(select(Task).where(Task.id.in_(task_ids))))
        }
        if task_ids
        else {}
    )
    links = [link for link in links if link.task_id in tasks]
    task_ids = [link.task_id for link in links]
    deleted_ids = {task_id for task_id, task in tasks.items() if task.archived}
    deleted_links = [link for link in links if link.task_id in deleted_ids]
    deleted_tasks = {task_id: tasks.pop(task_id) for task_id in deleted_ids}
    links = [link for link in links if link.task_id not in deleted_ids]
    task_ids = [link.task_id for link in links]
    audits = defaultdict(list)
    if task_ids:
        for event in db.scalars(
            select(Audit)
            .execution_options(skip_board_scope=True)
            .where(
                Audit.entity == "task",
                Audit.entity_id.in_(task_ids),
                Audit.action.in_(["status_changed", "included_in_sprint", "hours_submitted"]),
            )
            .order_by(Audit.created_at, Audit.id)
        ):
            audits[event.entity_id].append(event)
    sprint_starts = list(
        db.scalars(
            select(Audit)
            .execution_options(skip_board_scope=True)
            .where(Audit.entity == "sprint", Audit.entity_id == identity, Audit.action == "start")
            .order_by(Audit.id.desc())
        )
    )
    sprint_start = sprint_starts[0] if sprint_starts else None
    start_details = (sprint_start.details or {}) if sprint_start else {}
    committed_at_start = set(start_details.get("committed_task_ids", []))
    committed_estimates = start_details.get("committed_estimates", {})
    sprint_started_at = _instant(sprint_start.created_at) if sprint_start else None

    start = date.fromisoformat(sprint.starts)
    end = date.fromisoformat(sprint.ends)
    today = datetime.now(timezone.utc).date()
    if end < start:
        chart_end = start
    elif today < start:
        chart_end = end
    else:
        chart_end = min(end, today)
    days = max(0, (chart_end - start).days) + 1
    if days > 366:
        fail("O relatório ágil limita a série diária a 366 dias.")

    burndown, burnup, effort_burndown, cumulative, cycle_times = [], [], [], [], []
    for identity_task, task in tasks.items():
        events = audits[identity_task]
        cycle_started_at = None
        recorded_for_task = False
        for event in events:
            destination = (event.details or {}).get("destination")
            happened = _instant(event.created_at)
            if not happened:
                continue
            if destination == cycle_start_status and cycle_started_at is None:
                cycle_started_at = happened
            if destination == cycle_end_status and cycle_started_at:
                cycle_times.append(
                    {
                        "task_id": task.id,
                        "activity_number": task.activity_number,
                        "started_on": cycle_started_at.date().isoformat(),
                        "completed_on": happened.date().isoformat(),
                        "days": round(
                            max(0, (happened - cycle_started_at).total_seconds() / 86400), 2
                        ),
                    }
                )
                cycle_started_at = None
                recorded_for_task = True
        if not recorded_for_task and task.status == cycle_end_status:
            start_dt = _instant(task.planned_start) or _instant(task.created_at) or datetime.combine(start, datetime.min.time(), tzinfo=timezone.utc)
            end_dt = _instant(task.due) or datetime.combine(min(end, today), datetime.min.time(), tzinfo=timezone.utc)
            if end_dt < start_dt:
                end_dt = start_dt
            cycle_times.append(
                {
                    "task_id": task.id,
                    "activity_number": task.activity_number,
                    "started_on": start_dt.date().isoformat(),
                    "completed_on": end_dt.date().isoformat(),
                    "days": round(max(0, (end_dt - start_dt).total_seconds() / 86400), 2),
                }
            )

    cycle_times.sort(key=lambda item: (item["completed_on"], item["task_id"]))
    cycle_days = [item["days"] for item in cycle_times]
    control_chart = {
        "sample_count": len(cycle_days),
        "average_days": round(sum(cycle_days) / len(cycle_days), 2) if cycle_days else None,
        "p50_days": round(_percentile(cycle_days, 0.50), 2) if cycle_days else None,
        "p85_days": round(_percentile(cycle_days, 0.85), 2) if cycle_days else None,
        "p95_days": round(_percentile(cycle_days, 0.95), 2) if cycle_days else None,
        "minimum_days": min(cycle_days) if cycle_days else None,
        "maximum_days": max(cycle_days) if cycle_days else None,
    }
    for index, item in enumerate(cycle_times):
        item["cycle_number"] = index + 1

    total_estimated = sum(
        _task_minutes(tasks.get(row.task_id), row.snapshot)
        for row in links
    )
    sprint_start_boundary = datetime.combine(start, datetime.min.time(), tzinfo=timezone.utc)
    for day_offset in range(days):
        current_day = start + timedelta(days=day_offset)
        boundary = datetime.combine(current_day, datetime.max.time(), tzinfo=timezone.utc)
        counts = Counter()
        unresolved = 0
        for task_id, task in tasks.items():
            state = _status_at(task, audits[task_id], boundary)
            if state is None:
                continue
            counts[state] += 1
            if state != "done":
                unresolved += 1
        burndown.append({"date": current_day.isoformat(), "remaining": unresolved})
        burnup.append({"date": current_day.isoformat(), "completed": counts.get("done", 0)})
        cumulative.append({"date": current_day.isoformat(), **dict(counts)})

        scope_minutes = 0
        remaining_minutes = 0
        for task_id, task in tasks.items():
            task_events = audits[task_id]
            inclusion = next(
                (
                    event
                    for event in task_events
                    if getattr(event, "action", None) == "included_in_sprint"
                    and (event.details or {}).get("sprint_id") == identity
                ),
                None,
            )
            if task_id in committed_at_start and sprint_started_at:
                active_since = sprint_started_at
                estimate = committed_estimates.get(str(task_id))
                if not estimate:
                    estimate = _task_minutes(task)
            elif inclusion:
                active_since = _instant(inclusion.created_at) or sprint_start_boundary
                estimate = (inclusion.details or {}).get("estimated_minutes") or _task_minutes(task)
            else:
                active_since = _instant(task.created_at) or sprint_start_boundary
                estimate = _task_minutes(task)
            if active_since > boundary:
                continue

            estimate_events = []
            for event in task_events:
                happened = _instant(event.created_at)
                if not happened or happened <= active_since or happened > boundary:
                    continue
                for change in (event.details or {}).get("changes", []):
                    if change.get("field") == "estimated_minutes" and "after" in change:
                        estimate_events.append((happened, getattr(event, "id", 0), change["after"]))
            for _, _, estimate_after in sorted(estimate_events):
                if isinstance(estimate_after, int) and estimate_after >= 0:
                    estimate = estimate_after

            scope_minutes += estimate or 0
            if _status_at(task, task_events, boundary) != "done":
                remaining_minutes += estimate or 0
        effort_burndown.append(
            {
                "date": current_day.isoformat(),
                "remaining_hours": round(remaining_minutes / 60, 2),
                "scope_hours": round(scope_minutes / 60, 2),
            }
        )

    completed = sum(
        1
        for row in links
        if (row.final_status or (tasks.get(row.task_id).status if tasks.get(row.task_id) else ""))
        == "done"
    )
    completed_minutes = sum(
        _task_minutes(tasks.get(row.task_id), row.snapshot)
        for row in links
        if (row.final_status or (tasks.get(row.task_id).status if tasks.get(row.task_id) else ""))
        == "done"
    )
    total_used_minutes = sum(
        _used_minutes(tasks.get(row.task_id), row.snapshot)
        for row in links
    )
    completed_used_minutes = sum(
        _used_minutes(tasks.get(row.task_id), row.snapshot)
        for row in links
        if (row.final_status or (tasks.get(row.task_id).status if tasks.get(row.task_id) else ""))
        == "done"
    )
    sprint_issues = {
        "completed": [], "not_completed": [], "added_during_sprint": [], "deleted": [],
    }
    for link in [*links, *deleted_links]:
        task = tasks.get(link.task_id) or deleted_tasks.get(link.task_id)
        snapshot = link.snapshot or {}
        final_status = link.final_status or (task.status if task else "")
        estimate = _task_minutes(task, snapshot)
        used = _used_minutes(task, snapshot)
        issue = {
            "task_id": link.task_id,
            "activity_number": task.activity_number if task else None,
            "title": snapshot.get("title") or (getattr(task, "title", None) if task else None) or "Sem título",
            "status": final_status,
            "estimated_hours": round((estimate or 0) / 60, 2),
            "used_hours": round((used or 0) / 60, 2),
        }
        if link.task_id in deleted_ids:
            sprint_issues["deleted"].append(issue)
            continue
        sprint_issues["completed" if final_status == "done" else "not_completed"].append(issue)
        if sprint_started_at and link.task_id not in committed_at_start and any(
            event.action == "included_in_sprint"
            and (event.details or {}).get("sprint_id") == identity
            and (happened := _instant(event.created_at)) is not None
            and happened > sprint_started_at
            for event in audits[link.task_id]
        ):
            sprint_issues["added_during_sprint"].append(issue)
    for issues in sprint_issues.values():
        issues.sort(key=lambda item: (item["task_id"]))
    velocity = []
    recent_sprints = list(
        db.scalars(
            select(Sprint)
            .execution_options(skip_board_scope=True)
            .where(Sprint.archived.is_(False))
            .order_by(Sprint.starts.desc(), Sprint.id.desc())
            .limit(12)
        )
    )
    matched_history_ids = None
    if jql.strip():
        from .query_language import apply_query

        matched_history_ids = set(
            db.scalars(
                apply_query(
                    _scope_task_query(select(Task.id)),
                    jql,
                    allow_configuration_history=allow_configuration_history,
                    actor_user_id=actor_user_id,
                    actor_role=actor_role,
                )
            )
        )

    def _sprint_scoped_tasks(target_sprint):
        target_sprint_id = target_sprint.id
        linked_rows = list(
            db.execute(
                _scope_task_query(
                    select(SprintTask, Task)
                    .join(Task, Task.id == SprintTask.task_id)
                    .where(SprintTask.sprint_id == target_sprint_id, Task.archived.is_(False))
                )
            ).all()
        )
        seen = {t.id for _, t in linked_rows}
        for dt in db.scalars(
            _scope_task_query(select(Task).where(Task.archived.is_(False)))
        ):
            dt_sprint_ids = [int(sid) for sid in (dt.sprint_ids or []) if sid]
            label_matched = any(
                isinstance(lbl, dict) and sprint_matches_label(target_sprint.name, lbl.get("text"))
                for lbl in (dt.labels or [])
            )
            if dt.sprint_id != target_sprint_id and target_sprint_id not in dt_sprint_ids and not label_matched:
                continue
            if dt.id not in seen:
                linked_rows.append((SprintTask(task_id=dt.id, sprint_id=target_sprint_id, snapshot={}), dt))
                seen.add(dt.id)
        if matched_history_ids is not None:
            linked_rows = [(lnk, t) for lnk, t in linked_rows if t.id in matched_history_ids]
        return linked_rows

    recent_sprint_pairs = []
    for candidate in reversed(recent_sprints):
        scoped_pairs = _sprint_scoped_tasks(candidate)
        if not scoped_pairs:
            continue
        recent_sprint_pairs.append((candidate, scoped_pairs))
        planned_minutes = sum(_task_minutes(t, lnk.snapshot) for lnk, t in scoped_pairs)
        done_minutes = sum(
            _task_minutes(t, lnk.snapshot)
            for lnk, t in scoped_pairs
            if (lnk.final_status or t.status) == "done"
        )
        velocity.append(
            {
                "sprint": candidate.name,
                "planned_hours": round(planned_minutes / 60, 2),
                "completed_hours": round(done_minutes / 60, 2),
            }
        )
    velocity = velocity[-6:]
    by_status, by_supplier, by_sprint = _chart_breakdowns(
        db, links, tasks, recent_sprint_pairs[-8:]
    )

    previous_sprints = list(
        db.scalars(
            select(Sprint)
            .execution_options(skip_board_scope=True)
            .where(
                Sprint.archived.is_(False),
                or_(
                    Sprint.starts < sprint.starts,
                    and_(Sprint.starts == sprint.starts, Sprint.id < sprint.id),
                ),
            )
            .order_by(Sprint.starts.desc(), Sprint.id.desc())
            .limit(6)
        )
    )
    previous_sprints.reverse()
    historical_completed_minutes = []
    for prev_sprint in previous_sprints:
        scoped_pairs = _sprint_scoped_tasks(prev_sprint)
        if not scoped_pairs:
            continue
        historical_completed_minutes.append(
            sum(
                _task_minutes(t, lnk.snapshot)
                for lnk, t in scoped_pairs
                if (lnk.final_status or t.status) == "done"
            )
            / 60
        )

    remaining_hours = max(0, total_estimated - completed_minutes) / 60
    forecast = _forecast(remaining_hours, historical_completed_minutes)

    return {
        "sprint": {
            "id": sprint.id,
            "name": sprint.name,
            "starts": sprint.starts,
            "ends": sprint.ends,
            "state": sprint.state,
        },
        "filter": {"jql": jql.strip()},
        "summary": {
            "committed_cards": len(links),
            "completed_cards": completed,
            "completion_percent": round(completed * 100 / len(links), 1) if links else 0,
            "planned_hours": round(total_estimated / 60, 2),
            "completed_planned_hours": round(completed_minutes / 60, 2),
            "used_hours": round(total_used_minutes / 60, 2),
            "completed_used_hours": round(completed_used_minutes / 60, 2),
        },
        "issues": sprint_issues,
        "by_status": by_status,
        "by_supplier": by_supplier,
        "by_sprint": by_sprint,
        "burndown": burndown,
        "effort_burndown": effort_burndown,
        "burnup": burnup,
        "cumulative_flow": cumulative,
        "cycle_times": cycle_times,
        "control_chart": control_chart,
        "cycle_window": {
            "start_status": cycle_start_status,
            "end_status": cycle_end_status,
        },
        "velocity": velocity,
        "forecast": forecast,
        "definitions": {
            "burndown": "Cards do sprint ainda não concluídos por dia, reconstituídos pelo histórico imutável de transições.",
            "effort_burndown": "Horas estimadas restantes e escopo estimado total por dia. A composição e a estimativa inicial vêm do evento de início/inclusão, e revisões posteriores vêm do histórico de envio de horas. Sprints iniciadas antes da captura de estimativas usam a estimativa atual como aproximação inicial.",
            "burnup": "Cards concluídos acumulados por dia, conforme transições de status registradas.",
            "velocity": "Horas originalmente estimadas dos cards associados a cada sprint encerrada; não representa horas trabalhadas nem story points.",
            "cycle_time": "Dias corridos entre a entrada na etapa inicial configurada e a etapa final escolhida, por card e ciclo concluído.",
            "control_chart": "Pontos ordenados pela data de conclusão entre as etapas configuradas. P50, P85 e P95 mostram limites percentuais dos ciclos com interpolação linear; não são metas nem SLA.",
            "cumulative_flow": "Contagem diária por status reconstituída das transições registradas.",
            "sprint_issues": "Cards comprometidos na sprint, separados pelo status final; sprints encerradas usam título, status e estimativa do snapshot de encerramento. Adicionados durante a sprint são identificados pela comparação entre o snapshot do evento de início e as inclusões posteriores auditadas.",
        },
    }


def all_sprints_agile_report(
    db,
    jql="",
    *,
    cycle_start_status="production",
    cycle_end_status="done",
    allow_configuration_history=True,
    actor_user_id=None,
    actor_role=None,
    board_ids=None,
    order_board_ids=None,
    order_project_ids=None,
    order_code=None,
    starts=None,
    ends=None,
):
    if cycle_start_status == cycle_end_status:
        fail("As etapas inicial e final do ciclo devem ser diferentes.")

    def _scope_task_query(stmt):
        if board_ids is not None:
            stmt = stmt.execution_options(skip_board_scope=True)
            if not board_ids:
                return stmt.where(Task.id == -1)
            stmt = stmt.where(Task.board_id.in_(board_ids))
        if order_code:
            order_predicates = [func.lower(Task.report_os) == order_code.strip().lower()]
            if order_board_ids:
                order_predicates.append(Task.board_id.in_(order_board_ids))
            if order_project_ids:
                order_predicates.append(Task.project_id.in_(order_project_ids))
            stmt = stmt.where(or_(*order_predicates))
        if starts:
            stmt = stmt.where(Task.created_at >= starts.isoformat())
        if ends:
            stmt = stmt.where(Task.created_at < (ends + timedelta(days=1)).isoformat())
        return stmt

    all_sprints = list(
        db.scalars(
            select(Sprint)
            .execution_options(skip_board_scope=True)
            .where(Sprint.archived.is_(False))
            .order_by(Sprint.starts, Sprint.id)
        )
    )
    period_start = min((s.starts for s in all_sprints), default=(starts.isoformat() if starts else ""))
    period_end = max((s.ends for s in all_sprints), default=(ends.isoformat() if ends else ""))

    if not all_sprints:
        return {
            "sprint": {"id": 0, "name": "Todas as sprints", "starts": period_start, "ends": period_end, "state": "all"},
            "filter": {"jql": jql.strip()},
            "summary": {
                "committed_cards": 0,
                "completed_cards": 0,
                "completion_percent": 0,
                "planned_hours": 0,
                "completed_planned_hours": 0,
                "used_hours": 0,
                "completed_used_hours": 0,
            },
            "issues": {"completed": [], "not_completed": [], "added_during_sprint": [], "deleted": []},
            "by_status": [],
            "by_supplier": [],
            "by_sprint": [],
            "burndown": [],
            "effort_burndown": [],
            "burnup": [],
            "cumulative_flow": [],
            "cycle_times": [],
            "control_chart": {
                "sample_count": 0,
                "average_days": None,
                "p50_days": None,
                "p85_days": None,
                "p95_days": None,
                "minimum_days": None,
                "maximum_days": None,
            },
            "cycle_window": {"start_status": cycle_start_status, "end_status": cycle_end_status},
            "velocity": [],
            "forecast": _forecast(0, []),
            "definitions": {},
        }

    scoped_tasks_list = list(db.scalars(_scope_task_query(select(Task))))
    if jql.strip() and scoped_tasks_list:
        from .query_language import apply_query

        matched_ids = set(
            db.scalars(
                apply_query(
                    _scope_task_query(select(Task.id)),
                    jql,
                    allow_configuration_history=allow_configuration_history,
                    actor_user_id=actor_user_id,
                    actor_role=actor_role,
                )
            )
        )
        scoped_tasks_list = [row for row in scoped_tasks_list if row.id in matched_ids]

    scoped_tasks_by_id = {row.id: row for row in scoped_tasks_list}
    sprint_ids = [sp.id for sp in all_sprints]
    links_by_sprint = defaultdict(list)
    if scoped_tasks_by_id and sprint_ids:
        for lnk in db.scalars(
            select(SprintTask).where(
                SprintTask.sprint_id.in_(sprint_ids),
                SprintTask.task_id.in_(list(scoped_tasks_by_id.keys())),
            )
        ):
            links_by_sprint[lnk.sprint_id].append(lnk)

    sprint_pairs_by_sprint = []
    dedup_links_by_task = {}
    deleted_links_by_task = {}
    for sp in all_sprints:
        sp_pairs = []
        seen_in_sp = set()
        for lnk in links_by_sprint.get(sp.id, []):
            task = scoped_tasks_by_id.get(lnk.task_id)
            if not task or task.id in seen_in_sp:
                continue
            seen_in_sp.add(task.id)
            if task.archived:
                deleted_links_by_task[task.id] = lnk
            else:
                sp_pairs.append((lnk, task))
                dedup_links_by_task[task.id] = lnk
        for task in scoped_tasks_list:
            if task.id in seen_in_sp:
                continue
            dt_sprint_ids = [int(sid) for sid in (task.sprint_ids or []) if sid]
            label_matched = any(
                isinstance(lbl, dict) and sprint_matches_label(sp.name, lbl.get("text"))
                for lbl in (task.labels or [])
            )
            if task.sprint_id != sp.id and sp.id not in dt_sprint_ids and not label_matched:
                continue
            seen_in_sp.add(task.id)
            synthetic = SprintTask(task_id=task.id, sprint_id=sp.id, active_key=None, final_status=None, snapshot={})
            if task.archived:
                deleted_links_by_task.setdefault(task.id, synthetic)
            else:
                sp_pairs.append((synthetic, task))
                dedup_links_by_task.setdefault(task.id, synthetic)
        if sp_pairs:
            sprint_pairs_by_sprint.append((sp, sp_pairs))

    links = list(dedup_links_by_task.values())
    active_tasks = {lnk.task_id: scoped_tasks_by_id[lnk.task_id] for lnk in links}
    total_estimated = sum(_task_minutes(active_tasks.get(row.task_id), row.snapshot) for row in links)
    completed = sum(
        1
        for row in links
        if (row.final_status or active_tasks[row.task_id].status) == "done"
    )
    completed_minutes = sum(
        _task_minutes(active_tasks.get(row.task_id), row.snapshot)
        for row in links
        if (row.final_status or active_tasks[row.task_id].status) == "done"
    )

    total_used_minutes = sum(_used_minutes(active_tasks.get(row.task_id), row.snapshot) for row in links)
    completed_used_minutes = sum(
        _used_minutes(active_tasks.get(row.task_id), row.snapshot)
        for row in links
        if (row.final_status or active_tasks[row.task_id].status) == "done"
    )

    sprint_issues = {
        "completed": [],
        "not_completed": [],
        "added_during_sprint": [],
        "deleted": [],
    }
    for link in [*links, *deleted_links_by_task.values()]:
        task = scoped_tasks_by_id.get(link.task_id)
        snapshot = link.snapshot or {}
        final_status = link.final_status or (task.status if task else "")
        estimate = _task_minutes(task, snapshot)
        used = _used_minutes(task, snapshot)
        issue = {
            "task_id": link.task_id,
            "activity_number": task.activity_number if task else None,
            "title": snapshot.get("title") or (getattr(task, "title", None) if task else None) or "Sem título",
            "status": final_status,
            "estimated_hours": round((estimate or 0) / 60, 2),
            "used_hours": round((used or 0) / 60, 2),
        }
        if task and task.archived:
            sprint_issues["deleted"].append(issue)
        else:
            sprint_issues["completed" if final_status == "done" else "not_completed"].append(issue)
    for issues in sprint_issues.values():
        issues.sort(key=lambda item: item["task_id"])

    by_status, by_supplier, by_sprint = _chart_breakdowns(
        db, links, active_tasks, sprint_pairs_by_sprint
    )
    velocity = [
        {
            "sprint": item["sprint"],
            "planned_hours": item["planned_hours"],
            "completed_hours": item["completed_hours"],
        }
        for item in by_sprint
    ]
    remaining_hours = max(0, total_estimated - completed_minutes) / 60
    historical_completed_hours = [item["completed_hours"] for item in by_sprint]

    return {
        "sprint": {
            "id": 0,
            "name": "Todas as sprints",
            "starts": period_start,
            "ends": period_end,
            "state": "all",
        },
        "filter": {"jql": jql.strip()},
        "summary": {
            "committed_cards": len(links),
            "completed_cards": completed,
            "completion_percent": round(completed * 100 / len(links), 1) if links else 0,
            "planned_hours": round(total_estimated / 60, 2),
            "completed_planned_hours": round(completed_minutes / 60, 2),
            "used_hours": round(total_used_minutes / 60, 2),
            "completed_used_hours": round(completed_used_minutes / 60, 2),
        },
        "issues": sprint_issues,
        "by_status": by_status,
        "by_supplier": by_supplier,
        "by_sprint": by_sprint,
        "burndown": [],
        "effort_burndown": [],
        "burnup": [],
        "cumulative_flow": [],
        "cycle_times": [],
        "control_chart": {
            "sample_count": 0,
            "average_days": None,
            "p50_days": None,
            "p85_days": None,
            "p95_days": None,
            "minimum_days": None,
            "maximum_days": None,
        },
        "cycle_window": {
            "start_status": cycle_start_status,
            "end_status": cycle_end_status,
        },
        "velocity": velocity,
        "forecast": _forecast(remaining_hours, historical_completed_hours),
        "definitions": {
            "by_status": "Distribuição atual dos cards das sprints por etapa do quadro.",
            "by_supplier": "Total de cards concluídos e em aberto por profissional vinculado.",
            "by_sprint": "Comparativo de cards concluídos vs. em aberto e horas por sprint.",
        },
    }
