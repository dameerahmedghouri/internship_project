from typing import Any, Dict


from typing import Any, Dict, Optional
from sqlalchemy.future import select
import json
import logging

logger = logging.getLogger("project_cache")


def _coerce_string_list(value: Any) -> list:
    if isinstance(value, list):
        return [item.strip() for item in value if isinstance(item, str) and item.strip()]
    if isinstance(value, str):
        return [item.strip() for item in value.split(",") if item.strip()]
    return []


def _get_value(event: Any, attribute: str) -> Any:
    if isinstance(event, dict):
        return event.get(attribute)
    return getattr(event, attribute, None)


def normalize_event_config_payload(event: Any) -> Dict[str, Any]:
    metadata = {}
    if isinstance(event, dict):
        metadata = dict(event.get("metadata_json") or {})
    elif getattr(event, "metadata_json", None):
        metadata = dict(event.metadata_json or {})

    candidate_urls = []
    raw_target_urls = _get_value(event, "target_urls")
    if raw_target_urls:
        candidate_urls = [item.strip() for item in raw_target_urls if isinstance(item, str) and item.strip()]

    if not candidate_urls:
        raw_target_url = _get_value(event, "target_url")
        if isinstance(raw_target_url, str) and raw_target_url.strip():
            candidate_urls = [raw_target_url.strip()]

    metadata["urls"] = candidate_urls

    payload_keys = _coerce_string_list(_get_value(event, "payload_keys") or _get_value(event, "payload_key"))
    payload_types = _coerce_string_list(_get_value(event, "payload_types") or _get_value(event, "payload_type"))
    metadata["payload_keys"] = payload_keys
    metadata["payload_types"] = payload_types
    metadata["retention_days"] = _get_value(event, "retention_days")
    metadata["delete_time"] = _get_value(event, "delete_time")

    event_type = _get_value(event, "event_type")
    normalized_event_type = event_type.strip() if isinstance(event_type, str) else event_type

    filters = _get_value(event, "filters")
    if filters is not None:
        metadata["filters"] = filters

    # EDS Enterprise Metadata fields
    for field_name in ("rate_limit", "auth", "transform", "delay", "retry_policy", "destination_name", "destination_type"):
        val = _get_value(event, field_name)
        if val is not None:
            metadata[field_name] = val

    return {
        "event_type": normalized_event_type,
        "target_url": candidate_urls[0] if candidate_urls else "",
        "metadata_json": metadata,
        "payload_keys": payload_keys,
        "payload_types": payload_types,
        "filters": filters,
        "retention_days": _get_value(event, "retention_days"),
        "delete_time": _get_value(event, "delete_time"),
    }


async def refresh_project_cache(project_id: int, db_session, redis_client=None) -> dict:
    """
    Fetches the project and all active event configs from PostgreSQL,
    builds the expanded auth:project_{project_id} JSON payload,
    stores it in Redis, and returns the payload.
    """
    from  app.models.project import Project
    from  app.models.event_config import EventConfig

    # 1. Fetch project
    proj_result = await db_session.execute(
        select(Project).where(Project.id == project_id)
    )
    project = proj_result.scalars().first()
    if not project:
        # If project does not exist, delete cache
        if redis_client is not None:
            try:
                await redis_client.delete(f"auth:project_{project_id}")
            except Exception as e:
                logger.warning("Failed to delete stale cache for project %s: %s", project_id, e)
        else:
            try:
                from  app.services.redis_client import get_redis_client
                rc = await get_redis_client()
                try:
                    await rc.delete(f"auth:project_{project_id}")
                finally:
                    await rc.close()
            except Exception as e:
                logger.warning("Failed to delete stale cache for project %s: %s", project_id, e)
        return {}

    # 2. Fetch active event configs for the project
    ec_result = await db_session.execute(
        select(EventConfig).where(
            EventConfig.project_id == project_id,
            EventConfig.is_active == True
        )
    )
    event_configs = ec_result.scalars().all()

    # 3. Build allowed_events list and event_configs map
    allowed_events_list = [ec.event_type for ec in event_configs]

    event_configs_map = {}
    for ec in event_configs:
        event_configs_map[ec.event_type] = {
            "id": ec.id,
            "event_type": ec.event_type,
            "target_url": ec.target_url,
            "metadata_json": ec.metadata_json,
            "payload_keys": ec.payload_keys,
            "payload_types": ec.payload_types,
            "filters": getattr(ec, "filters", None),
            "is_active": ec.is_active
        }

    redis_payload = {
        "project_id": project.id,
        "company_id": project.company_id,
        "hashed_secret": project.hashed_secret,
        "secret_key": project.secret_key,
        "is_active": project.is_active,
        "allowed_events": allowed_events_list,
        "event_configs": event_configs_map
    }

    # 4. Save to Redis
    should_close = False
    if redis_client is None:
        try:
            from  app.services.redis_client import get_redis_client
            redis_client = await get_redis_client()
            should_close = True
        except Exception as e:
            logger.warning("Could not get redis client in refresh_project_cache: %s", e)
            redis_client = None

    if redis_client:
        try:
            redis_auth_key = f"auth:project_{project_id}"
            await redis_client.set(name=redis_auth_key, value=json.dumps(redis_payload))
        except Exception as redis_err:
            logger.warning("Redis engine sync skipped on refresh_project_cache: %s", redis_err)
        finally:
            if should_close:
                try:
                    await redis_client.close()
                except Exception:
                    pass

    return redis_payload


