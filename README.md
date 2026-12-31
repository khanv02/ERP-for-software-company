<div align="center">

<img src="docs/banner.svg" alt="ERP for Software Companies" width="100%" />

# ERP for Software Companies

**Self-hosted Modular Monolith ERP cho công ty phần mềm — Admin, HR, Projects/PSA, Double-Entry Accounting & Reports.**

<p>
  <a href="https://github.com/khanv02/ERP-for-software-company/actions/workflows/ci.yml"><img src="https://github.com/khanv02/ERP-for-software-company/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <img src="https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs" alt="Next.js 15" />
  <img src="https://img.shields.io/badge/NestJS-12-e0234e?logo=nestjs" alt="NestJS 12" />
  <img src="https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript" alt="TypeScript" />
  <img src="https://img.shields.io/badge/PostgreSQL-16-4169e1?logo=postgresql&logoColor=white" alt="PostgreSQL 16" />
  <img src="https://img.shields.io/badge/Redis-7-dc382d?logo=redis&logoColor=white" alt="Redis 7" />
  <img src="https://img.shields.io/badge/BullMQ-6-e0234e" alt="BullMQ 6" />
  <img src="https://img.shields.io/badge/Docker-Compose-2496ed?logo=docker&logoColor=white" alt="Docker Compose" />
</p>

</div>

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | Next.js 15 (App Router), React 19, TypeScript (`strict`), TanStack Query, SSR Middleware RBAC, `VI/EN`, Dual-Theme |
| **Backend** | NestJS 12 (`/api/v1`), `pg`, Zod (`@erp/shared`), `HttpOnly` JWT + `scrypt`, OpenAPI/Swagger |
| **Database** | PostgreSQL 16 — Dynamic RLS (`erp_app` `NOBYPASSRLS`), Triggers, PL/pgSQL RPCs, `pg_trgm`/`unaccent` |
| **Cache & Queue** | Redis 7 (AOF, `noeviction`), BullMQ (`erp-jobs`), Distributed Rate Limiting, Session Revocation |
| **Infra & CI** | Docker Compose, Non-root Containers, GitHub Actions CI |

## Kiến trúc nổi bật

- **Security (3 layers):** Next.js Middleware → NestJS `@RequirePermission` PBAC → PostgreSQL Dynamic RLS (25 permissions, live **Role Builder**). Hỗ trợ `jti` single-device logout, `POST /api/v1/auth/logout-all` và fallback thu hồi qua PG `sessions_revoked_at`.
- **Data Integrity & Concurrency:** Kế toán kép ép ở tầng DB (`DEFERRABLE` trigger, immutability cho bản ghi `locked` & `audit_logs`), `FOR UPDATE` cho PSA Billing, SHA-256 payload-bound `Idempotency-Key` (tự bỏ qua an toàn khi Redis offline).
- **Hybrid Outbox → BullMQ (`erp-jobs`):** Ghi `outbox_events` cùng transaction PG (không mất job), đẩy sang BullMQ (`priority: 1` invite / `5` Slack, `concurrency: 5`, `10 jobs/s`, fallback gửi trực tiếp từ PG khi Redis down). 3 UTC cron jobs: `fx.warm-cache` (`*/8 * * * *`), `finance.overdue-ar-digest` (`0 8 * * *`), `maintenance.prune-outbox` (`0 3 * * *`).
- **Performance & Caching:** Keyset pagination, composite/partial indexes, SQL CTE reports, domain-scoped Redis cache-aside (`ver:finance|hr|projects|search`), FX stampede dedup và SSR session hydration.
- **Production Hardening:** `AsyncLocalStorage` `X-Request-Id` JSON logs, PG timeout hierarchy (`3s / 10s / 15s`), graceful shutdown + `/health/{live,ready}` (`503`), API CSP và tắt Swagger ở `production` (trừ khi bật `ENABLE_SWAGGER=true`).

---

## Quick Start

**Yêu cầu:** `Node.js >= 22`, `pnpm >= 9`, `Docker` + `Docker Compose`.

### Local Development
```bash
cp .env.example .env
pnpm install
pnpm --filter @erp/shared build
docker compose -f docker/docker-compose.yml up -d postgres redis
pnpm dev
```

### Docker Compose
```bash
docker compose -f docker/docker-compose.yml up --build
```

> Khai báo `JWT_SECRET` (≥16 ký tự, không dùng placeholder) trong `.env` trước khi chạy Docker. `NEXT_PUBLIC_DEMO_LOGIN_ENABLED` mặc định `false` khi build Docker.

### Services & Ports

| Service | Port | Endpoint |
| :--- | :--- | :--- |
| **Frontend** | `3000` | `http://localhost:3000/login` |
| **Backend API** | `4000` | `http://localhost:4000/api/v1` |
| **Swagger UI** | `4000` | `http://localhost:4000/api/docs` |
| **Healthcheck** | `4000` | `http://localhost:4000/health` (`/health/live`, `/health/ready`) |
| **PostgreSQL** | `5432` | `127.0.0.1:5432` (`erp`) |
| **Redis** | `6379` | `127.0.0.1:6379` |

> Biến môi trường xem tại [`.env.example`](.env.example). `/api/v1` là base prefix của REST API (xem docs tại `/api/docs`); PostgreSQL và Redis chỉ kết nối qua TCP client.

---

## Demo Accounts

Đăng nhập 1-click tại `/login` (**Live Demo** hoặc **Dev Mode** offline). Mật khẩu chung: **`Password123!`**.

| Role | Email | Scope |
| :--- | :--- | :--- |
| `admin` | `admin@acme.dev` | Full access, user provisioning, Role Builder, settings, `audit_logs` |
| `executive` | `executive@acme.dev` | Read-only dashboard, P&L, finance, HR, projects, `audit_logs` |
| `hr` | `hr@acme.dev` | Directory, leave approval, utilization, payroll lock |
| `finance` | `finance@acme.dev` | COA, AR/AP invoices, credit notes, journal entries, aging, profitability |
| `pm` | `pm@acme.dev` | Owned projects, Kanban, budget burn, timesheet approval, PSA billing |
| `employee` | `employee@acme.dev` | My Tasks, timesheets, leave requests, calendar, payslips, profile |

---

## Project Structure

```text
erp/
├── frontend/   # Next.js 15 App Router, RBAC middleware, TanStack Query, feature slices
├── backend/    # NestJS 12 BFF, guards, BullMQ/Outbox/Redis infra, domain modules
├── shared/     # @erp/shared — Zod contracts, DTOs, PERMISSIONS, domain rules
├── db/         # SQL migrations (0001–0012), migrate.mjs, seed.sql
└── docker/     # docker-compose.yml, frontend.Dockerfile, backend.Dockerfile
```

## Scripts

```bash
pnpm dev                     # Frontend (:3000) + Backend (:4000)
pnpm dev:fe                  # Frontend only
pnpm dev:be                  # Backend only
pnpm typecheck               # TypeScript strict check
pnpm build                   # Build shared, backend, frontend
node db/migrate.mjs --seed   # Run migrations + seed
pnpm build && pnpm -r test    # Build & run unit tests
```

## Docs

- [`SPEC.md`](SPEC.md) — Constraints, invariants (`§V`) & API contracts (`§I`)
- [`AGENTS.md`](AGENTS.md) — Conventions, boundaries & Git workflow
- [`docs/diagrams/`](docs/diagrams/) — Architecture, ER & Invoice Lifecycle diagrams
