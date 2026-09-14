import asyncio
import base64
import hashlib
import hmac
import json
import logging
import time
import uuid
from datetime import datetime, timedelta
from typing import Optional
from urllib.parse import unquote, urlparse

import httpx
from celery import Celery, Task
from kombu import Exchange, Queue
from sqlalchemy import select, delete

from config import settings

# Database Layer & Models Mapping
from database import get_db, engine 
from app.models.event_config import EventConfig
from app.models.webhook_log import WebhookLog, WebhookStatus
from app.models.project import Project
from app.models.webhook_event import WebhookEvent
from app.services.metrics_service import metrics_service
from app.utils.security import WebhookSecurity, sanitize_for_logging
from app.services.failover import service_health_monitor, sanitize_response_payload
from app.services.redis_client import get_redis_client
from app.services.project_service import refresh_project_cache
from app.services import pubsub_service

logger = logging.getLogger("celery_worker")

# Initialize Celery System Application
celery_app = Celery("webhook_workers", broker=settings.RABBITMQ_URL)
webhook_exchange = Exchange("webhook_delivery_queue", type="direct")

celery_app.conf.update(
    task_queues=(
        Queue(
            "webhook_delivery_queue", 
            exchange=webhook_exchange,
            routing_key="webhook_delivery_queue",
            queue_arguments={
                "x-message-ttl": 172800000,
                "x-dead-letter-exchange": "webhook_dlx",
                "x-dead-letter-routing-key": "webhook.failed"
            }
        ),
    ),
    task_default_queue="webhook_delivery_queue",
    task_default_exchange="webhook_delivery_queue",
    task_default_routing_key="webhook_delivery_queue",
    task_create_missing_queues=False  
)

# Periodic cleanup: remove webhook logs according to each project's retention policy
celery_app.conf.beat_schedule = {
    'cleanup-old-webhook-logs': {
        'task': 'app.services.celery_worker.cleanup_old_webhook_logs',
        'schedule': 60 * 15,  # run every 15 minutes
    },
}


def _resolve_target_url(target_url: Optional[str], event_config, project_id: int) -> Optional[str]:
    url = (event_config.target_url if event_config and event_config.target_url else None) or target_url
    if not url:
        return None
    url = unquote(str(url))
    if ";" in url:
        urls = [u.strip() for u in url.split(";") if u.strip()]
        url = urls[0] if urls else url
    if not url.startswith("http://") and not url.startswith("https://"):
        # If running in Docker, map relative URLs to the FastAPI container
        url = f"http://backend:8000{url}" if url.startswith("/") else f"http://backend:8000/{url}"
    
    # If the user passed localhost/127.0.0.1 from the frontend, it will fail inside the docker network.
    # We must explicitly map it to the 'backend' container.
    url = url.replace("http://localhost:8000", "http://backend:8000")
    url = url.replace("http://127.0.0.1:8000", "http://backend:8000")
    return url