def extract_discovered_keys(obj: Any, prefix: str = "") -> list:
    """
    Recursively extracts dot-notated paths and their data types from arbitrary JSON payloads.
    Example:
      {"ref": "refs/heads/main", "repository": {"name": "core-backend"}}
      -> [{"key": "ref", "label": "ref", "type": "string"}, {"key": "repository.name", "label": "repository.name", "type": "string"}]
    """
    keys = []
    if not isinstance(obj, dict):
        return keys

    for k, v in obj.items():
        if not isinstance(k, str) or not k.strip():
            continue
        clean_key = k.strip()
        full_path = f"{prefix}.{clean_key}" if prefix else clean_key

        if isinstance(v, dict) and v:
            keys.extend(extract_discovered_keys(v, full_path))
        else:
            val_type = "string"
            if isinstance(v, bool):
                val_type = "boolean"
            elif isinstance(v, (int, float)):
                val_type = "number"
            elif isinstance(v, list):
                val_type = "array"
                if v and isinstance(v[0], dict):
                    keys.extend(extract_discovered_keys(v[0], f"{full_path}.0"))
            elif v is None:
                val_type = "null"

            keys.append({
                "key": full_path,
                "label": full_path,
                "type": val_type
            })
    return keys


async def auto_learn_event_schema(event_config_id: Optional[int], payload: Any, project_id: Optional[int] = None):
    """
    Background Task: Automatically discovers new JSON keys from live incoming webhook hits
    and merges them into EventConfig metadata & schema without blocking the gateway.
    """
    if not isinstance(payload, dict):
        return

    new_discovered = extract_discovered_keys(payload)
    if not new_discovered:
        return

    from database import get_db
    from app.models.event_config import EventConfig

    try:
        async for db_session in get_db():
            target_ec = None
            if event_config_id:
                target_ec = await db_session.get(EventConfig, event_config_id)
            elif project_id:
                res = await db_session.execute(
                    select(EventConfig).where(EventConfig.project_id == project_id, EventConfig.is_active == True)
                )
                target_ec = res.scalars().first()

            if not target_ec:
                break

            meta = dict(target_ec.metadata_json or {})
            existing_discovered = list(meta.get("discovered_keys") or [])
            existing_key_names = {item.get("key") for item in existing_discovered if isinstance(item, dict)}

            updated = False
            for item in new_discovered:
                if item["key"] not in existing_key_names:
                    existing_discovered.append(item)
                    existing_key_names.add(item["key"])
                    updated = True

            if updated:
                meta["discovered_keys"] = existing_discovered
                target_ec.metadata_json = meta
                target_ec.payload_keys = [k["key"] for k in existing_discovered]
                target_ec.payload_types = [k["type"] for k in existing_discovered]
                await db_session.commit()
                logger.info("Auto-learned %d schema keys for EventConfig #%d", len(existing_discovered), target_ec.id)
            break
    except Exception as err:
        logger.warning("Auto-learn schema background task skipped for config #%s: %s", event_config_id, err)


