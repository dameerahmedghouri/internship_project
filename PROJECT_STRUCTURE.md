# 📂 EDS Architecture & Directory Structure Guide

This document provides a clean, modular breakdown of the entire **EDS (Enterprise Event Delivery & Webhook Routing System)** codebase across the three primary tiers: **Database (DB)**, **Backend (FastAPI & Celery)**, and **Frontend (React + Vite)**.

---

## 🗄️ 1. Database Tier (`PostgreSQL + Alembic`)

```
backend/
├── alembic/                         # Database Migration Engine
│   ├── env.py                       # Alembic async migration environment
│   ├── versions/                    # Immutable migration script history
│   │   ├── 25712a644e8e_add_description_to_projects.py
│   │   ├── 2d6062fe42ac_add_event_config_id_to_webhook_logs.py
│   │   ├── 4b9a2f1c7d8a_add_project_retention_days.py
│   │   ├── a1b2c3d4e5f6_add_dlq_retry_and_retention_fields.py
│   │   └── c3d4e5f6a7b8_add_event_filters_and_status.py
│   └── alembic.ini                  # Migration engine database URL config
├── database.py                      # Async SQLAlchemy engine & session maker
```

### Table Breakdown & Models (`backend/app/models/`)
| File | Model Class | Purpose / Table Responsibility |
|---|---|---|
| `company.py` | `Company` | Multi-tenant organization accounts, email, hashed passwords, auth sessions. |
| `project.py` | `Project` | Workspaces under a company, HMAC secret keys, retention days policies. |
| `event_config.py` | `EventConfig` | Inbound event routing rules, target destination URLs, rate limits, filters, and auth configs. |
| `webhook_event.py` | `WebhookEvent` | Immutable ledger of all accepted ingress webhook payloads. |
| `webhook_log.py` | `WebhookLog` | Granular delivery attempts, HTTP response codes, latency ms, error traces, and status. |

---

## ⚙️ 2. Backend Tier (`FastAPI + Celery + Redis + RabbitMQ`)

```
backend/
├── app/
│   ├── models/                      # SQLAlchemy ORM database models (1 file per table)
│   ├── schemas/                     # Pydantic validation & response DTOs
│   │   ├── company.py               # Auth, registration, token request/response schemas
│   │   ├── project.py               # Project CRUD schemas & workspace stats
│   │   ├── event_config.py          # Routing rule, filters & destination schemas
│   │   └── webhook_log.py           # Telemetry, log filters & delivery response DTOs
│   ├── routers/                     # HTTP API Endpoint Controllers
│   │   ├── auth.py                  # JWT Auth, cookie refresh tokens, session revocation
│   │   ├── company.py               # Organization profile & account settings
│   │   ├── project.py               # Project workspace management & configuration
│   │   ├── gateway.py               # Webhook ingestion gateway (GitHub, multi-provider, direct)
│   │   ├── logs.py                  # Delivery audit logs, DLQ items, WebSocket streaming
│   │   ├── metrics.py               # Throughput analytics, percentiles & time series charts
│   │   └── target_webhook.py        # Mock receiver target for local and staging tests
│   ├── services/                    # Business Logic, Asynchronous Workers & Clients
│   │   ├── celery_worker.py         # Celery distributed tasks, retry state machine, circuit breaker
│   │   ├── queue_client.py          # RabbitMQ AMQP client, DLQ message inspector & replayer
│   │   ├── redis_client.py          # Redis connection manager & cache pool
│   │   ├── rate_limiter.py          # Token-bucket egress rate limiter & target throttler
│   │   ├── pubsub_service.py        # Redis Pub/Sub real-time live event streaming
│   │   ├── retention_service.py     # Background auto-pruning worker for log expiration
│   │   ├── project_service.py       # Workspace caching & cache invalidation
│   │   └── dependencies.py          # FastAPI dependency injection (DB session, Auth user)
│   └── utils/                       # Security & Computation Utilities
│       ├── filter_engine.py         # Dynamic visual & JSON filter rule evaluation engine
│       └── security.py              # HMAC-SHA256 & RSA cryptographic verification tools
├── config.py                        # Pydantic settings loading from .env
├── main.py                          # FastAPI application initialization & middleware setup
└── run.py                           # Development runtime runner & RSA keypair generator
```

