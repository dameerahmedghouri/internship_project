"""
Log Retention & Pruning Engine Service.

Handles calculating retention windows, querying database storage stats,
and executing granular pruning of expired webhook logs and events.
"""
import logging
from datetime import datetime, timedelta
from typing import Dict, Any, Optional

from sqlalchemy import select, delete, func, or_, and_
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.project import Project
from app.models.webhook_log import WebhookLog, WebhookStatus
from app.models.webhook_event import WebhookEvent
from app.models.event_config import EventConfig

logger = logging.getLogger("app.retention")


def _get_project_log_condition(project_id: int):
    """Builds an efficient SQL condition identifying all logs belonging to a project."""
    event_subquery = select(WebhookEvent.event_id).where(WebhookEvent.project_id == project_id)
    config_subquery = select(EventConfig.id).where(EventConfig.project_id == project_id)
    return or_(
        WebhookLog.event_id.in_(event_subquery),
        WebhookLog.event_config_id.in_(config_subquery),
    )


async def get_project_retention_stats(db: AsyncSession, project_id: int) -> Dict[str, Any]:
    """
    Returns comprehensive retention policy configuration along with live
    database telemetry (total logs count, breakdown, oldest/newest timestamps).
    """
    proj_res = await db.execute(select(Project).where(Project.id == project_id))
    project = proj_res.scalars().first()
    if not project:
        return {}

    log_cond = _get_project_log_condition(project_id)

    # 1. Total, Success, and Failure counts
    total_logs_res = await db.execute(select(func.count(WebhookLog.id)).where(log_cond))
    total_logs = total_logs_res.scalar() or 0

    success_res = await db.execute(
        select(func.count(WebhookLog.id)).where(log_cond, WebhookLog.status == WebhookStatus.SUCCESS)
    )
    success_logs = success_res.scalar() or 0

    failed_res = await db.execute(
        select(func.count(WebhookLog.id)).where(
            log_cond,
            or_(
                WebhookLog.status == WebhookStatus.FAILED,
                WebhookLog.response_code >= 400
            )
        )
    )
    failed_logs = failed_res.scalar() or 0

    # 2. Oldest & Newest log timestamps
    min_max_res = await db.execute(
        select(func.min(WebhookLog.created_at), func.max(WebhookLog.created_at)).where(log_cond)
    )
    min_created, max_created = min_max_res.first() or (None, None)

    # 3. Total events count
    events_count_res = await db.execute(
        select(func.count(WebhookEvent.event_id)).where(WebhookEvent.project_id == project_id)
    )
    total_events = events_count_res.scalar() or 0

    return {
        "project_id": project_id,
        "retention_mode": project.retention_mode or "rolling_days",
        "retention_days": project.retention_days or 30,
        "retention_unit": getattr(project, "retention_unit", "days") or "days",
        "retention_value": getattr(project, "retention_value", 30) or project.retention_days or 30,
        "retention_filter": getattr(project, "retention_filter", "all") or "all",
        "retention_max_count": getattr(project, "retention_max_count", None),
        "delete_date": str(project.delete_date) if project.delete_date else None,
        "delete_time": project.delete_time or "02:00",
        "last_pruned_at": project.last_pruned_at.isoformat() if project.last_pruned_at else None,
        "last_pruned_count": getattr(project, "last_pruned_count", 0) or 0,
        # Live DB Stats
        "total_logs": total_logs,
        "success_logs": success_logs,
        "failed_logs": failed_logs,
        "total_events": total_events,
        "oldest_log_at": min_created.isoformat() if min_created else None,
        "newest_log_at": max_created.isoformat() if max_created else None,
        "estimated_storage_kb": round(total_logs * 1.5, 1),
    }


