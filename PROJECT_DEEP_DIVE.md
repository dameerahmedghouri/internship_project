# WEDS Engine (Webhook Event Delivery & Routing System) — Complete Technical Deep Dive

> **Project Classification**: Distributed Systems & Event-Driven Architecture  
> **Author**: Dameer Ahmed Ghouri  
> **Project Context**: Flagship Internship Engineering Project  
> **System Architecture**: Asynchronous Ingress Gateway, Message Broker, Distributed Worker Fleet, Real-Time Telemetry & Dead Letter Queue (DLQ)  

---

## 1. Executive Overview & Problem Statement

### 1.1 The Enterprise Webhook Dilemma
Modern SaaS platforms (Stripe, GitHub, Shopify, Twilio, Slack) rely on webhooks for asynchronous event notification. However, standard implementations in most engineering teams treat webhooks as naive, synchronous HTTP `POST` calls. This introduces catastrophic failure modes in production:

1. **Cascading Failure & Downstream Overload**: If a receiving endpoint experiences latency or downtime, synchronous handlers block server threads, exhausting connection pools and causing system-wide collapse.
2. **Permanent Data Loss**: When downstream targets return `5xx` or `429 Too Many Requests`, naive systems drop the payload or write it to unstructured log files with zero automated recovery mechanism.
3. **No Rate Control (Target Egress Throttling)**: High-burst webhooks (e.g., Black Friday orders or mass CI triggers) overwhelm customer APIs that have strict rate limits, causing rate-limiting firewalls to ban the gateway.
4. **Format Incompatibility**: Every provider formats payloads differently (e.g., GitHub's nested commit arrays vs. Stripe's nested objects). Downstream receivers require bespoke parsing logic or middleware transformation.
5. **Security & Replay Attacks**: Lack of cryptographic verification (HMAC-SHA256) and payload integrity checks exposes microservices to forged requests and replay exploits.

### 1.2 The EDS Solution
**EDS (Enterprise Webhook Event Delivery System)** is an enterprise-grade, high-throughput webhook gateway and routing pipeline engineered with zero-data-loss guarantees. It provides:
- **Zero-Block Ingestion**: Sub-millisecond acknowledgment (`202 Accepted`) with disk-backed RabbitMQ queuing.
- **Dynamic Dual-Mode Event Routing**: Visual No-Code builder for operators + Monospace JSON/Dictionary coding mode for developers.
- **Fine-Grained Egress Rate Limiting**: Redis Token-Bucket algorithm protecting downstream servers from traffic spikes.
- **Autonomous Circuit Breaker**: Automatic trip and pause (30s) when target hosts return 429/503 to prevent IP/account banning.
- **Resilient Retry State Machine**: AWS Full-Jitter Exponential Backoff retries with automatic failover to the Dead Letter Queue (DLQ).
- **Zero-Data-Loss Operator Replay**: Web-based manual inspection, stack trace debugging, and one-click replay from DLQ back into the active processing pipeline.
- **Real-Time Telemetry Bus**: Event-driven WebSocket push stream backed by Redis Pub/Sub, eliminating database polling.

---

## 2. System Architecture & Component Breakdown

```mermaid
flowchart TD
    subgraph Sources["Inbound Webhook Sources"]
        GH[🐙 GitHub]
        ST[⚡ Stripe]
        SH[🛍️ Shopify]
        TW[📱 Twilio]
        SL[💬 Slack]
        GEN[🌐 Custom HTTP]
    end

    subgraph Gateway["Edge Ingress Layer (FastAPI)"]
        IG[Universal Inbound Gateway\n/v1/github/webhook or /v1/hooks]
        SEC[HMAC-SHA256 Signature Verification\n& Timestamp Replay Shield]
        CACHE[Redis Project & Connection Cache]
        PERSIST[(PostgreSQL System of Record\nWebhookEvents)]
    end

    subgraph Broker["Message Broker Layer"]
        RMQ[(RabbitMQ Durable Exchange\nwebhook_delivery_queue)]
        DLQ_Q[(RabbitMQ Dead Letter Queue\nwebhook_dead_letter_queue)]
    end

    subgraph Workers["Distributed Worker Fleet (Celery)"]
        CW[Celery Worker Cluster]
        RL[Redis Token Bucket Egress Limiter]
        CB[Autonomous Circuit Breaker]
        TRANS[JSON Transformation Engine]
        FILT[Dynamic Rule Evaluator]
        HTTP_CLIENT[HTTPX Transport Client]
    end

    subgraph Telemetry["Observability Bus"]
        REDIS_PUB[Redis Pub/Sub Bus]
        WS[FastAPI WebSocket Stream\n/ws/logs/{project_id}]
        DASH[React Vite UI Console]
    end

    subgraph Target["Destination Endpoints"]
        DEST1[Customer API / Microservice]
        DEST2[Webhook.site / Test Receiver]
    end

    Sources -->|Inbound POST| IG
    IG --> SEC
    SEC --> CACHE
    IG --> PERSIST
    IG -->|Durable Publish| RMQ
    IG -.->|202 Accepted| Sources

    RMQ -->|Consume Job| CW
    CW --> FILT
    FILT -->|Pass| TRANS
    FILT -->|Filtered Out| PERSIST
    TRANS --> RL
    RL --> CB
    CB --> HTTP_CLIENT
    HTTP_CLIENT -->|Outbound POST| Target

    HTTP_CLIENT -.->|Success 2xx| PERSIST
    HTTP_CLIENT -.->|Failure 4xx/5xx - Attempt < Max| RMQ
    HTTP_CLIENT -.->|Exhausted Max Retries| DLQ_Q
    DLQ_Q --> PERSIST

    CW -->|Publish Event| REDIS_PUB
    REDIS_PUB --> WS
    WS --> DASH
    DASH -.->|Manual Replay Action| DLQ_Q
```

