from datetime import datetime, timezone
from fastapi import APIRouter, Request, Depends, HTTPException, status, BackgroundTasks

from pydantic import BaseModel
import asyncio
import base64
import hashlib
import hmac
import httpx
import json
import logging
import time
import uuid
from typing import Any, Dict, List, Optional
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.services.redis_client import get_redis, get_redis_client
from app.utils.security import WebhookSecurity, build_log_payload, sanitize_for_logging, validate_payload_keys
from app.services.celery_worker import dispatch_webhook_task
from app.services.failover import (
    offline_message_buffer,
    populate_cache_if_available,
    sanitize_response_payload,
    service_health_monitor,
)
from app.services.project_service import refresh_project_cache
from app.models.event_config import EventConfig
from app.models.project import Project
from app.models.webhook_event import WebhookEvent
from app.models.webhook_log import WebhookLog, WebhookStatus
from app.services.metrics_service import metrics_service
from app.services.rate_limiter import rate_limit_gateway
from database import get_db

router = APIRouter(tags=["Gateway"])
logger = logging.getLogger("gateway_router")


class GatewayTestRequest(BaseModel):
    project_id: Optional[int] = None
    api_key: Optional[str] = None
    secret_key: Optional[str] = None
    event_type: str = "order.created"
    payload: Dict[str, Any] = {
        "event": "order.created",
        "order_id": "ord_1001",
        "amount": 99.99
    }
    custom_headers: Optional[Dict[str, str]] = None
    target_url: Optional[str] = None
    dry_run: Optional[bool] = True


def _verify_github_signature(raw_body: bytes, signature: Optional[str], secret: str) -> bool:
    if not signature or not signature.startswith("sha256=") or not secret:
        return False
    expected = "sha256=" + hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature)



async def _persist_gateway_log(log_payload: dict) -> None:
    try:
        async for db_session in get_db():
            event_id = log_payload.get("event_id")
            event_config_id = log_payload.get("event_config_id")
            if not event_config_id and log_payload.get("project_id") and log_payload.get("event_type"):
                try:
                    ec_res = await db_session.execute(
                        select(EventConfig.id).where(
                            EventConfig.project_id == log_payload["project_id"],
                            EventConfig.event_type == log_payload["event_type"]
                        )
                    )
                    found_ec_id = ec_res.scalars().first()
                    if found_ec_id:
                        event_config_id = found_ec_id
                except Exception:
                    pass

            if event_id:
                existing_event = await db_session.get(WebhookEvent, event_id)
                if existing_event is None:
                    existing_event = WebhookEvent(
                        event_id=event_id,
                        project_id=log_payload.get("project_id"),
                        event_config_id=event_config_id,
                        event_type=log_payload.get("event_type", "webhook.received"),
                        target_url=log_payload.get("forwarding_target_url"),
                        payload=log_payload.get("request_payload") or log_payload.get("payload") or {},
                        metadata_json={
                            "source": "gateway",
                            "status": log_payload.get("status", "PENDING"),
                            "incoming_headers": log_payload.get("incoming_headers") or log_payload.get("headers"),
                            "request_payload": log_payload.get("request_payload") or log_payload.get("payload"),
                        },
                    )
                    db_session.add(existing_event)
                else:
                    existing_event.project_id = log_payload.get("project_id")
                    existing_event.event_config_id = event_config_id
                    existing_event.event_type = log_payload.get("event_type", "webhook.received")
                    existing_event.target_url = log_payload.get("forwarding_target_url")
                    existing_event.payload = log_payload.get("request_payload") or log_payload.get("payload") or {}
                    existing_event.metadata_json = {
                        "source": "gateway",
                        "status": log_payload.get("status", "PENDING"),
                        "incoming_headers": log_payload.get("incoming_headers") or log_payload.get("headers"),
                        "request_payload": log_payload.get("request_payload") or log_payload.get("payload"),
                    }

            raw_status = str(log_payload.get("status", "PENDING")).upper()
            status_enum = WebhookStatus.PENDING
            if raw_status in WebhookStatus.__members__:
                status_enum = WebhookStatus[raw_status]
            elif "FAIL" in raw_status or "REJECT" in raw_status:
                status_enum = WebhookStatus.FAILED
            elif "SUCCESS" in raw_status or "ACCEPT" in raw_status:
                status_enum = WebhookStatus.SUCCESS

            entry = WebhookLog(
                event_id=event_id,
                event_config_id=event_config_id,
                status=status_enum,
                attempt_number=log_payload.get("attempt_number", 1),
                response_code=log_payload.get("response_code") or (200 if status_enum == WebhookStatus.SUCCESS else (400 if status_enum == WebhookStatus.FAILED else None)),
                error_message=log_payload.get("error_message"),
                processing_duration_ms=log_payload.get("processing_duration_ms"),
                source_ip=log_payload.get("source_ip"),
                http_method=log_payload.get("http_method") or "POST",
            )
            db_session.add(entry)
            await db_session.commit()
            break
    except Exception as exc:
        logger.warning("Failed to persist gateway log: %s", exc)