async def _persist_webhook_log(**kwargs):
    from app.routers.logs import _serialize_log_entry  # local import to avoid circular
    try:
        async for db_session in get_db():
            event_id = kwargs.get("event_id")
            project_id = kwargs.get("project_id")
            company_id = kwargs.get("company_id")
            is_dlq_retry = kwargs.get("is_dlq_retry", False)

            # ── KEY FIX: ALWAYS INSERT a new row per attempt (never upsert) ──────────
            # Previously this code did SELECT then UPDATE, meaning only the FINAL attempt
            # was ever visible in the logs. Now every attempt gets its own DB row with a
            # unique `id` — the full retry sequence (up to 6 rows) becomes visible in UI.
            log_entry = WebhookLog(
                event_id=event_id,
                event_config_id=kwargs.get("event_config_id"),
                status=kwargs.get("status"),
                attempt_number=kwargs.get("attempt_number", 1),
                response_code=kwargs.get("response_code"),
                error_message=kwargs.get("error_message"),
                processing_duration_ms=kwargs.get("processing_duration_ms"),
                source_ip=kwargs.get("source_ip"),
                http_method=kwargs.get("http_method", "POST"),
                is_dlq_retry=is_dlq_retry,
            )
            db_session.add(log_entry)

            # Update target_url on the WebhookEvent in the same session
            target_url_update = kwargs.get("target_url")
            if target_url_update and event_id:
                db_event = await db_session.get(WebhookEvent, event_id)
                if db_event and db_event.target_url != target_url_update:
                    db_event.target_url = target_url_update

            await db_session.commit()

            # ── Redis Pub/Sub: publish the log entry so /ws/logs instantly pushes it ──
            status_val = kwargs.get("status")

            if project_id:
                try:
                    from sqlalchemy.orm import selectinload
                    reload_result = await db_session.execute(
                        select(WebhookLog)
                        .options(selectinload(WebhookLog.event))
                        .where(WebhookLog.id == log_entry.id)
                    )
                    reloaded = reload_result.scalars().first()
                    if reloaded:
                        serialized = _serialize_log_entry(reloaded)
                        await pubsub_service.publish_log_event(project_id, serialized)
                except Exception as pub_exc:
                    logger.warning("Pub/Sub log publish failed: %s", pub_exc)

            # ── Redis Pub/Sub: update metrics and publish snapshot ──
            if status_val in [WebhookStatus.SUCCESS, WebhookStatus.FAILED]:
                if company_id:
                    is_success = (status_val == WebhookStatus.SUCCESS)

                    latency = kwargs.get("processing_duration_ms") or 0.0
                    await metrics_service.record_delivery_result(company_id, is_success, latency, project_id=project_id)

                    # Publish updated metrics snapshot to company and project dashboard subscribers
                    try:
                        snapshot = await metrics_service.get_or_hydrate_metrics(company_id, db_session, project_id=project_id)
                        await pubsub_service.publish_metrics_snapshot(company_id, snapshot, project_id=project_id)
                    except Exception as snap_exc:
                        logger.warning("Metrics snapshot publish failed: %s", snap_exc)

            break
    except Exception as exc:
        logger.exception("Failed to persist webhook log", exc_info=exc)


@celery_app.task(
    bind=True,
    max_retries=5,
    default_retry_delay=16,
    retry_backoff=True,
)
def dispatch_webhook_task(self: Task, delivery_packet: dict = None, *args, **kwargs):
    """
    Main entry point for Celery execution. 
    Handles variable argument capturing to completely avoid positional tracking bugs during retries.
    """
    # 🚀 FIX: Keyword extraction logic if positional index shifts during retry execution
    if delivery_packet is None:
        delivery_packet = kwargs.get("delivery_packet")

    if not delivery_packet:
        raise ValueError("Critical Error: Missing delivery packet context payload inside task lifecycle invocation.")

    try:
        return asyncio.run(orchestrate_webhook_lifecycle(self, delivery_packet))
    except Exception as general_err:
        # Pass structural signals cleanly back to Celery (Retry/Reject commands should never be suppressed)
        if "Retry" in type(general_err).__name__ or "Reject" in type(general_err).__name__:
            raise general_err
        logger.exception("Unexpected crash in worker engine")
        raise general_err