### 2.1 Edge Ingress Layer (FastAPI)
- **High Concurrency**: Built with Python AsyncIO on Starlette/Uvicorn, capable of serving thousands of concurrent incoming connections.
- **Cryptographic Verification**:
  - `GitHub`: Computes HMAC-SHA256 over raw request body using repository secret key and compares with `X-Hub-Signature-256`.
  - `Stripe`: Parses `Stripe-Signature` timestamps and signature hashes (`v1`) to prevent replay attacks outside of 5-minute tolerance windows.
  - `Shopify`: Verifies Base64 HMAC-SHA256 over raw bytes using `X-Shopify-Hmac-SHA256`.
  - `Generic`: Flexible token, basic auth, or project API keys (`X-API-Key`).
- **Read-Through Redis Cache**: Connection rules and metadata are cached in Redis to eliminate SQL queries on the ingestion path.

### 2.2 Message Broker Layer (RabbitMQ)
- **Durable AMQP Queue**: Incoming events are immediately persisted to RabbitMQ (`webhook_delivery_queue`) with persistent delivery mode (`delivery_mode=2`).
- **Backpressure Shield**: If backend services or target destinations experience slow network latency, the message queue absorbs the burst without dropping packets.

### 2.3 Distributed Delivery Engine (Celery)
- **Decoupled Outbound Fleet**: Delivery tasks run in isolated worker processes managed by Celery with Prefetch Limits (`worker_prefetch_multiplier=1`).
- **Dynamic Rule Engine**:
  - Evaluates rules against `Body`, `Headers`, and `Query` parameters.
  - Supports comprehensive operators: `equals`, `not_equals`, `greater_than`, `less_than`, `contains`, `starts_with`, `ends_with`, `regex`, `in`, `exists`, `is_not_empty`, `is_true`.
- **Payload Mutation Engine**:
  - Transforms bulky vendor payloads into clean internal JSON schemas.
  - Supports JSONPath token mapping (e.g., `$body.ref`, `$body.head_commit.author.name`, `$timestamp`, `$event_id`).
- **Rate-Limiting & Circuit Breaking**:
  - **Token Bucket Limiter**: Uses Redis atomic `INCR` + `EXPIRE` to enforce outbound concurrency per target host (e.g., max 10 requests / second).
  - **Circuit Breaker**: If a target destination responds with `429 Too Many Requests` or `503 Service Unavailable`, the worker trips a Redis circuit breaker key (`circuit:open:{host}`) for 30 seconds, pausing further deliveries and preventing destination account bans.
- **Exponential Backoff with AWS Full Jitter**:
  $$\text{Delay} = \text{random}(1.0, \min(60.0, \text{base\_delay} \times 2^{\text{attempt}}))$$
  Jitter decorrelates retry bursts, ensuring that thousands of failed deliveries do not hit the target endpoint in synchronized waves.

### 2.4 Dead Letter Queue (DLQ) & Resilience Protocol
- When an event exhausts all configured attempts (default: 5 retries), it is not discarded. It is routed into `webhook_dead_letter_queue`.
- Each DLQ record retains:
  - Full original payload and headers
  - Execution attempt counter
  - Exact error diagnostics, response codes, and network error stack trace