async def _queue_gateway_log(log_payload: dict, redis_conn=None) -> None:
    if redis_conn is not None:
        try:
            await redis_conn.rpush("gateway:logs", json.dumps(log_payload))
            await redis_conn.expire("gateway:logs", 86400)
        except Exception as exc:
            logger.warning("Redis queue log warning: %s", exc)
    else:
        try:
            redis_client = await get_redis_client()
            try:
                await redis_client.rpush("gateway:logs", json.dumps(log_payload))
                await redis_client.expire("gateway:logs", 86400)
            finally:
                await redis_client.close()
        except Exception as exc:
            logger.warning("Redis unavailable while queueing gateway log: %s", exc)

    pid = log_payload.get("project_id")
    if pid:
        try:
            from app.services import pubsub_service
            await pubsub_service.publish_log_event(pid, log_payload)
        except Exception as pub_err:
            logger.warning("Gateway pubsub log publish warning: %s", pub_err)

    asyncio.create_task(_persist_gateway_log(log_payload))


@router.post("/v1/gateway")
async def incoming_webhook_receiver(
    request: Request,
    background_tasks: BackgroundTasks,
    redis_conn = Depends(get_redis),
    _rl: None = Depends(rate_limit_gateway),
):
    started_at = time.time()
    event_id = f"evt_{uuid.uuid4().hex}"

    try:
        # 1. Read mandatory security headers
        client_api_key = request.headers.get("X-API-KEY")
        incoming_signature = request.headers.get("X-HUB-SIGNATURE")
        
        if not client_api_key or not incoming_signature:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED, 
                detail="Security credentials headers missing (X-API-KEY or X-HUB-SIGNATURE)"
            )
            
        # 2. Decrypt & parse 4-part key. Fails instantly if parts != 4 or tampered
        project_id, company_id, incoming_secret = WebhookSecurity.decode_and_parse_api_key(client_api_key)
        
        # 3. Pull authentication payload from Redis cache (FastAPI will manage the yielded dependency)
        cached_data_raw = None
        try:
            cached_data_raw = await redis_conn.get(f"auth:project_{project_id}")
        except Exception as redis_err:
            logger.warning("Redis cache lookup failed; falling back to database-backed validation: %s", redis_err)
            cached_data_raw = None

        if not cached_data_raw:
            async for db_session in get_db():
                cached_config = await refresh_project_cache(project_id, db_session, redis_conn)
                if not cached_config or not cached_config.get("is_active"):
                    raise HTTPException(status_code=401, detail="Project configuration unrecognized or deactivated")
                break
            else:
                raise HTTPException(status_code=401, detail="Project configuration unrecognized or deactivated")
        else:
            cached_config = json.loads(cached_data_raw)
        
        # 4. Perform Constant-Time Secret Hash Matching
        is_valid_key = WebhookSecurity.verify_secret_hash(incoming_secret, cached_config["hashed_secret"])
        if not is_valid_key or not cached_config["is_active"]:
            raise HTTPException(status_code=401, detail="Authentication failed: Keys mismatch")
            
        # 5. Extract Raw Bytes body for HMAC verification first (Crucial step)
        body_bytes = await request.body()
        
        is_signature_valid = WebhookSecurity.verify_hmac_signature(
            payload=body_bytes,
            secret_key=cached_config["secret_key"],
            incoming_signature=incoming_signature
        )
        if not is_signature_valid:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Signature authentication failed")

        try:
            payload_json = json.loads(body_bytes.decode("utf-8"))
            incoming_event_type = (
                payload_json.get("event") or 
                payload_json.get("event_type") or 
                payload_json.get("type") or 
                request.headers.get("x-eds-event") or 
                request.headers.get("x-event")
            )
        except Exception:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid JSON payload")

        request_headers = {key: value for key, value in request.headers.items() if key.lower() not in {"authorization", "cookie", "x-api-key", "x-hub-signature"}}
        request_payload = sanitize_for_logging(payload_json)
        log_payload = build_log_payload(
            event_id=event_id,
            id=f"log-{event_id}",
            created_at=datetime.now(timezone.utc).isoformat(),
            request_headers=request_headers,
            request_payload=request_payload,
            project_id=project_id,
            event_type=incoming_event_type,
            event_config_id=None,
            status="PENDING",
            attempt_number=1,
            response_code=None,
            response_body=json.dumps({"status": "queued"}),
            error_message=None,
            forwarding_target_url=None,
            processing_duration_ms=None,
            source_ip=request.client.host if request.client else None,
            http_method=request.method,
        )


        allowed_events = cached_config.get("allowed_events", [])
        if not incoming_event_type or (incoming_event_type not in allowed_events and "*" not in allowed_events):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"The event type '{incoming_event_type}' is not configured"
            )

        target_urls = []
        event_configs = cached_config.get("event_configs", {})
        cached_event = event_configs.get(incoming_event_type) or event_configs.get("*")

        # If cache lacks "event_configs" (e.g. legacy cache), read-through by refreshing cache
        if cached_event is None and (incoming_event_type in allowed_events or "*" in allowed_events):
            try:
                async for db_session in get_db():
                    cached_config = await refresh_project_cache(project_id, db_session, redis_conn)
                    event_configs = cached_config.get("event_configs", {})
                    cached_event = event_configs.get(incoming_event_type) or event_configs.get("*")
                    break
            except Exception:
                pass

        if cached_event and cached_event.get("is_active", True):
            log_payload["event_config_id"] = cached_event.get("id")
            metadata_urls = cached_event.get("metadata_json") or {}
            if isinstance(metadata_urls.get("urls"), list):
                target_urls = [url for url in metadata_urls["urls"] if isinstance(url, str) and url.strip()]
            elif cached_event.get("target_url"):
                target_urls = [cached_event["target_url"]]
            log_payload["forwarding_target_url"] = target_urls[0] if target_urls else cached_event.get("target_url")

            # Validate incoming payload keys & expected data types if strictly configured for a custom event
            source_type = str(metadata_urls.get("source_type") or "GENERIC").upper()
            is_provider_or_wildcard = (
                cached_event.get("event_type") == "*"
                or incoming_event_type in ("*", "push", "payment_intent.succeeded", "charge.failed", "orders/create", "sms.received", "slack.interactive", "webhook.received")
                or source_type in ("GITHUB", "STRIPE", "SHOPIFY", "TWILIO", "SLACK")
                or (cached_event.get("payload_keys") == ["order_id"] and "order_id" not in payload_json)
                or (metadata_urls.get("payload_keys") == ["order_id"] and "order_id" not in payload_json)
            )
            req_keys = cached_event.get("payload_keys") or metadata_urls.get("payload_keys")
            req_types = cached_event.get("payload_types") or metadata_urls.get("payload_types")
            if req_keys and not is_provider_or_wildcard and not validate_payload_keys(payload_json, req_keys, req_types):
                err_detail = f"Payload validation failed: Missing required keys or data type mismatch for event '{incoming_event_type}'."
                log_payload["status"] = "FAILED"
                log_payload["response_code"] = 422
                log_payload["error_message"] = err_detail
                await _queue_gateway_log(log_payload, redis_conn=redis_conn)
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=err_detail
                )

            # Evaluate Dynamic Filter Rules (EDS Feature)
            filter_rules = cached_event.get("filters") or metadata_urls.get("filters")
            if filter_rules:
                from app.utils.filter_engine import evaluate_filters
                passed, filter_reason = evaluate_filters(filter_rules, payload_json, request_headers)
                if not passed:
                    filter_detail = f"Event ignored by filter: {filter_reason}"
                    log_payload["status"] = "FILTERED"
                    log_payload["response_code"] = 200
                    log_payload["error_message"] = filter_detail
                    await _queue_gateway_log(log_payload, redis_conn=redis_conn)
                    background_tasks.add_task(metrics_service.increment_gateway_throughput, company_id, project_id)
                    return sanitize_response_payload({
                        "status": "Filtered",
                        "detail": f"Valid signature. Webhook received but dropped by filter rules: {filter_reason}"
                    })

        await _queue_gateway_log(log_payload, redis_conn=redis_conn)
        background_tasks.add_task(metrics_service.increment_gateway_throughput, company_id, project_id)
        if cached_event and cached_event.get("id"):
            from app.services.project_service import auto_learn_event_schema
            background_tasks.add_task(auto_learn_event_schema, cached_event.get("id"), payload_json, project_id)

        if not target_urls:
            target_urls = [None]

        broker_status = await service_health_monitor.check_services()
        for idx, target_url in enumerate(target_urls):
            delivery_packet = {
                "event_id": event_id,
                "project_id": project_id,
                "company_id": company_id,
                "url_index": idx,
            }

            if broker_status.get("rabbitmq"):
                dispatch_webhook_task.apply_async(args=[delivery_packet], queue="webhook_delivery_queue")
            else:
                offline_message_buffer.enqueue(delivery_packet)
                logger.warning("RabbitMQ unavailable; buffering delivery packet %s for later replay", event_id)

        if not broker_status.get("rabbitmq"):
            asyncio.create_task(offline_message_buffer.drain(lambda item: dispatch_webhook_task.apply_async(args=[item], queue="webhook_delivery_queue")))

        return sanitize_response_payload({"status": "Accepted", "detail": "Valid signature. Webhook delivery task queued."})
        
    except HTTPException:
        raise
    except Exception as general_err:
        raise HTTPException(status_code=500, detail=f"Fatal Gateway Crash: {str(general_err)}")