async def execute_project_pruning(
    db: AsyncSession, 
    project_id: int, 
    override_policy: Optional[Dict[str, Any]] = None
) -> Dict[str, Any]:
    """
    Executes actual deletion of expired logs & events from PostgreSQL.
    Applies either the project's saved retention policy or an immediate override.
    """
    proj_res = await db.execute(select(Project).where(Project.id == project_id))
    project = proj_res.scalars().first()
    if not project:
        raise ValueError(f"Project #{project_id} not found")

    policy = override_policy or {}
    mode = policy.get("retention_mode") or project.retention_mode or "rolling_days"
    unit = policy.get("retention_unit") or getattr(project, "retention_unit", "days") or "days"
    val = policy.get("retention_value")
    if val is None:
        val = getattr(project, "retention_value", None) or project.retention_days or 30
    val = int(val)

    filter_type = policy.get("retention_filter") or getattr(project, "retention_filter", "all") or "all"
    max_count = policy.get("retention_max_count") or getattr(project, "retention_max_count", None)

    now = datetime.utcnow()
    cutoff = None

    # Calculate cutoff time based on mode & unit
    if mode in ["rolling_days", "rolling_time"]:
        if unit == "minutes":
            cutoff = now - timedelta(minutes=val)
        elif unit == "hours":
            cutoff = now - timedelta(hours=val)
        else:
            cutoff = now - timedelta(days=val)
    elif mode == "specific_date":
        del_date = policy.get("delete_date") or project.delete_date
        del_time = policy.get("delete_time") or project.delete_time or "02:00"
        if del_date:
            try:
                time_parts = str(del_time).split(":")
                hh = int(time_parts[0]) if len(time_parts) > 0 else 2
                mm = int(time_parts[1]) if len(time_parts) > 1 else 0
                if isinstance(del_date, str):
                    target_dt = datetime.strptime(del_date, "%Y-%m-%d").replace(hour=hh, minute=mm)
                else:
                    target_dt = datetime.combine(del_date, datetime.min.time()).replace(hour=hh, minute=mm)
                cutoff = target_dt
            except Exception as dt_err:
                logger.warning("Failed to parse specific delete_date '%s': %s", del_date, dt_err)
                cutoff = now - timedelta(days=val)
    elif mode == "all_historical":
        cutoff = now  # Purge everything up to now

    log_cond = _get_project_log_condition(project_id)
    del_log_conditions = [log_cond]

    if cutoff:
        del_log_conditions.append(WebhookLog.created_at < cutoff)

    if filter_type == "success_only":
        del_log_conditions.append(WebhookLog.status == WebhookStatus.SUCCESS)
    elif filter_type == "errors_only":
        del_log_conditions.append(
            or_(
                WebhookLog.status == WebhookStatus.FAILED,
                WebhookLog.response_code >= 400
            )
        )

    # 1. Count logs to be deleted
    count_stmt = select(func.count(WebhookLog.id)).where(and_(*del_log_conditions))
    to_delete_res = await db.execute(count_stmt)
    deleted_logs_count = to_delete_res.scalar() or 0

    # 2. Delete the logs
    if deleted_logs_count > 0:
        del_logs_stmt = delete(WebhookLog).where(and_(*del_log_conditions))
        await db.execute(del_logs_stmt)

    # 3. Handle max_count cap pruning (if configured, keep at most N latest logs)
    extra_deleted_by_cap = 0
    if max_count and int(max_count) > 0:
        max_c = int(max_count)
        # Find threshold log ID beyond max_c
        offset_res = await db.execute(
            select(WebhookLog.id)
            .where(log_cond)
            .order_by(WebhookLog.id.desc())
            .offset(max_c)
            .limit(1)
        )
        threshold_id = offset_res.scalar()
        if threshold_id:
            cap_del_res = await db.execute(
                delete(WebhookLog).where(and_(log_cond, WebhookLog.id <= threshold_id))
            )
            extra_deleted_by_cap = cap_del_res.rowcount or 0
            deleted_logs_count += extra_deleted_by_cap

    # 4. Delete expired WebhookEvents for this project
    deleted_events_count = 0
    if cutoff:
        event_del_cond = [WebhookEvent.project_id == project_id, WebhookEvent.created_at < cutoff]
        event_cnt_res = await db.execute(select(func.count(WebhookEvent.event_id)).where(and_(*event_del_cond)))
        deleted_events_count = event_cnt_res.scalar() or 0
        if deleted_events_count > 0:
            await db.execute(delete(WebhookEvent).where(and_(*event_del_cond)))

    # 5. Update Project tracking
    project.last_pruned_at = now
    project.last_pruned_count = deleted_logs_count
    await db.commit()

    # 6. Get remaining count
    rem_res = await db.execute(select(func.count(WebhookLog.id)).where(log_cond))
    remaining_logs = rem_res.scalar() or 0

    logger.info(
        "Project #%s pruned: %s logs deleted, %s events deleted, %s remaining",
        project_id,
        deleted_logs_count,
        deleted_events_count,
        remaining_logs
    )

    return {
        "status": "success",
        "project_id": project_id,
        "deleted_logs": deleted_logs_count,
        "deleted_events": deleted_events_count,
        "remaining_logs": remaining_logs,
        "cutoff_applied": cutoff.isoformat() if cutoff else None,
        "last_pruned_at": now.isoformat(),
        "message": f"Successfully deleted {deleted_logs_count} expired logs and {deleted_events_count} events from database."
    }