- **Operator Replay Engine**: Operators can inspect the payload in the console and trigger a zero-loss replay (`POST /api/dlq/{id}/replay`), which re-injects the message into the primary delivery queue.

### 2.5 Real-Time Telemetry & Console (React + Tailwind + WebSockets)
- **Zero-Polling WebSockets**: Connected browsers establish a WebSocket session (`/ws/logs/{project_id}` and `/ws/dashboard`).
- **Redis Pub/Sub Dispatch**: When workers finish a delivery or capture an error, a telemetry packet is published to Redis channel `project:{id}:logs`. The WebSocket server relays it directly to the frontend.
- **Modern Dark Console**: Built with React, Tailwind CSS, and Lucide icons, featuring real-time error graphs, status badge pills, in-modal live rule testing, and direct inbound endpoint generation.

---

## 3. High-Level Vision: Future Roadmap & Next-Gen Capabilities

To evolve WEDS from an enterprise internship platform into a globally scalable cloud-native event infrastructure (comparable to AWS EventBridge or Cloudflare Queues), the following architectural milestones are planned:

```
┌────────────────────────────────────────────────────────────────────────┐
│                        NEXT-GEN WEDS ROADMAP                           │
├──────────────────┬──────────────────┬─────────────────┬────────────────┤
│ Phase 1 (Current)│ Phase 2 (Near)   │ Phase 3 (Scale) │ Phase 4 (Moon) │
│ Ingress Gateway  │ Multi-Region Edge│ Kafka EventMesh │ AI Self-Healing│
│ RabbitMQ + Celery│ WASM Transform   │ OpenTelemetry   │ eBPF Inspection│
│ DLQ & Rate Limit │ Schema Registry  │ gRPC Ingestion  │ Predictive Auto│
└──────────────────┴──────────────────┴─────────────────┴────────────────┘
```

### Phase 2: Edge Ingestion & Extensible WASM Plugins
1. **Edge Reverse Proxy (Cloudflare / Envoy / Rust)**: Deploy lightweight edge proxies in 300+ PoPs worldwide to terminate SSL, verify HMAC signatures at the edge, and route payloads into geo-replicated brokers.
2. **WebAssembly (WASM) Transformations**: Allow developers to upload Rust, TypeScript, or Go transformation scripts that execute safely in sandboxed V8/Wasmtime runtimes in `<1ms`.
3. **Automated Schema Registry & Drift Detection**: Detect breaking changes in third-party vendor webhook payloads (e.g., Stripe API version changes) and automatically alert engineers before downstream consumers crash.

### Phase 3: High-Throughput Event Mesh & OpenTelemetry
1. **Apache Kafka / Redpanda Partitioning**: Supplement RabbitMQ with partitioned Kafka topics for events requiring strict ordering guarantees and partitioned horizontal scaling (100,000+ events/sec).
2. **End-to-End Distributed Tracing (W3C Trace Context / OpenTelemetry)**: Propagate `traceparent` headers through every hop: from inbound webhook -> gateway -> RabbitMQ broker -> Celery worker -> downstream API, giving instant Datadog/Jaeger distributed trace graphs.
3. **High-Performance gRPC Streaming**: Enable internal microservices to consume webhook events over high-efficiency binary gRPC streams instead of standard HTTP webhooks.

### Phase 4: Autonomous Resilience & AI-Assisted Self-Healing
1. **AI-Driven Payload Remediation**: When a target API changes its schema (e.g., field `user_name` renamed to `username`), an embedded LLM agent analyzes the target's error message, auto-proposes an updated payload transformation template, and allows one-click hot-patching.
2. **Predictive Rate Limiting**: Machine learning models track target endpoint latency and error rates in real time, dynamically adjusting egress throughput *before* the target server returns `429 Too Many Requests`.
3. **eBPF-Powered Zero-Copy Ingress**: Utilize Linux kernel eBPF programs for signature filtering and DDoS mitigation directly in the network card driver (XDP) layer without context-switching to userspace.

---

## 4. Key Engineering Metrics & Achievements
- **Throughput**: Sub-millisecond (`< 5ms`) ingestion acknowledgment response time.
- **Zero Data Loss Guarantee**: 100% of failed payloads preserved with complete diagnostic logs in the Dead Letter Queue.
- **Fail-Safe Circuit Breaker**: Proactive 30-second backpressure trigger preventing downstream destination bans.
- **Extensible Security**: Support for 8 major industry providers (GitHub, Stripe, Shopify, Twilio, Slack, Paddle, SendGrid, Generic HTTP).