async def orchestrate_webhook_lifecycle(task_instance: Task, delivery_packet: dict):
    # 🚀 Pass-by-Reference Resolution logic
    event_id = delivery_packet.get("event_id")
    url_index = delivery_packet.get("url_index", 0)
    
    project_id = delivery_packet.get("project_id")
    company_id = delivery_packet.get("company_id")
    event_type = delivery_packet.get("event_type")
    data_payload = delivery_packet.get("data_payload")
    target_url = delivery_packet.get("target_url")

    # If this is a minimalist payload, fetch details from the database
    if project_id is None or data_payload is None or event_type is None:
        if not event_id:
            raise ValueError("Critical Error: Missing event_id in minimalist delivery packet.")
        
        db_event = None
        db_exc = None
        try:
            async for db_session in get_db():
                db_event = await db_session.get(WebhookEvent, event_id)
                break
        except Exception as db_err:
            logger.error("Failed to query WebhookEvent from DB in worker: %s", db_err)
            db_exc = db_err

        if not db_event:
            # Resolve potential FastAPI database transaction commit race condition
            if task_instance.request.retries < task_instance.max_retries:
                logger.warning(
                    "Event %s not found in database or DB query failed; retrying task (attempt %s).",
                    event_id, task_instance.request.retries + 1
                )
                raise task_instance.retry(
                    args=[],
                    kwargs={"delivery_packet": delivery_packet},
                    countdown=2,
                    exc=db_exc or ValueError(f"WebhookEvent record with ID {event_id} not found in database yet.")
                )
            else:
                raise db_exc or ValueError(f"WebhookEvent with ID {event_id} not found after maximum retries.")

        project_id = db_event.project_id
        event_type = db_event.event_type
        data_payload = db_event.payload
        
        # Always resolve target URL dynamically from the active cache/db config
        target_url = None
        
        # Extract headers from the event metadata
        if db_event.metadata_json and isinstance(db_event.metadata_json, dict):
            metadata_headers = db_event.metadata_json.get("incoming_headers")
            if metadata_headers:
                delivery_packet["request_headers"] = metadata_headers

    # If company_id is missing, resolve it from project
    if project_id and not company_id:
        try:
            async for db_session in get_db():
                proj_record = await db_session.get(Project, project_id)
                if proj_record:
                    company_id = proj_record.company_id
                break
        except Exception as c_err:
            logger.warning("Failed to resolve company_id in worker: %s", c_err)

    if not event_id:
        unique_timestamp = int(time.time() * 1000)
        event_id = f"evt_{unique_timestamp}_{uuid.uuid4().hex[:8]}"
        delivery_packet["event_id"] = event_id

    is_dlq_retry = delivery_packet.get("is_dlq_retry", False) or delivery_packet.get("is_replayed", False)
    if is_dlq_retry:
        base_attempt = int(delivery_packet.get("attempt_number") or 6)
        effective_attempt = base_attempt + task_instance.request.retries
    else:
        effective_attempt = task_instance.request.retries + 1

    try:
        result = await _process_webhook_delivery(
            event_id=event_id,
            project_id=project_id,
            company_id=company_id,
            event_type=event_type,
            data_payload=data_payload,
            target_url=target_url,
            url_index=url_index,
            retry_count=task_instance.request.retries,
            request_headers=delivery_packet.get("request_headers"),
            started_at=delivery_packet.get("started_at", time.time()),
            is_dlq_retry=is_dlq_retry,
            attempt_number=effective_attempt,
        )
    finally:
        # Drop connection pool instances to avoid database bleeding
        await engine.dispose()

    # Evaluation retry phase: Smart Retries with Full Jitter
    if result.get("captured_exception"):
        # If the destination returned a permanent 4xx (e.g. 400 Bad Request, 401 Unauthorized, 404 Not Found, 422)
        # EDS Policy: Do not waste retries on permanent client errors.
        if result.get("is_permanent_error"):
            logger.info("Event %s failed with permanent client error %s; skipping retries.", event_id, result.get("response_code"))
            return {"status": "permanent_failure", "response_code": result.get("response_code"), "reason": str(result["captured_exception"])}

        max_delivery_retries = 4  # 4 retries + 1 initial = 5 attempts total
        if task_instance.request.retries < max_delivery_retries:
            logger.warning(
                "Attempt %s (attempt_number=%s) failed for event %s; scheduling Jittered Celery retry %s/%s",
                task_instance.request.retries + 1,
                effective_attempt,
                event_id,
                task_instance.request.retries + 1,
                max_delivery_retries,
            )
            
            # For retry, preserve all payload structure, target URL, and headers
            retry_packet = dict(delivery_packet)
            retry_packet["event_id"] = event_id
            retry_packet["url_index"] = url_index
            retry_packet["project_id"] = project_id
            retry_packet["company_id"] = company_id
            retry_packet["is_dlq_retry"] = is_dlq_retry
            retry_packet["is_replayed"] = is_dlq_retry
            retry_packet["attempt_number"] = base_attempt if is_dlq_retry else 1
            if result.get("target_url"):
                retry_packet["target_url"] = result["target_url"]
            if data_payload:
                retry_packet["data_payload"] = data_payload
            if event_type:
                retry_packet["event_type"] = event_type

            # AWS Full Jitter Backoff Formula: random between base_delay and exponential limit
            import random
            base_delay = 2.0
            exponential_limit = min(60.0, base_delay * (2 ** task_instance.request.retries))
            retry_delay = round(random.uniform(1.0, exponential_limit), 2)
            
            # If throttled by destination rate limit, ensure delay respects retry_after window
            if result.get("is_rate_limited"):
                retry_delay = max(retry_delay, float(result.get("retry_after", 2)))

            raise task_instance.retry(
                args=[], 
                kwargs={"delivery_packet": retry_packet}, 
                countdown=retry_delay,
                exc=result["captured_exception"]
            )

        # ── 5 attempts exhausted! Route back to DLQ ──────────────────────
        final_attempt_number = effective_attempt
        logger.warning(
            "All 5 attempts exhausted for event %s (project %s); routing to DLQ (attempt %s)",
            event_id,
            project_id,
            final_attempt_number,
        )

        dlq_packet = {
            "event_id": event_id,
            "project_id": project_id,
            "company_id": company_id,
            "event_type": event_type,
            "data_payload": data_payload,
            "target_url": result.get("target_url") or target_url,
            "url_index": url_index,
            "attempt_number": final_attempt_number,
            "is_dlq_retry": is_dlq_retry,
            "failure_reason": str(result["captured_exception"]),
        }
        
        # 1. Reliable direct publish to RabbitMQ DLQ
        dlq_routed = False
        try:
            from app.services.queue_client import rabbitmq_manager
            await rabbitmq_manager.publish_message(
                {
                    "event_id": event_id,
                    "delivery_packet": dlq_packet,
                    "reason": str(result["captured_exception"]),
                },
                routing_key="webhook_dead_letter_queue"
            )
            dlq_routed = True
            logger.info("Event %s routed to DLQ queue via rabbitmq_manager after %s attempts", event_id, final_attempt_number)
        except Exception as q_err:
            logger.warning("rabbitmq_manager DLQ publish failed: %s; trying Celery producer pool", q_err)

        if not dlq_routed:
            try:
                with celery_app.producer_pool.acquire(block=True) as producer:
                    producer.publish(
                        {
                            "event_id": event_id,
                            "delivery_packet": dlq_packet,
                            "reason": str(result["captured_exception"])
                        },
                        exchange="webhook_dlx",
                        routing_key="webhook.failed",
                        serializer="json",
                        retry=True
                    )
                dlq_routed = True
                logger.info("Event %s routed to DLQ via producer pool after %s attempts", event_id, final_attempt_number)
            except Exception as dlq_err:
                logger.exception("Celery native transport also failed to route to DLQ: %s", dlq_err)

        # 2. Notify frontend DLQ subscribers via Redis PubSub
        if company_id:
            try:
                await pubsub_service.publish_dlq_event(company_id, "ADDED", dlq_packet)
            except Exception as ps_err:
                logger.warning("Failed to publish DLQ ADDED event: %s", ps_err)

        return {"status": "failed_and_routed_to_dlq", "reason": str(result["captured_exception"]), "attempts": final_attempt_number}

    logger.info("Worker delivered event %s with status %s", event_id, result["response_code"])
    return sanitize_response_payload({"status": "delivered", "http_status": result["response_code"]})


