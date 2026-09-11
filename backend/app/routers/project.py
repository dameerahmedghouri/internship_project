from datetime import datetime, timezone
import json
import logging
import uuid
from typing import Any, Dict, List, Optional
from pydantic import BaseModel

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import delete, func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload

from  database import get_db
from  app.services.redis_client import get_redis
from  app.utils.security import WebhookSecurity
from  app.schemas.project import ProjectCreate, ProjectResponse, ProjectSummary, ProjectDetail, ProjectUpdate
from  app.schemas.event_config import EventConfigUpdate
from  app.services.dependencies import get_current_company 
from  app.services.project_service import normalize_event_config_payload

# Models
from  app.models.project import Project
from  app.models.event_config import EventConfig
from  app.models.webhook_log import WebhookLog
from  app.models.webhook_event import WebhookEvent
from  app.services.queue_client import rabbitmq_manager
from  app.services.retention_service import get_project_retention_stats, execute_project_pruning

router = APIRouter(prefix="/v1/projects", tags=["Projects"])
logger = logging.getLogger("project_router")

@router.get("", response_model=List[ProjectSummary])
@router.get("/", response_model=List[ProjectSummary])
async def list_projects(
    db: AsyncSession = Depends(get_db),
    current_company = Depends(get_current_company)
):
    company_id = current_company.id
    result = await db.execute(select(Project).where(Project.company_id == company_id))
    projects = result.scalars().all()

    return [
        {
            "id": project.id,
            "name": project.name,
            "description": project.description,
            "is_active": project.is_active,
            "company_id": project.company_id,
            "created_at": project.created_at,
            "updated_at": project.updated_at,
        }
        for project in projects
    ]