---

## 💻 3. Frontend Tier (`React 18 + Vite + Tailwind CSS`)

```
frontend/src/
├── api/
│   └── client.js                    # Axios instance with auto-refresh token interceptors
├── components/                      # Reusable UI Component Library
│   ├── Auth/                        # Authentication modal & block state indicators
│   ├── dashboard/                   # Dashboard charts, project cards & company metrics
│   │   ├── CompanyMetricsCards.jsx
│   │   ├── ProjectsGrid.jsx
│   │   └── ThroughputChart.jsx
│   ├── logs/                        # Delivery logs table, timeline charts, and inspector
│   │   ├── LogTimelineChart.jsx
│   │   └── LogTrafficAreaChart.jsx
│   ├── project/                     # Project Workspace Subcomponents
│   │   ├── RetentionManager.jsx     # Data retention policies & manual pruning trigger
│   │   ├── connection/              # Dedicated connection modular components
│   │   │   └── InboundEndpointsHub.jsx  # Inbound Gateway URLs & copy action pills
│   │   └── tabs/                    # Project View Tabs
│   │       ├── EventConfigTab.jsx   # Connection rules, filters & destination management
│   │       ├── SimulatorTab.jsx     # Live Webhook Simulator, prebuilt templates & 3-stage visual pipeline
│   │       ├── LiveLogsTab.jsx      # Real-time WebSocket log stream
│   │       ├── DLQTab.jsx           # Dead Letter Queue inspector & replay manager
│   │       ├── OverviewTab.jsx      # Project overview telemetry & status
│   │       └── SettingsTab.jsx      # Secret keys & workspace configuration
│   ├── BrandLogo.jsx                # EDS Logo & brand icon
│   ├── ErrorBoundary.jsx            # React error catcher
│   ├── Navbar.jsx                   # Top navigation bar
│   ├── ProtectedLayout.jsx          # Protected route guard
│   ├── Sidebar.jsx                  # Navigation sidebar
│   └── ThemeToggle.jsx              # Dark / Obsidian theme switcher
├── context/
│   ├── AuthContext.jsx              # React Auth state provider
│   └── ThemeContext.jsx             # Theme state provider
├── hooks/
│   └── useAuth.js                   # Custom authentication hook
├── pages/                           # Top-level Page Views
│   ├── LandingPage.jsx              # Marketing & feature showcase landing page
│   ├── LoginPage.jsx                # Login view
│   ├── RegisterPage.jsx             # Registration view
│   ├── DashboardPage.jsx            # Main overview dashboard
│   ├── ProjectsPage.jsx             # All projects catalog
│   ├── ProjectDetailPage.jsx        # Single project management dashboard
│   ├── LogsPage.jsx                 # Full-screen delivery logs & telemetry inspector
│   ├── DLQPage.jsx                  # Company-wide Dead Letter Queue manager
│   ├── SandboxPage.jsx              # Interactive testing sandbox
│   └── SettingsPage.jsx             # Company settings & profile
├── store/                           # Zustand Global State Management
│   ├── useAuthStore.ts
│   └── useProjectStore.ts
├── utils/                           # Constants, payloads & helper functions
│   ├── constants.ts                 # API endpoints, theme constants & status badges
│   ├── eventConfigUtils.js          # Connection config normalizer
│   └── projectPayloads.js           # Sample webhook payloads for GitHub, Stripe, Shopify
├── App.jsx                          # Router setup & app layout
├── main.jsx                         # React DOM mount point
└── styles.css                       # Global Tailwind styles & dark mode themes
```

---

## 💡 Key Design Patterns

1. **Single Responsibility per File**:
   - Every database table has its own file in `models/`.
   - Every domain object has its own schema file in `schemas/`.
   - Every feature area has its own router in `routers/`.
   - Every background task/client has its own file in `services/`.
2. **Clean Separation of Concerns**:
   - Ingestion (`gateway.py`) is decoupled from execution (`celery_worker.py`).
   - Logging and Telemetry (`pubsub_service.py` via Redis Pub/Sub) do not block request handlers.
   - Frontend state (`Zustand` & `Context`) cleanly feeds UI components without prop drilling.