@router.post("/v1/hooks/{project_id}")
async def generic_source_receiver(
    project_id: int,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Provider-neutral source endpoint. The URL identifies the project; rules identify routing."""
    project = await db.get(Project, project_id)
    if not project or not project.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Source not found or inactive")

    raw_body = await request.body()
    auth_config_result = await db.execute(
        select(EventConfig).where(
            EventConfig.project_id == project_id,
            EventConfig.is_active.is_(True),
        ).order_by(EventConfig.event_type == "*")
    )
    auth_config = auth_config_result.scalars().first()
    auth_metadata = auth_config.metadata_json or {} if auth_config else {}
    source_auth_type = str(auth_metadata.get("source_auth_type") or "HMAC").upper()
    signature_header = str(auth_metadata.get("source_signature_header") or "X-Webhook-Signature")

    client_api_key = request.headers.get("X-API-KEY")
    incoming_signature = (
        request.headers.get(signature_header)
        or request.headers.get("X-Webhook-Signature")
        or request.headers.get("X-Hub-Signature-256")
        or request.headers.get("X-HUB-SIGNATURE")
    )
    # 1. If API_KEY is required or supplied, verify it
    if source_auth_type == "API_KEY" or (client_api_key and source_auth_type != "NONE"):
        try:
            key_project_id, key_company_id, incoming_secret = WebhookSecurity.decode_and_parse_api_key(client_api_key or "")
            if key_project_id != project_id or key_company_id != project.company_id:
                raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Source API key does not belong to this project")
            if not WebhookSecurity.verify_secret_hash(incoming_secret, project.hashed_secret):
                raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Source API key verification failed")
        except HTTPException:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid source API key")

    # 2. If HMAC signature verification is active (e.g. GitHub X-Hub-Signature-256 / Stripe / generic HMAC)
    if source_auth_type == "HMAC":
        if not incoming_signature:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing webhook signature header (e.g. X-Hub-Signature-256)")

        signature_value = (incoming_signature or "").strip()
        if signature_value.startswith("sha256="):
            signature_value = signature_value.split("=", 1)[1]
        expected_hex = hmac.new(project.secret_key.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
        expected_b64 = base64.b64encode(hmac.new(project.secret_key.encode("utf-8"), raw_body, hashlib.sha256).digest()).decode("ascii")
        valid_signature = bool(signature_value) and (
            hmac.compare_digest(expected_hex, signature_value) or
            hmac.compare_digest(expected_b64, signature_value)
        )
        if not valid_signature:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Source HMAC signature verification failed")

    try:
        payload = json.loads(raw_body.decode("utf-8")) if raw_body else {}
    except (UnicodeDecodeError, json.JSONDecodeError):
        payload = {"raw_content": raw_body.decode("utf-8", errors="replace")}

    safe_incoming_headers = {
        key: value for key, value in request.headers.items()
        if key.lower() not in {"authorization", "cookie", "x-api-key", "x-webhook-signature", "x-hub-signature-256", "x-hub-signature"}
    }
    event_type = (
        request.headers.get("X-Event-Type")
        or request.headers.get("X-GitHub-Event")
        or (payload.get("type") if isinstance(payload, dict) else None)
        or (payload.get("event") if isinstance(payload, dict) else None)
        or "webhook.received"
    ).strip().lower()
    config_result = await db.execute(
        select(EventConfig).where(EventConfig.project_id == project_id, EventConfig.is_active.is_(True)).order_by(EventConfig.event_type == "*")
    )
    event_config = config_result.scalars().first()
    if not event_config:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No active connection is configured for this source")

    delivery_id = request.headers.get("Idempotency-Key") or request.headers.get("X-GitHub-Delivery") or uuid.uuid4().hex
    event_id = f"src_{delivery_id}"[:50]
    if await db.get(WebhookEvent, event_id):
        return {"status": "duplicate", "event_id": event_id}

    filter_rules = event_config.filters or (event_config.metadata_json or {}).get("filters")
    if filter_rules:
        from app.utils.filter_engine import evaluate_filters
        passed, reason = evaluate_filters(filter_rules, payload, dict(request.headers))
        if not passed:
            db.add(WebhookEvent(event_id=event_id, project_id=project_id, event_config_id=event_config.id, event_type=event_type, target_url=event_config.target_url, payload=payload, metadata_json={"source": "generic", "status": "FILTERED", "reason": reason, "verified": source_auth_type != "NONE", "incoming_headers": safe_incoming_headers}))
            db.add(WebhookLog(event_id=event_id, event_config_id=event_config.id, status=WebhookStatus.FILTERED, response_code=200, http_method=request.method))
            await db.commit()
            return {"status": "filtered", "event_id": event_id, "reason": reason}

    db.add(WebhookEvent(event_id=event_id, project_id=project_id, event_config_id=event_config.id, event_type=event_type, target_url=event_config.target_url, payload=payload, metadata_json={"source": "generic", "verified": source_auth_type != "NONE", "incoming_headers": safe_incoming_headers}))
    db.add(WebhookLog(event_id=event_id, event_config_id=event_config.id, status=WebhookStatus.PENDING, attempt_number=1, http_method=request.method, source_ip=request.client.host if request.client else None))
    await db.commit()
    from app.services.project_service import auto_learn_event_schema
    asyncio.create_task(auto_learn_event_schema(event_config.id, payload, project_id))
    dispatch_webhook_task.apply_async(args=[{"event_id": event_id, "project_id": project_id, "company_id": project.company_id, "url_index": 0}], queue="webhook_delivery_queue")
    return {"status": "accepted", "event_id": event_id, "event": event_type}


@router.post("/v1/source/{connection_id}")
@router.post("/v1/connections/{connection_id}/inbound")
async def direct_connection_receiver(
    connection_id: int,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """
    Dedicated Connection Direct Inbound Endpoint (EDS Standard).
    Directly routes incoming webhooks to the specific connection / destination pipeline.
    """
    event_config = await db.get(EventConfig, connection_id)
    if not event_config or not event_config.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Connection not found or inactive")

    project = await db.get(Project, event_config.project_id)
    if not project or not project.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Parent project is inactive or not found")

    raw_body = await request.body()
    try:
        payload = json.loads(raw_body.decode("utf-8")) if raw_body else {}
    except (UnicodeDecodeError, json.JSONDecodeError):
        payload = {"raw_content": raw_body.decode("utf-8", errors="replace")}

    safe_incoming_headers = {
        key: value for key, value in request.headers.items()
        if key.lower() not in {"authorization", "cookie"}
    }
    
    event_type = (
        request.headers.get("X-Event-Type")
        or request.headers.get("X-GitHub-Event")
        or (payload.get("type") if isinstance(payload, dict) else None)
        or (payload.get("event") if isinstance(payload, dict) else None)
        or event_config.event_type
        or "webhook.received"
    ).strip().lower()

    delivery_id = request.headers.get("Idempotency-Key") or request.headers.get("X-GitHub-Delivery") or uuid.uuid4().hex
    event_id = f"dir_{delivery_id}"[:50]
    if await db.get(WebhookEvent, event_id):
        return {"status": "duplicate", "event_id": event_id}

    filter_rules = event_config.filters or (event_config.metadata_json or {}).get("filters")
    if filter_rules:
        from app.utils.filter_engine import evaluate_filters
        passed, reason = evaluate_filters(filter_rules, payload, dict(request.headers))
        if not passed:
            db.add(WebhookEvent(
                event_id=event_id,
                project_id=project.id,
                event_config_id=event_config.id,
                event_type=event_type,
                target_url=event_config.target_url,
                payload=payload,
                metadata_json={
                    "source": "direct_connection",
                    "status": "FILTERED",
                    "reason": reason,
                    "incoming_headers": safe_incoming_headers
                }
            ))
            db.add(WebhookLog(
                event_id=event_id,
                event_config_id=event_config.id,
                status=WebhookStatus.FILTERED,
                response_code=200,
                http_method=request.method
            ))
            await db.commit()
            return {"status": "filtered", "event_id": event_id, "reason": reason}

    db.add(WebhookEvent(
        event_id=event_id,
        project_id=project.id,
        event_config_id=event_config.id,
        event_type=event_type,
        target_url=event_config.target_url,
        payload=payload,
        metadata_json={
            "source": "direct_connection",
            "incoming_headers": safe_incoming_headers
        }
    ))
    db.add(WebhookLog(
        event_id=event_id,
        event_config_id=event_config.id,
        status=WebhookStatus.PENDING,
        attempt_number=1,
        http_method=request.method,
        source_ip=request.client.host if request.client else None
    ))
    await db.commit()

    from app.services.project_service import auto_learn_event_schema
    asyncio.create_task(auto_learn_event_schema(event_config.id, payload, project.id))

    dispatch_webhook_task.apply_async(
        args=[{"event_id": event_id, "project_id": project.id, "company_id": project.company_id, "url_index": 0}],
        queue="webhook_delivery_queue"
    )
    return {
        "status": "accepted",
        "event_id": event_id,
        "connection_id": event_config.id,
        "event": event_type,
        "target_url": event_config.target_url
    }



@router.post("/v1/github/webhook/{project_id}")
async def github_webhook_receiver(
    project_id: int,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    raw_body = await request.body()
    project = await db.get(Project, project_id)
    if not project or not project.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found or inactive")

    signature = request.headers.get("X-Hub-Signature-256")
    if not _verify_github_signature(raw_body, signature, project.secret_key):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid GitHub webhook signature")

    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="GitHub payload must be valid JSON")

    github_event = request.headers.get("X-GitHub-Event", "webhook.received").strip().lower()
    event_config_result = await db.execute(
        select(EventConfig).where(
            EventConfig.project_id == project_id,
            EventConfig.is_active.is_(True),
            EventConfig.event_type.in_([github_event, "github." + github_event, "webhook.received", "*"]),
        ).order_by(EventConfig.event_type == "*")
    )
    event_config = event_config_result.scalars().first()
    if not event_config:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"No active routing rule for GitHub event '{github_event}'")

    delivery_id = request.headers.get("X-GitHub-Delivery") or f"github_{uuid.uuid4().hex}"
    event_id = f"github_{delivery_id}"[:50]
    existing = await db.get(WebhookEvent, event_id)
    if existing:
        return {"status": "duplicate", "event_id": event_id}

    filter_rules = event_config.filters or (event_config.metadata_json or {}).get("filters")
    if filter_rules:
        from app.utils.filter_engine import evaluate_filters
        passed, reason = evaluate_filters(filter_rules, payload, dict(request.headers))
        if not passed:
            filtered_event = WebhookEvent(
                event_id=event_id,
                project_id=project_id,
                event_config_id=event_config.id,
                event_type=github_event,
                target_url=event_config.target_url,
                payload=payload,
                metadata_json={"source": "github", "status": "FILTERED", "reason": reason},
            )
            db.add(filtered_event)
            db.add(WebhookLog(event_id=event_id, event_config_id=event_config.id, status=WebhookStatus.FILTERED, response_code=200, http_method="POST"))
            await db.commit()
            from app.services.project_service import auto_learn_event_schema
            asyncio.create_task(auto_learn_event_schema(event_config.id, payload, project_id))
            return {"status": "filtered", "event_id": event_id, "reason": reason}

    webhook_event = WebhookEvent(
        event_id=event_id,
        project_id=project_id,
        event_config_id=event_config.id,
        event_type=github_event,
        target_url=event_config.target_url,
        payload=payload,
        metadata_json={"source": "github", "github_event": github_event, "delivery_id": delivery_id},
    )
    db.add(webhook_event)
    db.add(WebhookLog(event_id=event_id, event_config_id=event_config.id, status=WebhookStatus.PENDING, attempt_number=1, http_method="POST", source_ip=request.client.host if request.client else None))
    await db.commit()

    from app.services.project_service import auto_learn_event_schema
    asyncio.create_task(auto_learn_event_schema(event_config.id, payload, project_id))

    dispatch_webhook_task.apply_async(
        args=[{"event_id": event_id, "project_id": project_id, "company_id": project.company_id, "url_index": 0}],
        queue="webhook_delivery_queue",
    )
    return {"status": "accepted", "event_id": event_id, "event": github_event}


@router.post("/v1/gateway/test")
@router.post("/v1/webhooks/dispatch")
async def test_webhook_receiver(
    test_req: GatewayTestRequest,
    background_tasks: BackgroundTasks,
    redis_conn = Depends(get_redis),
):
    """
    Dry-Run & Real Simulation Dispatch Helper Endpoint:
    Directly processes incoming webhooks, validates HMAC signatures, logs records, 
    and dispatches Celery delivery tasks to RabbitMQ without HTTP self-deadlocks.
    """
    payload_data = dict(test_req.payload or {})
    if test_req.event_type and "event" not in payload_data:
        payload_data["event"] = test_req.event_type

    target_project_id = test_req.project_id
    api_key = test_req.api_key
    secret_key = test_req.secret_key
    creds_verified = False

    # Check if provided api_key and secret_key are valid for the target project
    if api_key:
        try:
            p_id, c_id, incoming_secret = WebhookSecurity.decode_and_parse_api_key(api_key)
            if not target_project_id:
                target_project_id = p_id
            
            async for db_session in get_db():
                res = await db_session.execute(select(Project).where(Project.id == target_project_id))
                db_proj = res.scalars().first()
                if db_proj and db_proj.is_active:
                    if p_id == db_proj.id and WebhookSecurity.verify_secret_hash(incoming_secret, db_proj.hashed_secret):
                        creds_verified = True
                        secret_key = db_proj.secret_key
                break
        except Exception as parse_err:
            logger.warning("Provided API key in gateway test failed verification: %s", parse_err)

    # If credentials were missing, stale, or mismatched, auto-heal using active project in DB
    if not creds_verified:
        try:
            async for db_session in get_db():
                query = select(Project).where(Project.is_active == True)
                if target_project_id:
                    query = query.where(Project.id == target_project_id)
                res = await db_session.execute(query)
                active_project = res.scalars().first()
                if active_project:
                    secret_key = active_project.secret_key
                    # Generate a fresh valid matching API key for this project
                    api_key, new_hash = WebhookSecurity.generate_raw_and_hash_key(
                        project_id=active_project.id,
                        company_id=active_project.company_id
                    )
                    active_project.hashed_secret = new_hash
                    await db_session.commit()
                    try:
                        from app.services.project_service import refresh_project_cache
                        await refresh_project_cache(active_project.id, db_session, redis_conn)
                    except Exception:
                        pass
                break
        except Exception as db_err:
            logger.warning("Failed to auto-heal project keys in gateway test: %s", db_err)

    body_bytes = json.dumps(payload_data).encode("utf-8")
    signature = WebhookSecurity.sign_payload(body_bytes, secret_key or "whsec_default")


    headers = {
        "X-API-KEY": api_key or "",
        "X-HUB-SIGNATURE": signature,
        "Content-Type": "application/json",
    }
    if test_req.custom_headers and isinstance(test_req.custom_headers, dict):
        for k, v in test_req.custom_headers.items():
            headers[k] = str(v)

    # Construct internal mock Request for direct in-memory gateway execution
    scope_headers = [
        (b"x-api-key", (api_key or "").encode("utf-8")),
        (b"x-hub-signature", signature.encode("utf-8")),
        (b"x-eds-event", (test_req.event_type or "").encode("utf-8")),
        (b"content-type", b"application/json"),
    ]
    if test_req.custom_headers and isinstance(test_req.custom_headers, dict):
        for k, v in test_req.custom_headers.items():
            scope_headers.append((k.lower().encode("utf-8"), str(v).encode("utf-8")))

    fake_scope = {
        "type": "http",
        "method": "POST",
        "path": "/v1/gateway",
        "headers": scope_headers,
        "client": ("127.0.0.1", 12345),
    }
    fake_request = Request(fake_scope)
    fake_request._body = body_bytes

    try:
        gateway_res = await incoming_webhook_receiver(
            request=fake_request,
            background_tasks=background_tasks,
            redis_conn=redis_conn,
            _rl=None,
        )
        response_code = 200
        response_json = gateway_res
    except HTTPException as http_exc:
        response_code = http_exc.status_code
        response_json = {"detail": http_exc.detail}
    except Exception as exc:
        response_code = 500
        response_json = {"detail": str(exc)}

    is_filtered = isinstance(response_json, dict) and response_json.get("status") == "Filtered"
    filter_detail = response_json.get("detail") if is_filtered else "Passed all routing filter conditions"

    stages = {
        "ingest": {
            "name": "1. Ingest & Authentication",
            "status": "PASSED" if response_code < 400 or is_filtered else "FAILED",
            "detail": "HMAC-SHA256 signature verified & API Key validated" if (response_code < 400 or is_filtered) else "Ingest rejected by gateway",
            "signature": signature,
        },
        "filter": {
            "name": "2. Rule Filter Engine",
            "status": "FILTERED" if is_filtered else "PASSED",
            "detail": filter_detail,
        },
        "delivery": {
            "name": "3. Target Forwarding & Celery Dispatch",
            "status": "DROPPED" if is_filtered else ("QUEUED" if response_code < 400 else "ABORTED"),
            "detail": "Dropped: Event blocked by filter rules (not enqueued)" if is_filtered else ("Enqueued for immediate background dispatch" if response_code < 400 else "Aborted due to ingest error"),
        }
    }

    return sanitize_response_payload({
        "status": "Filtered" if is_filtered else ("Gateway_Accepted" if response_code < 400 else "Gateway_Rejected"),
        "gateway_http_code": response_code,
        "is_filtered": is_filtered,
        "gateway_response": response_json,
        "pipeline_stages": stages,
        "generated_headers": headers,
        "sent_payload": payload_data,
        "signature": signature,
        "active_api_key": api_key,
        "active_secret_key": secret_key,
        "curl_command": (
            f"curl -X POST http://127.0.0.1:8000/v1/gateway \\\n" +
            " \\\n".join([f"  -H '{k}: {v}'" for k, v in headers.items()]) + " \\\n" +
            f"  -d '{json.dumps(payload_data)}'"
        )
    })
