# ⚡ EDS Engine — Enterprise Webhook Event Delivery & Routing System

<div align="center">

![Docker](https://img.shields.io/badge/Docker-Ready-blue?logo=docker&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.109+-009688?logo=fastapi&logoColor=white)
![Celery](https://img.shields.io/badge/Celery-Distributed_Workers-37814A?logo=celery&logoColor=white)
![RabbitMQ](https://img.shields.io/badge/RabbitMQ-AMQP_Broker-FF6600?logo=rabbitmq&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-Rate_Limiter_%26_PubSub-DC382D?logo=redis&logoColor=white)
![React](https://img.shields.io/badge/React_18-Vite_Tailwind-61DAFB?logo=react&logoColor=black)
![License](https://img.shields.io/badge/License-MIT-yellow)

**A high-throughput, resilient, multi-tenant Webhook Ingress Gateway, Pipeline Router, and Real-Time Telemetry Platform.**  
*Engineered to solve the hardest challenges in event-driven microservice architectures: zero-data loss, burst rate-limiting, dynamic payload transformation, and dead-letter queue replay.*

[Architecture](#-system-architecture) • [Features](#-core-capabilities) • [Quick Start](#-quick-start) • [Deep Dive](file:///home/dameer-ahmed/Documents/internship_project/PROJECT_DEEP_DIVE.md) • [Roadmap](#-next-gen-roadmap)

</div>

---

## 🚀 Overview

In production microservice ecosystems, relying on standard, synchronous webhook delivery leads to catastrophic failure: downstream target timeouts exhaust API threads, traffic spikes trigger rate-limiting bans, and failed network calls cause permanent data loss.

**EDS Engine** solves this by decoupling ingestion from delivery:
1. **Instant Edge Ingestion**: Acknowledges incoming webhook hits (`GitHub`, `Stripe`, `Shopify`, `Twilio`, etc.) in `< 5ms` with `202 Accepted` while persisting payloads to durable disk-backed RabbitMQ queues.
2. **Dual-Mode Filtering & Transformation**: Visual No-Code builder for operations teams and monospace JSON/Dictionary coding mode for developers.
3. **Egress Protection & Circuit Breaker**: Token-Bucket rate limiting protecting downstream hosts and autonomous 30-second circuit breaking when receivers return `429` or `503`.
4. **Resilient Retry State Machine**: AWS Full-Jitter Exponential Backoff retries that automatically failover to a Dead Letter Queue (DLQ).
5. **Zero-Data Loss Operator Replay**: Interactive DLQ management console with instant error inspection and one-click replay.

---

## 🏗️ System Architecture

```mermaid
flowchart LR
    A[🐙 Inbound Webhook\nGitHub / Stripe / Shopify] -->|HTTP POST| B[⚡ FastAPI Gateway\nAuth & HMAC Verification]
    B -->|202 Accepted| A
    B -->|Durable Publish| C[(🐰 RabbitMQ\nDelivery Queue)]
    B -->|Persist Event| D[(🐘 PostgreSQL\nSystem of Record)]
    
    C -->|Consume Task| E[⚙️ Celery Worker Fleet]
    E -->|Check Rate Limit| F[(🔴 Redis\nToken Bucket)]
    E -->|Circuit Breaker| G{Target Healthy?}
    G -->|Yes| H[🌐 Target Endpoint\nCustomer API]
    G -->|Tripped (429/503)| I[⏸️ Pause 30s]
    
    H -.->|Failed 5x Retries| J[(☠️ Dead Letter Queue\nDLQ Storage)]
    J -.->|Operator One-Click Replay| C
    
    E -->|Publish Status| K[📡 Redis Pub/Sub]
    K -->|Push Live Events| L[⚡ WebSocket Stream]
    L --> M[💻 React Dark Console]
```

---

## 🌟 Core Capabilities

### 1. Dual-Mode Filter & Routing Engine
- **Visual No-Code Builder (For Operations & Non-Tech Users)**: Configure rules via dropdowns across Body, Headers, or Query params with auto-discovered schema chips.
- **Developer / JSON Coding Mode (For Engineers)**: Directly write or paste JSON rule dictionaries:
  ```json
  [
    { "scope": "body", "property": "ref", "operator": "equals", "value": "refs/heads/main" },
    { "scope": "body", "property": "data.object.amount", "operator": "greater_than", "value": "5000" }
  ]
  ```
- Full operator suite: `equals`, `not_equals`, `>`, `<`, `>=`, `<=`, `contains`, `starts_with`, `regex`, `in`, `exists`, `is_not_empty`, `is_true`.

### 2. Payload Mutation & Key Extraction
- Map vendor-specific payloads to standard internal schemas using JSONPath tokens:
  ```json
  {
    "branch": "$body.ref",
    "author": "$body.head_commit.author.name",
    "event_id": "$event_id",
    "timestamp": "$timestamp"
  }
  ```

### 3. Downstream Egress Rate Limiting & Circuit Breaking
- Enforces outbound concurrency per target host (e.g., 10 requests / second) via Redis atomic counters.
- **Autonomous Circuit Breaker**: If the downstream receiver responds with `429 Too Many Requests` or `503 Service Unavailable`, delivery to that host is paused for 30 seconds to prevent IP or account blocking.

### 4. Zero-Data-Loss Dead Letter Queue (DLQ) & Manual Replay
- Exhausted delivery tasks (default: 5 retries with AWS Full Jitter Backoff) are captured in the DLQ.
- Complete error payloads, status codes, and network stack traces are visible in the dashboard.
- Operators can trigger an atomic one-click replay back into the queue once target endpoints recover.

### 5. Real-Time Telemetry Without Polling
- Live WebSocket push stream backed by Redis Pub/Sub.
- Live charts render latency waves, throughput peaks, and error metrics in real time without querying PostgreSQL.

---

## 📦 Technology Stack

| Layer | Technology | Key Responsibility |
|---|---|---|
| **API & Ingress** | FastAPI (Python 3.11, Uvicorn) | Asynchronous ingress, HMAC validation, schema verification |
| **Message Broker** | RabbitMQ (AMQP 0-9-1) | Durable queue buffering, backpressure isolation |
| **Worker Fleet** | Celery | Outbound HTTP delivery, exponential backoff, circuit breaking |
| **Rate Limit & Cache** | Redis 7 (Alpine) | Token-bucket rate limiter, circuit keys, Pub/Sub telemetry |
| **System of Record** | PostgreSQL 15 + Alembic | Multi-tenant accounts, project workspaces, audit logs |
| **Frontend UI** | React 18 + Vite + Tailwind CSS | High-density dark console, live WebSockets, dual-mode editors |
| **Icons & Motion** | Lucide React + Framer Motion | Smooth transitions, responsive layout |
| **Orchestration** | Docker Compose | One-command full-stack containerization |

---

## ⚡ Quick Start

### Prerequisites
- [Docker](https://docs.docker.com/get-docker/) and [Docker Compose](https://docs.docker.com/compose/) installed.

### 1. Clone & Run with Docker Compose
```bash
git clone https://github.com/dameerahmedghouri/internship_project.git
cd internship_project

# Copy sample environment configuration (Optional)
cp .env.example .env

# Launch all 6 services with health checks
docker compose up -d --build
```

### 2. Verify Running Containers
```bash
docker compose ps
```
All containers will be online:
- `webhook_frontend` → `http://localhost:80` (React Console)
- `webhook_backend` → `http://localhost:8000` (FastAPI Swagger Docs at `/docs`)
- `webhook_rabbitmq` → `http://localhost:15672` (RabbitMQ Management UI)
- `webhook_postgres` → `localhost:5432` (PostgreSQL Database)
- `webhook_redis` → `localhost:6379` (Redis Cache & Pub/Sub)
- `webhook_celery_worker` → Asynchronous Background Worker Fleet

### 3. Open the Console
Navigate to [http://localhost](http://localhost) in your browser.
Default test credentials:
- **Email**: `dameer@example.com`
- **Password**: `admin123` *(or register a new company account)*

---

## 🛠️ API Endpoints Summary

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/v1/github/webhook/{project_id}` | GitHub dedicated ingress endpoint with HMAC validation |
| `POST` | `/v1/hooks/{project_id}` | Multi-provider router endpoint (Stripe, Shopify, Twilio, Slack) |
| `POST` | `/v1/source/{event_config_id}` | Direct inbound endpoint for a single connection rule |
| `GET` | `/v1/projects/{project_id}/logs` | Paginated live delivery logs with filtering |
| `GET` | `/v1/dlq?project_id={id}` | Retrieve quarantined Dead Letter Queue messages |
| `POST` | `/v1/dlq/{event_id}/replay` | Atomic one-click replay from DLQ back to RabbitMQ |
| `WS` | `/ws/logs/{project_id}` | Real-time WebSocket event stream |

---

## 🛑 Stop / Shutdown Project

To stop all services:
```bash
docker compose down
```

---

## ❓ Troubleshooting Common Errors

### 🚨 Error: `bind: address already in use (5432)`
**Reason:** PostgreSQL base service standard port `5432` is already running locally on the host system.

**Solution 1 (Recommended on Linux):**
```bash
sudo systemctl stop postgresql
docker compose up -d
```

**Solution 2 (Change Port in `.env`):**
Edit `.env` file:
```env
POSTGRES_PORT=5433
```
Then run `docker compose up -d`.

---

## 🔮 Next-Gen Roadmap

- [x] **Phase 1**: Ingress Gateway, RabbitMQ queue buffering, Celery worker fleet, DLQ replay, and Dual-Mode rule builder.
- [ ] **Phase 2 (Edge Proxy & WASM)**: Global edge reverse proxy with WebAssembly (WASM) plugin runtimes for custom sub-millisecond transforms.
- [ ] **Phase 3 (Enterprise Event Mesh)**: Apache Kafka / Redpanda streaming connector for 100,000+ events/sec and OpenTelemetry distributed tracing (`traceparent`).
- [ ] **Phase 4 (AI Self-Healing)**: LLM-assisted schema drift auto-repair and predictive rate-limiting to prevent downstream 429 errors proactively.

---

## 👨‍💻 Author

**Dameer Ahmed Ghouri**  
- **LinkedIn**: [linkedin.com/in/dameer-ahmed](https://linkedin.com)  
- **GitHub**: [github.com/dameerahmedghouri](https://github.com/dameerahmedghouri)  
- **Project**: Flagship Internship Engineering Project