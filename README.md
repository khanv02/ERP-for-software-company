<div align="center">

<img src="docs/banner.svg" alt="ERP for Software Companies" width="100%" />

# ERP for Software Companies

**Self-hosted Modular Monolith ERP cho công ty phần mềm — quản lý Admin, HR, Projects, Double-Entry Accounting và Reports trên một nguồn dữ liệu duy nhất.**

<p>
  <a href="https://github.com/khanv02/ERP-for-software-company/actions/workflows/ci.yml"><img src="https://github.com/khanv02/ERP-for-software-company/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <img src="https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs" alt="Next.js 15" />
  <img src="https://img.shields.io/badge/NestJS-12-e0234e?logo=nestjs" alt="NestJS 12" />
  <img src="https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript" alt="TypeScript" />
  <img src="https://img.shields.io/badge/PostgreSQL-16-4169e1?logo=postgresql&logoColor=white" alt="PostgreSQL 16" />
  <img src="https://img.shields.io/badge/Redis-7-dc382d?logo=redis&logoColor=white" alt="Redis 7" />
  <img src="https://img.shields.io/badge/Docker-Compose-2496ed?logo=docker&logoColor=white" alt="Docker Compose" />
</p>

</div>

---

## Kiến trúc & Tech Stack

- **Frontend:** Next.js 15 (App Router), React 19, TypeScript (`strict`), TanStack React Query (lazy per-feature server state + keyset pagination), SSR session hydration (`x-erp-me` → `SessionHydrator`), lazy Dev Mode sandbox, live Admin Role Builder UI, permission-driven SSR Middleware, song ngữ `VI/EN`, Dual-Theme.
- **Backend (BFF):** NestJS 12, REST API `/api/v1/*`, `pg` (parameterized SQL + timeout hierarchy `3s/10s/15s`), Zod validation (`@erp/shared`), `HttpOnly` JWT Cookie (`jti` single-device logout + `POST /api/v1/auth/logout-all` + PG `sessions_revoked_at`) + async `scrypt`, `@RequirePermission` PBAC, per-user/IP rate limiting (`AppThrottlerGuard`), SHA-256 payload-bound `Idempotency-Key`, `AsyncLocalStorage` `X-Request-Id` JSON logging, graceful shutdown + `/health/{live,ready}` (`503`), API CSP, PSA project billing (`FOR UPDATE` + `409 TIMESHEET_BILLED_INVOICE`), SQL CTE reports và OpenAPI/Swagger (tắt ở prod trừ khi bật `ENABLE_SWAGGER=true`).
- **Database:** PostgreSQL 16 với **Dynamic Row-Level Security (RLS)** (`erp_app` `NOBYPASSRLS`, `private.has_permission(perm)`), 25-permission catalog (`roles`/`permissions`/`role_permissions`), `DEFERRABLE` double-entry balance trigger, immutability triggers, transactional `outbox_events` + append-only `SECURITY DEFINER` RPCs (`0011`–`0012`), composite/partial performance indexes (`0010_perf_indexes.sql`) và `pg_trgm`/`unaccent` full-text search.
- **Cache & Security:** Redis 7 (bật AOF + `noeviction`) cho **BullMQ** hybrid outbox relay & job schedulers (`erp-jobs`), domain-scoped versioned cache-aside (`ver:finance|hr|projects|search`), instant permission revocation khi sửa role, per-user/IP distributed rate limiting, login lockout, `jti` JWT revocation (fallback PG `sessions_revoked_at`) và `Idempotency-Key` replay (tự bỏ qua an toàn khi Redis offline — nghiệp vụ sổ cái vẫn được bảo vệ bởi `FOR UPDATE` và unique constraints trong PostgreSQL).

---

## Background Jobs & BullMQ (`erp-jobs`)

Hệ thống dùng mô hình **Hybrid Outbox → BullMQ** để vừa **không mất job** khi Redis/mạng chập chờn (nhờ ghi `outbox_events` cùng transaction PostgreSQL), vừa có **tốc độ đẩy tức thì, phân mức ưu tiên, rate limit và hẹn giờ phân tán** trên Redis 7 sẵn có:

- **Queue & Concurrency:** 1 queue duy nhất `erp-jobs` (`concurrency: 5`, rate limit `10 jobs/s`), tách socket `Queue` (`enableOfflineQueue: false`, fail-fast) và `Worker` (`maxRetriesPerRequest: null`), tự động **fallback gửi trực tiếp từ PostgreSQL** khi Redis offline.
- **Priority & Retry:** `email.invite` (`priority: 1`) chạy trước `slack.alert` (`priority: 5`); lỗi tạm thời (`408`/`429`/`5xx`) tự retry tối đa 5 lần với exponential backoff rồi đưa vào `dead_letter` trong `outbox_events`.
- **3 Scheduled Jobs (UTC, `upsertJobScheduler`):**
  1. `fx.warm-cache` (`*/8 * * * *`): làm nóng trước cache tỷ giá `USD/VND/EUR` (TTL `10m`) qua `FxService`.
  2. `finance.overdue-ar-digest` (`OVERDUE_DIGEST_CRON`, mặc định `0 8 * * *`): tổng hợp hóa đơn AR quá hạn bằng 1 câu SQL CTE và gửi nhắc nợ lên Slack (chống trùng theo ngày).
  3. `maintenance.prune-outbox` (`0 3 * * *`): xóa bản ghi `outbox_events` đã `delivered` quá 30 ngày.