async def _process_webhook_delivery(
    event_id: str,
    project_id: int,
    company_id: int,
    event_type: str,
    data_payload: dict,
    target_url: Optional[str],
    url_index: int,
    retry_count: int,
    request_headers: Optional[dict] = None,
    started_at: Optional[float] = None,
    is_dlq_retry: bool = False,
    attempt_number: Optional[int] = None,
):
    cur_attempt = attempt_number if attempt_number is not None else (retry_count + 1)
    response_code = 500
    response_text = "Internal Worker Client Error"
    captured_exception = None
    event_config_id = None
    response = None

    # Step 1: Redis-first resolution with DB read-through fallback
    cached_config = None
    redis_client = None
    try:
        import redis.asyncio as aioredis
        from config import settings
        # Instantiate a fresh connection to avoid "Event loop is closed" errors
        # caused by mixing asyncio.run() with a global connection pool
        redis_client = aioredis.from_url(settings.REDIS_URL, decode_responses=True, protocol=2)
        cached_data_raw = await redis_client.get(f"auth:project_{project_id}")
        if cached_data_raw:
            cached_config = json.loads(cached_data_raw)
    except Exception as redis_err:
        logger.warning("Redis cache read failed in worker: %s", redis_err)
    finally:
        if redis_client:
            try:
                await redis_client.close()
            except Exception:
                pass

    # Cache miss or legacy cache without 'event_configs' mapping -> read-through DB query
    if not cached_config or "event_configs" not in cached_config:
        try:
            async for db_session in get_db():
                cached_config = await refresh_project_cache(project_id, db_session)
                break
        except Exception as db_err:
            logger.error("Database fallback failed in worker: %s", db_err)

    # Resolve event configuration from cache payload
    if cached_config:
        cached_event = cached_config.get("event_configs", {}).get(event_type) or cached_config.get("event_configs", {}).get("*")
        if cached_event:
            event_config_id = cached_event.get("id")
            
            # Resolve target URL dynamically
            metadata_urls = cached_event.get("metadata_json") or {}
            urls_list = metadata_urls.get("urls")
            
            resolved_url = None
            if isinstance(urls_list, list) and len(urls_list) > 0:
                if 0 <= url_index < len(urls_list):
                    resolved_url = urls_list[url_index]
                else:
                    resolved_url = urls_list[0]
            elif cached_event.get("target_url"):
                resolved_url = cached_event["target_url"]
                
            if resolved_url:
                target_url = resolved_url

    # Format and normalize resolved URL
    if target_url:
        target_url = unquote(str(target_url))
        if ";" in target_url:
            urls = [u.strip() for u in target_url.split(";") if u.strip()]
            target_url = urls[0] if urls else target_url
        if not target_url.startswith("http://") and not target_url.startswith("https://"):
            target_url = f"http://backend:8000{target_url}" if target_url.startswith("/") else f"http://backend:8000/{target_url}"
            
        # Map localhost to the backend container for Docker networking
        target_url = target_url.replace("http://localhost:8000", "http://backend:8000")
        target_url = target_url.replace("http://127.0.0.1:8000", "http://backend:8000")

    # Update WebhookEvent target_url in DB to match resolved target_url (keeps UI reports consistent)
    if target_url:
        try:
            async for db_session in get_db():
                db_event = await db_session.get(WebhookEvent, event_id)
                if db_event and db_event.target_url != target_url:
                    db_event.target_url = target_url
                    await db_session.commit()
                break
        except Exception as e:
            logger.warning("Failed to update WebhookEvent target_url in DB: %s", e)

    if not target_url:
        response_code = 404
        response_text = f"No target_url configured mapping found for project {project_id}"
        await _persist_webhook_log(
            event_id=event_id,
            event_config_id=event_config_id,
            project_id=project_id,
            company_id=company_id,
            status=WebhookStatus.FAILED,
            attempt_number=cur_attempt,
            response_code=response_code,
            error_message=response_text,
            is_dlq_retry=is_dlq_retry,
        )
        return {"target_url": None, "response_code": response_code, "response_text": response_text, "captured_exception": None}

    # Step 2: Payload Transformation & Header Mutation Engine
    from app.utils.filter_engine import transform_payload
    transform_cfg = metadata_urls.get("transform") or (cached_event.get("transform") if cached_event else None)
    
    transformed_payload, injected_headers = transform_payload(
        data_payload if isinstance(data_payload, dict) else {},
        transform_cfg,
        headers=request_headers,
        event_context={"event_id": event_id, "event_type": event_type}
    )
    final_data = transformed_payload if transform_cfg and transform_cfg.get("enabled", True) else data_payload

    # Step 3: Destination Rate Limiter Check (Token Bucket in Redis)
    rate_limit_cfg = metadata_urls.get("rate_limit") or (cached_event.get("rate_limit") if cached_event else None)
    if rate_limit_cfg and rate_limit_cfg.get("enabled", True):
        rate_limit_val = int(rate_limit_cfg.get("rate") or 10)
        period_sec = 1 if (rate_limit_cfg.get("period") or "second") == "second" else 60
        try:
            import redis.asyncio as aioredis
            rl_redis = aioredis.from_url(settings.REDIS_URL, decode_responses=True, protocol=2)
            rl_key = f"rl:dest:{urlparse(target_url).netloc}:{int(time.time() // period_sec)}"
            usage = await rl_redis.incr(rl_key)
            if usage == 1:
                await rl_redis.expire(rl_key, period_sec + 2)
            await rl_redis.close()
            
            if usage > rate_limit_val:
                response_code = 429
                response_text = f"Destination rate limit exceeded ({rate_limit_val}/{rate_limit_cfg.get('period', 'second')}). Delivery throttled."
                captured_exception = Exception(response_text)
                return {
                    "target_url": target_url,
                    "response_code": response_code,
                    "response_text": response_text,
                    "captured_exception": captured_exception,
                    "is_rate_limited": True,
                    "retry_after": period_sec,
                }
        except Exception as rl_err:
            logger.warning("Destination rate limit check warning: %s", rl_err)

    # Step 4: Cryptographic Signature & Idempotency Pipeline
    if transform_cfg and transform_cfg.get("enabled", True):
        payload_to_send = final_data
    else:
        payload_to_send = {
            "project_id": project_id,
            "company_id": company_id,
            "target_url": target_url,
            "event": event_type,
            "event_type": event_type,
            "data": final_data,
        }
    payload_bytes = json.dumps(payload_to_send, sort_keys=True).encode("utf-8")

    idempotency_key = str(event_id)
    if isinstance(final_data, dict) and final_data.get("idempotency_key"):
        idempotency_key = str(final_data["idempotency_key"])

    outbound_secret = (cached_config or {}).get("secret_key") or "gateway-secret"
    outbound_signature = base64.b64encode(
        hmac.new(outbound_secret.encode("utf-8"), payload_bytes, hashlib.sha256).digest()
    ).decode("ascii")

    headers_dict = {
        "Event-Id": event_id,
        "Content-Type": "application/json",
        "X-Webhook-Idempotency-Key": idempotency_key,
        "X-EDS-Event-ID": event_id,
        "X-EDS-Verified": "true",
        "X-EDS-Signature": outbound_signature,
        "X-GATEWAY-SIGNATURE": WebhookSecurity.sign_payload(payload_bytes, settings.SYSTEM_PRIVATE_KEY or "gateway-secret"),
    }
    # Merge custom injected headers from rules
    if injected_headers:
        headers_dict.update(injected_headers)

    # Destination Auth Configuration (EDS Standard: Bearer, Basic, API Key, Custom SHA-256 / HMAC)
    dest_auth = metadata_urls.get("auth") or (cached_event.get("auth") if cached_event else None) or {}
    auth_type = str(dest_auth.get("type", "EDS_SIGNATURE")).upper()
    auth_config = dest_auth.get("config", {})

    if auth_type == "BEARER_TOKEN" and auth_config.get("token"):
        headers_dict["Authorization"] = f"Bearer {auth_config['token']}"
    elif auth_type == "BASIC_AUTH" and (auth_config.get("username") or auth_config.get("password")):
        creds = f"{auth_config.get('username', '')}:{auth_config.get('password', '')}"
        headers_dict["Authorization"] = f"Basic {base64.b64encode(creds.encode('utf-8')).decode('ascii')}"
    elif auth_type == "API_KEY" and auth_config.get("api_key"):
        key_header = auth_config.get("header_name") or "X-API-Key"
        headers_dict[key_header] = auth_config["api_key"]
    elif auth_type == "CUSTOM_SHA256" and auth_config.get("secret"):
        custom_sig = hmac.new(auth_config["secret"].encode("utf-8"), payload_bytes, hashlib.sha256).hexdigest()
        sig_header = auth_config.get("header_name") or "X-Signature-SHA256"
        headers_dict[sig_header] = custom_sig

    # Step 5: Outbound Transport Network Handling with Circuit Breaker
    parsed_target = urlparse(target_url) if target_url else None
    target_host = parsed_target.netloc if parsed_target else "destination"

    is_circuit_open = False
    try:
        import redis.asyncio as aioredis
        cb_redis = aioredis.from_url(settings.REDIS_URL, decode_responses=True, protocol=2)
        is_circuit_open = bool(await cb_redis.get(f"circuit:open:{target_host}"))
        await cb_redis.close()
    except Exception:
        pass

    if is_circuit_open:
        response_code = 429
        response_text = f"Circuit Breaker Active: Target host {target_host} is rate-limiting or failing. Delivery paused to prevent account block."
        captured_exception = Exception(response_text)
    else:
        try:
            with httpx.Client(timeout=6.0) as client:
                logger.info("Sending webhook %s to %s (attempt %s, auth=%s)", event_id, target_url, cur_attempt, auth_type)
                response = client.post(
                    target_url,
                    content=payload_bytes,
                    headers=headers_dict,
                )
                response_code = response.status_code
                response_text = response.text
                if response_code in [429, 503]:
                    try:
                        cb_redis = aioredis.from_url(settings.REDIS_URL, decode_responses=True, protocol=2)
                        await cb_redis.set(f"circuit:open:{target_host}", "1", ex=30)
                        await cb_redis.close()
                        logger.warning("Tripped circuit breaker for %s for 30s due to HTTP %s", target_host, response_code)
                    except Exception:
                        pass
                if response_code >= 300:
                    captured_exception = Exception(f"Delivery failed with status {response_code}")
        except httpx.RequestError as exc:
            response_text = f"Network Timeout/Connection Error: {str(exc)}"
            logger.warning("Worker network error for %s: %s", event_id, response_text)
            captured_exception = exc

    # Step 6: Storage Transaction Tracking
    result = await _persist_webhook_log(
        event_id=event_id,
        event_config_id=event_config_id,
        project_id=project_id,
        company_id=company_id,
        response_code=response_code,
        attempt_number=cur_attempt,
        status=WebhookStatus.SUCCESS if response_code < 300 else WebhookStatus.FAILED,
        error_message=response_text if response_code >= 300 else None,
        processing_duration_ms=int((time.time() - (started_at or time.time())) * 1000),
        source_ip=None,
        http_method="POST",
        target_url=target_url,
        is_dlq_retry=is_dlq_retry,
    )

    # Determine if failure is permanent (e.g. 4xx client errors like 400, 401, 403, 404, 422)
    # EDS policy: Never retry permanent 4xx client errors except 429
    is_permanent_error = (400 <= response_code < 500 and response_code != 429)

    return {
        "target_url": target_url,
        "response_code": response_code,
        "response_text": response_text,
        "captured_exception": captured_exception,
        "is_permanent_error": is_permanent_error,
    }


@celery_app.task(name="app.services.celery_worker.cleanup_old_webhook_logs", bind=True)
def cleanup_old_webhook_logs(self: Task):
    """Background task to delete webhook logs according to each project's retention policy."""
    try:
        return asyncio.run(_cleanup_old_logs())
    except Exception as exc:
        logger.exception("Failed cleanup task")
        raise


async def _cleanup_old_logs():
    from app.services.retention_service import execute_project_pruning
    async for db_session in get_db():
        proj_res = await db_session.execute(select(Project.id))
        project_ids = [row[0] for row in proj_res.fetchall()]
        for pid in project_ids:
            try:
                await execute_project_pruning(db_session, pid)
            except Exception as pe:
                logger.warning("Error pruning project #%s: %s", pid, pe)
        break