@router.post("", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
@router.post("/Create", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
async def create_project(
    payload: ProjectCreate,
    db: AsyncSession = Depends(get_db),
    redis_conn = Depends(get_redis),
    current_company = Depends(get_current_company) 
):
    try:
        company_id = current_company.id
        
        # 1. Check duplicate project name within the scope of the company
        existing_project_result = await db.execute(
            select(Project).where(Project.company_id == company_id, Project.name == payload.name)
        )
        existing_project = existing_project_result.scalars().first()
        if existing_project is not None:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Project name already exists")

        # 2. Setup minimalist core project model without raw credential provisioning leaks
        # We store initial state; keys rotation will happen exclusively via the rotation endpoint on demand.
        db_project = Project(
            name=payload.name,
            description=getattr(payload, "description", None),
            company_id=company_id,
            is_active=True,
            retention_days=getattr(payload, "retention_days", 30) or 30,
            hashed_secret="temp_provisioning",
            secret_key="temp_provisioning"
        )
        db.add(db_project)
        await db.flush()  # Generates db_project.id immediately without committing transaction

        project_id = db_project.id

        # Generate real production API key & secret key
        client_api_key, hashed_secret = WebhookSecurity.generate_raw_and_hash_key(
            project_id=project_id,
            company_id=company_id
        )
        secret_key = WebhookSecurity.generate_webhook_secret()

        db_project.hashed_secret = hashed_secret
        db_project.secret_key = secret_key



        allowed_events_list = []
        
        # 3. Safely map and attach multi-event configurations
        if getattr(payload, "event_configs", None):
            for event in payload.event_configs:
                normalized_event = normalize_event_config_payload(event)
                db_event = EventConfig(
                    project_id=project_id,
                    event_type=normalized_event["event_type"],
                    target_url=normalized_event["target_url"],
                    metadata_json=normalized_event["metadata_json"],
                    is_active=getattr(event, "is_active", True),
                    retention_days=normalized_event.get("retention_days"),
                    delete_time=normalized_event.get("delete_time"),
                    payload_keys=normalized_event.get("payload_keys") or None,
                    payload_types=normalized_event.get("payload_types") or None,
                    filters=normalized_event.get("filters") or None,
                )
                db.add(db_event)
                if getattr(event, "is_active", True):
                    allowed_events_list.append(normalized_event["event_type"])

        # 4. Commit to DB and avoid calling explicit lazy-loading db.refresh()
        await db.commit()
        
        # Capture fixed timestamps manually after flush/commit to prevent thread attachment crashes
        created_at_snapshot = db_project.created_at or datetime.utcnow()
        updated_at_snapshot = db_project.updated_at or datetime.utcnow()

        # 5. Async-safe synchronization with Redis broker cache state
        try:
            from  app.services.project_service import refresh_project_cache
            await refresh_project_cache(project_id, db, redis_conn)
            await redis_conn.set(f"keys:project_{project_id}", json.dumps({
                "api_key": client_api_key,
                "secret_key": secret_key,
                "project_id": project_id,
                "company_id": company_id
            }))
        except Exception as redis_err:
            logger.warning("Redis engine sync skipped on initialization: %s", redis_err)
        
        # 6. Return layout payload matching security & UI requirements
        return {
            "id": project_id,
            "name": db_project.name,
            "description": db_project.description,
            "is_active": db_project.is_active,
            "retention_days": db_project.retention_days,
            "company_id": company_id,
            "api_key": client_api_key,
            "secret_key": secret_key,
            "created_at": created_at_snapshot,
            "updated_at": updated_at_snapshot
        }
        
    except HTTPException:
        await db.rollback()
        raise
    except Exception as e:
        await db.rollback()
        logger.error("Failed to commit project footprint setup: %s", str(e))
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to create secure project: {str(e)}"
        )


@router.get("/{project_id}/retention")
async def get_retention_policy_and_stats(
    project_id: int,
    db: AsyncSession = Depends(get_db),
    current_company = Depends(get_current_company),
):
    company_id = current_company.id
    result = await db.execute(select(Project).where(Project.id == project_id, Project.company_id == company_id))
    db_project = result.scalars().first()
    if db_project is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

    return await get_project_retention_stats(db, project_id)


@router.post("/{project_id}/retention")
@router.put("/{project_id}/retention")
@router.post("/{project_id}/retention-schedule")
@router.post("/{project_id}/settings/pruning")
async def update_retention_policy(
    project_id: int,
    payload: dict,
    db: AsyncSession = Depends(get_db),
    current_company = Depends(get_current_company),
):
    company_id = current_company.id
    result = await db.execute(select(Project).where(Project.id == project_id, Project.company_id == company_id))
    db_project = result.scalars().first()
    if db_project is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

    # Update retention settings
    if "retention_mode" in payload:
        db_project.retention_mode = payload["retention_mode"]
    if "retention_unit" in payload:
        db_project.retention_unit = payload["retention_unit"]
    if "retention_value" in payload and payload["retention_value"] is not None:
        db_project.retention_value = int(payload["retention_value"])
        # Keep retention_days synchronized
        if payload.get("retention_unit") == "hours":
            db_project.retention_days = max(1, int(payload["retention_value"]) // 24 or 1)
        elif payload.get("retention_unit") == "minutes":
            db_project.retention_days = max(1, int(payload["retention_value"]) // 1440 or 1)
        else:
            db_project.retention_days = int(payload["retention_value"])
    elif "retention_days" in payload and payload["retention_days"] is not None:
        db_project.retention_days = int(payload["retention_days"])
        db_project.retention_value = int(payload["retention_days"])
        db_project.retention_unit = "days"

    if "retention_filter" in payload:
        db_project.retention_filter = payload["retention_filter"]
    if "retention_max_count" in payload:
        db_project.retention_max_count = int(payload["retention_max_count"]) if payload["retention_max_count"] is not None else None
    if "delete_date" in payload:
        del_date_val = payload["delete_date"]
        if del_date_val:
            if isinstance(del_date_val, str):
                db_project.delete_date = datetime.strptime(del_date_val[:10], "%Y-%m-%d").date()
            else:
                db_project.delete_date = del_date_val
        else:
            db_project.delete_date = None
    if "delete_time" in payload:
        db_project.delete_time = payload["delete_time"] or "02:00"

    await db.commit()

    prune_result = None
    if payload.get("prune_now"):
        prune_result = await execute_project_pruning(db, project_id)

    stats = await get_project_retention_stats(db, project_id)
    return {
        "status": "saved",
        "message": "Retention policy updated successfully.",
        "project_id": project_id,
        "policy": stats,
        "prune_result": prune_result
    }


@router.post("/{project_id}/retention/prune")
@router.post("/{project_id}/prune")
async def trigger_immediate_pruning(
    project_id: int,
    payload: dict = None,
    db: AsyncSession = Depends(get_db),
    current_company = Depends(get_current_company),
):
    company_id = current_company.id
    result = await db.execute(select(Project).where(Project.id == project_id, Project.company_id == company_id))
    db_project = result.scalars().first()
    if db_project is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

    res = await execute_project_pruning(db, project_id, override_policy=payload or {})
    return res


@router.post("/{project_id}/dlq/replay")
async def replay_dlq_items(
    project_id: int,
    payload: dict,
    db: AsyncSession = Depends(get_db),
    current_company = Depends(get_current_company),
):
    company_id = current_company.id
    result = await db.execute(select(Project).where(Project.id == project_id, Project.company_id == company_id))
    db_project = result.scalars().first()
    if db_project is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

    ids = payload.get("ids") or payload.get("log_ids") or []
    if isinstance(ids, str) and ids != "all":
        ids = [ids]

    res = await rabbitmq_manager.requeue_dlq_messages(target_ids=ids)
    return {
        "status": "replayed",
        "project_id": project_id,
        "replayed_count": res.get("replayed_count", 0),
        "remaining_count": res.get("remaining_count", 0),
        "is_partial_batch": res.get("is_partial_batch", False),
        "replayed_ids": res.get("replayed_ids", []),
    }


@router.post("/{project_id}/dlq/discard")
async def discard_dlq_items(
    project_id: int,
    payload: dict,
    db: AsyncSession = Depends(get_db),
    current_company = Depends(get_current_company),
):
    company_id = current_company.id
    result = await db.execute(select(Project).where(Project.id == project_id, Project.company_id == company_id))
    db_project = result.scalars().first()
    if db_project is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

    ids = payload.get("ids") or payload.get("log_ids") or []
    if isinstance(ids, str) and ids != "all":
        ids = [ids]

    res = await rabbitmq_manager.discard_dlq_messages(target_ids=ids)
    return {"status": "discarded", "project_id": project_id, "discarded_count": res.get("discarded_count", 0), "discarded_ids": res.get("discarded_ids", [])}


@router.get("/{project_id}/refresh_keys", response_model=dict)
async def refresh_project_keys(
    project_id: int,
    regenerate: bool = False,
    db: AsyncSession = Depends(get_db),
    redis_conn = Depends(get_redis),
    current_company = Depends(get_current_company),
):
    company_id = current_company.id
    result = await db.execute(select(Project).where(Project.id == project_id, Project.company_id == company_id))
    db_project = result.scalars().first()
    if db_project is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

    redis_key = f"keys:project_{project_id}"
    if not regenerate:
        try:
            cached_keys_raw = await redis_conn.get(redis_key)
            if cached_keys_raw:
                cached_keys = json.loads(cached_keys_raw)
                if cached_keys.get("api_key") and cached_keys.get("secret_key") == db_project.secret_key:
                    return {
                        "api_key": cached_keys["api_key"],
                        "secret_key": db_project.secret_key,
                        "project_id": project_id,
                        "company_id": company_id,
                    }
        except Exception as e:
            logger.warning("Failed to fetch cached keys for project %s: %s", project_id, e)

    client_api_key, hashed_secret = WebhookSecurity.generate_raw_and_hash_key(project_id=project_id, company_id=company_id)
    db_project.hashed_secret = hashed_secret
    db_project.secret_key = WebhookSecurity.generate_webhook_secret()
    await db.commit()
    await db.refresh(db_project)

    try:
        from app.services.project_service import refresh_project_cache
        await refresh_project_cache(project_id, db, redis_conn)
        await redis_conn.set(redis_key, json.dumps({
            "api_key": client_api_key,
            "secret_key": db_project.secret_key,
            "project_id": project_id,
            "company_id": company_id
        }))
    except Exception as redis_err:
        logger.warning("Redis cache synchronization skipped during key refresh: %s", redis_err)

    return {
        "api_key": client_api_key,
        "secret_key": db_project.secret_key,
        "project_id": project_id,
        "company_id": company_id,
    }


@router.get("/{project_id}", response_model=ProjectDetail)
async def get_project(
    project_id: int,
    db: AsyncSession = Depends(get_db),
    current_company = Depends(get_current_company)
):
    company_id = current_company.id
    result = await db.execute(
        select(Project)
        .options(selectinload(Project.event_configs))
        .where(Project.id == project_id, Project.company_id == company_id)
    )
    db_project = result.scalars().first()
    if db_project is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

    event_result = await db.execute(select(EventConfig).where(EventConfig.project_id == project_id))
    event_configs = event_result.scalars().all()

    return {
        "id": db_project.id,
        "name": db_project.name,
        "description": db_project.description,
        "is_active": db_project.is_active,
        "retention_days": db_project.retention_days,
        "delete_time": None,
        "company_id": company_id,
        "created_at": db_project.created_at,
        "updated_at": db_project.updated_at,
        "event_configs": [
            {
                "id": event.id,
                "project_id": event.project_id,
                "event_type": event.event_type,
                "target_url": event.target_url,
                "metadata_json": event.metadata_json,
                "is_active": getattr(event, "is_active", True),
                "retention_days": getattr(event, "retention_days", None),
                "delete_time": getattr(event, "delete_time", None),
                "payload_keys": getattr(event, "payload_keys", None),
                "payload_types": getattr(event, "payload_types", None),
                "filters": getattr(event, "filters", None),
                "created_at": event.created_at,
                "updated_at": event.updated_at,
            }
            for event in event_configs
        ],
    }



@router.patch("/{project_id}/events/{event_id}", response_model=dict)
async def update_event_active_state(
    project_id: int,
    event_id: int,
    payload: EventConfigUpdate,
    db: AsyncSession = Depends(get_db),
    current_company = Depends(get_current_company),
    redis_conn = Depends(get_redis),
):
    """Toggle or update an EventConfig's active state for a project belonging to the current company."""
    try:
        company_id = current_company.id
        result = await db.execute(
            select(Project).where(Project.id == project_id, Project.company_id == company_id)
        )
        db_project = result.scalars().first()
        if db_project is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

        event_result = await db.execute(
            select(EventConfig).where(EventConfig.id == event_id, EventConfig.project_id == project_id)
        )
        db_event = event_result.scalars().first()
        if db_event is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event config not found")

        if payload.is_active is not None:
            db_event.is_active = payload.is_active

        await db.commit()
        await db.refresh(db_event)

        # Refresh redis allowed events list and project-level cache
        try:
            from  app.services.project_service import refresh_project_cache
            await refresh_project_cache(project_id, db, redis_conn)
        except Exception as redis_err:
            logger.warning("Redis cache synchronization skipped: %s", redis_err)

        return {
            "id": db_event.id,
            "project_id": db_event.project_id,
            "event_type": db_event.event_type,
            "is_active": db_event.is_active,
            "target_url": db_event.target_url,
            "metadata_json": db_event.metadata_json,
            "created_at": db_event.created_at,
            "updated_at": db_event.updated_at,
        }

    except HTTPException:
        await db.rollback()
        raise
    except Exception as e:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Failed to update event: {str(e)}")

@router.patch("/{project_id}", response_model=ProjectSummary)
async def update_project(
    project_id: int,
    payload: ProjectUpdate,
    db: AsyncSession = Depends(get_db),
    redis_conn = Depends(get_redis),
    current_company = Depends(get_current_company)
):
    try:
        company_id = current_company.id
        result = await db.execute(
            select(Project)
            .options(selectinload(Project.event_configs))
            .where(Project.id == project_id, Project.company_id == company_id)
        )
        db_project = result.scalars().first()
        if db_project is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

        if payload.name is not None and payload.name.strip():
            existing_project_result = await db.execute(
                select(Project).where(Project.company_id == company_id, Project.name == payload.name.strip())
            )
            existing_project = existing_project_result.scalars().first()
            if existing_project is not None and existing_project.id != project_id:
                raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Project name already exists")
            db_project.name = payload.name.strip()

        if payload.is_active is not None:
            db_project.is_active = payload.is_active

        if payload.description is not None:
            db_project.description = payload.description.strip() or None

        if getattr(payload, "retention_days", None) is not None:
            db_project.retention_days = payload.retention_days

        if payload.event_configs is not None:
            existing_events_res = await db.execute(select(EventConfig).where(EventConfig.project_id == project_id))
            existing_events = {e.event_type: e for e in existing_events_res.scalars().all()}
            
            allowed_events_list = []
            for event in payload.event_configs:
                normalized_event = normalize_event_config_payload(event)
                event_type = normalized_event["event_type"]
                allowed_events_list.append(event_type)
                
                if event_type in existing_events:
                    db_event = existing_events[event_type]
                    db_event.target_url = normalized_event["target_url"]
                    db_event.metadata_json = normalized_event["metadata_json"]
                    db_event.is_active = getattr(event, "is_active", True)
                    db_event.retention_days = normalized_event.get("retention_days")
                    db_event.delete_time = normalized_event.get("delete_time")
                    db_event.payload_keys = normalized_event.get("payload_keys") or None
                    db_event.payload_types = normalized_event.get("payload_types") or None
                    db_event.filters = normalized_event.get("filters") or None
                else:
                    db_event = EventConfig(
                        project_id=project_id,
                        event_type=event_type,
                        target_url=normalized_event["target_url"],
                        metadata_json=normalized_event["metadata_json"],
                        is_active=getattr(event, "is_active", True),
                        retention_days=normalized_event.get("retention_days"),
                        delete_time=normalized_event.get("delete_time"),
                        payload_keys=normalized_event.get("payload_keys") or None,
                        payload_types=normalized_event.get("payload_types") or None,
                        filters=normalized_event.get("filters") or None,
                    )
                    db.add(db_event)
            
            for event_type, db_event in existing_events.items():
                if event_type not in allowed_events_list:
                    await db.delete(db_event)
        else:
            allowed_events_list = [
                event_config.event_type for event_config in db_project.event_configs if getattr(event_config, "is_active", True)
            ]

        await db.commit()
        await db.refresh(db_project)

        try:
            from  app.services.project_service import refresh_project_cache
            await refresh_project_cache(project_id, db, redis_conn)
        except Exception as redis_err:
            logger.warning("Redis cache synchronization skipped: %s", redis_err)

        return {
            "id": project_id,
            "name": db_project.name,
            "description": db_project.description,
            "is_active": db_project.is_active,
            "retention_days": db_project.retention_days,
            "company_id": company_id,
            "created_at": db_project.created_at,
            "updated_at": db_project.updated_at,
        }

    except HTTPException:
        await db.rollback()
        raise
    except Exception as e:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to update project: {str(e)}"
        )


@router.delete("/{project_id}", response_model=dict)
async def delete_project(
    project_id: int,
    db: AsyncSession = Depends(get_db),
    redis_conn = Depends(get_redis),
    current_company = Depends(get_current_company)
):
    try:
        company_id = current_company.id
        result = await db.execute(
            select(Project).where(Project.id == project_id, Project.company_id == company_id)
        )
        db_project = result.scalars().first()
        if db_project is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

        await db.delete(db_project)
        await db.commit()
        await redis_conn.delete(f"auth:project_{project_id}")
        return {"message": "Project deleted successfully.", "id": project_id}
    except HTTPException:
        await db.rollback()
        raise
    except Exception as e:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to delete project: {str(e)}"
        )


@router.get("/refresh_keys/{project_id}", response_model=ProjectResponse)
async def new_api_and_secret_generation(
    project_id: int,
    regenerate: bool = False,
    db: AsyncSession = Depends(get_db),
    redis_conn = Depends(get_redis),
    current_company = Depends(get_current_company)
):
    try:
        company_id = current_company.id
        result = await db.execute(
            select(Project).where(Project.id == project_id, Project.company_id == company_id)
        )
        db_project = result.scalars().first()
        if db_project is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

        redis_key = f"keys:project_{project_id}"
        if not regenerate:
            try:
                cached_keys_raw = await redis_conn.get(redis_key)
                if cached_keys_raw:
                    cached_keys = json.loads(cached_keys_raw)
                    if cached_keys.get("api_key") and cached_keys.get("secret_key") == db_project.secret_key:
                        return {
                            "id": project_id,
                            "name": db_project.name,
                            "description": db_project.description,
                            "is_active": db_project.is_active,
                            "company_id": company_id,
                            "api_key": cached_keys["api_key"],
                            "secret_key": db_project.secret_key,
                            "created_at": db_project.created_at,
                            "updated_at": db_project.updated_at
                        }
            except Exception as e:
                logger.warning("Failed to fetch cached keys for project %s: %s", project_id, e)

        # Generate 4-part encrypted API key and hashed secret via WebhookSecurity
        new_client_api_key, new_hashed_secret = WebhookSecurity.generate_raw_and_hash_key(
            project_id=project_id,
            company_id=company_id
        )
        new_secret_key = WebhookSecurity.generate_webhook_secret()

        db_project.hashed_secret = new_hashed_secret
        db_project.secret_key = new_secret_key
        await db.commit()
        await db.refresh(db_project)

        try:
            from app.services.project_service import refresh_project_cache
            await refresh_project_cache(project_id, db, redis_conn)
            await redis_conn.set(redis_key, json.dumps({
                "api_key": new_client_api_key,
                "secret_key": db_project.secret_key,
                "project_id": project_id,
                "company_id": company_id
            }))
        except Exception as redis_err:
            logger.warning("Redis cache synchronization skipped: %s", redis_err)

        return {
            "id": project_id,
            "name": db_project.name,
            "description": db_project.description,
            "is_active": db_project.is_active,
            "company_id": company_id,
            "api_key": new_client_api_key,
            "secret_key": new_secret_key,
            "created_at": db_project.created_at,
            "updated_at": db_project.updated_at
        }

    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to generate new API and secret keys: {str(e)}"
        )