- **Biến môi trường tùy chọn:** `BULLMQ_ENABLED`, `BULLMQ_SCHEDULERS_ENABLED`, `BULLMQ_CONCURRENCY`, `OVERDUE_DIGEST_CRON` (xem [`.env.example`](.env.example)).

---

---

## Quick Start

**Yêu cầu:** `Node.js >= 22`, `pnpm >= 9`, `Docker` + `Docker Compose`.

### Local Development (hot-reload)
```bash
cp .env.example .env
pnpm install
pnpm --filter @erp/shared build
docker compose -f docker/docker-compose.yml up -d postgres redis
pnpm dev
```

### Full Docker Stack
```bash
docker compose -f docker/docker-compose.yml up --build
```

> Lưu ý: cần khai báo `JWT_SECRET` (tối thiểu 16 ký tự, không dùng placeholder) trong `.env` trước khi chạy Docker Compose. Nút đăng nhập demo (`NEXT_PUBLIC_DEMO_LOGIN_ENABLED`) mặc định là `false` khi build Docker.

### Services & Ports

| Service | Port | Endpoint |
| :--- | :--- | :--- |
| **Frontend** | `3000` | `http://localhost:3000/login` |
| **Backend API** | `4000` | `http://localhost:4000/api/v1` |
| **Swagger UI** | `4000` | `http://localhost:4000/api/docs` |
| **Healthcheck** | `4000` | `http://localhost:4000/health` (`/health/live`, `/health/ready`) |
| **PostgreSQL** | `5432` | `127.0.0.1:5432` (`erp`) |
| **Redis** | `6379` | `127.0.0.1:6379` |

> Biến môi trường mẫu xem tại [`.env.example`](.env.example). `/api/v1` là prefix gốc của REST API (không trả về trang web khi mở trực tiếp — hãy dùng `/api/docs` hoặc `/health`); PostgreSQL (`:5432`) và Redis (`:6379`) giao tiếp qua giao thức TCP (dùng client chuyên dụng, không mở bằng trình duyệt).

---

## RBAC & Tài khoản Demo

Trang `/login` hỗ trợ đăng nhập 1-click ở cả **Live Demo** (gọi NestJS + PostgreSQL thật) và **Dev Mode** (mock sandbox offline, chỉ bật ở môi trường dev). Mật khẩu chung: **`Password123!`**.

| Role | Email | Scope |
| :--- | :--- | :--- |
| `admin` | `admin@acme.dev` | Toàn quyền hệ thống, user provisioning, live **Role Builder**, settings & `audit_logs` |
| `executive` | `executive@acme.dev` | CFO / Leadership **chỉ đọc** toàn bộ dashboard, báo cáo, P&L, finance, HR, projects & `audit_logs` |
| `hr` | `hr@acme.dev` | Directory, leave approval, team utilization & atomic payroll lock |
| `finance` | `finance@acme.dev` | Chart of Accounts, AR/AP invoices, credit notes, double-entry ledger, aging & profitability |
| `pm` | `pm@acme.dev` | Owned projects, Kanban tasks, budget burn, timesheet approval & **Bill Hours** (PSA AR invoice) |
| `employee` | `employee@acme.dev` | My Tasks, billable timesheets, leave requests, calendar, payslips (CSV/PDF) & profile |

---

## Cấu trúc Monorepo

| Workspace / Dir | Mô tả |
| :--- | :--- |
| `frontend/` | Next.js 15 App Router, middleware RBAC, TanStack Query hooks và domain feature slices |
| `backend/` | NestJS 12 REST BFF, guards/interceptors, DB/Redis infra và domain modules |
| `shared/` | Package `@erp/shared` — Zod contracts, DTOs, `PERMISSIONS` và business rules |
| `db/` | SQL migrations, `migrate.mjs` runner và `seed.sql` |
| `docker/` | `docker-compose.yml`, `frontend.Dockerfile`, `backend.Dockerfile` |

---

## Scripts

```bash
pnpm dev                     # Chạy song song Frontend (:3000) và Backend (:4000)
pnpm dev:fe                  # Chỉ chạy Frontend (:3000)
pnpm dev:be                  # Chỉ chạy Backend (:4000)
pnpm typecheck               # Kiểm tra TypeScript strict toàn monorepo
pnpm build                   # Build @erp/shared, backend và frontend
node db/migrate.mjs          # Chạy SQL migrations (thêm --seed để nạp seed.sql)
pnpm build && pnpm -r test   # Build và chạy unit tests các workspaces
```

## Tài liệu kỹ thuật

- [`SPEC.md`](SPEC.md) — Architecture constraints, invariants (`§V`) và API interfaces (`§I`)
- [`AGENTS.md`](AGENTS.md) — Code conventions, workspace boundaries và Git workflow
- [`docs/diagrams/`](docs/diagrams/) — Architecture, Database ER và Invoice Lifecycle diagrams