@router.post("/{project_id}/purge")
@router.post("/purge/{project_id}")
async def purge_project_data(
    project_id: int,
    db: AsyncSession = Depends(get_db),
    current_company = Depends(get_current_company)
):
    try:
        company_id = current_company.id
        result = await db.execute(
            select(Project).where(Project.id == project_id, Project.company_id == company_id)
        )
        db_project = result.scalars().first()
        if db_project is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

        # Execute total wipe of historical logs and events for this project
        res = await execute_project_pruning(db, project_id, override_policy={"retention_mode": "all_historical"})
        return {
            "status": "purged",
            "message": f"All historical webhook delivery logs and events purged successfully for project #{project_id}.",
            "deleted_logs": res.get("deleted_logs", 0),
            "deleted_events": res.get("deleted_events", 0),
        }
    except HTTPException:
        raise
    except Exception as e:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to purge project data: {str(e)}"
        )


class TestFilterRequest(BaseModel):
    filters: Any = []
    payload: Dict[str, Any] = {}
    headers: Optional[Dict[str, Any]] = None
    query_params: Optional[Dict[str, Any]] = None


@router.post("/test-filter")
async def test_filter_evaluation(
    request: TestFilterRequest,
    current_company = Depends(get_current_company)
):
    """
    Evaluates dynamic filter rules against sample payload/headers in real-time.
    Returns overall pass/fail status plus detailed evaluation per rule.
    """
    from app.utils.filter_engine import evaluate_filters, evaluate_single_rule

    filters_config = request.filters
    payload = request.payload or {}
    headers = request.headers or {}
    query_params = request.query_params or {}

    overall_passed, overall_reason = evaluate_filters(
        filters_config=filters_config,
        payload=payload,
        headers=headers,
        query_params=query_params
    )

    # Extract rules list for individual breakdown
    rules = []
    if isinstance(filters_config, list):
        rules = filters_config
    elif isinstance(filters_config, dict):
        rules = filters_config.get("rules", [])

    evaluations = []
    for r in rules:
        if isinstance(r, dict) and r.get("property"):
            rule_passed, rule_reason = evaluate_single_rule(r, payload, headers, query_params)
            evaluations.append({
                "rule": r,
                "passed": rule_passed,
                "reason": rule_reason
            })

    return {
        "passed": overall_passed,
        "reason": overall_reason,
        "rules_count": len(evaluations),
        "evaluations": evaluations
    }