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

- **Frontend:** Next.js 15 (App Router), React 19, TypeScript (`strict`), TanStack React Query (lazy per-feature server state + keyset pagination), live Admin Role Builder UI, permission-driven SSR Middleware, song ngữ `VI/EN`, Dual-Theme.
- **Backend (BFF):** NestJS 12, REST API `/api/v1/*`, `pg` (parameterized SQL), Zod validation (`@erp/shared`), `HttpOnly` JWT Cookie + `scrypt`, `@RequirePermission` PBAC, PSA project billing (`POST /projects/:id/generate-invoice` + `FOR UPDATE`), server-side SQL CTE reports (`/reports/aging`, `/reports/utilization`, `/reports/project-profitability`, `/notifications/summary`), OpenAPI/Swagger.
- **Database:** PostgreSQL 16 với **Dynamic Row-Level Security (RLS)** (`erp_app` `NOBYPASSRLS`, `private.has_permission(perm)`), 25-permission catalog (`roles`/`permissions`/`role_permissions`), `DEFERRABLE` double-entry balance trigger, immutability triggers, PL/pgSQL RPCs, composite cursor indexes và `pg_trgm`/`unaccent` full-text search.
- **Cache & Security:** Redis 7 cho versioned cache-aside, instant permission revocation khi sửa role, distributed rate limiting, login lockout, JWT revocation và `Idempotency-Key` (tự động fallback về PostgreSQL khi Redis offline).

---

## Quick Start

**Yêu cầu:** `Node.js >= 22`, `pnpm >= 9`, `Docker` + `Docker Compose`.

### Local Development (hot-reload)
```bash
cp .env.example .env
pnpm install
docker compose -f docker/docker-compose.yml up -d postgres redis
pnpm dev
```

### Full Docker Stack
```bash
docker compose -f docker/docker-compose.yml up --build
```

### Services & Ports

| Service | Port | Endpoint |
| :--- | :--- | :--- |
| **Frontend** | `3000` | `http://localhost:3000/login` |
| **Backend API** | `4000` | `http://localhost:4000/api/v1` |
| **Swagger UI** | `4000` | `http://localhost:4000/api/docs` |
| **Healthcheck** | `4000` | `http://localhost:4000/health` |
| **PostgreSQL** | `5432` | `localhost:5432` (`erp`) |
| **Redis** | `6379` | `localhost:6379` |

> Biến môi trường mẫu xem tại [`.env.example`](.env.example).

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
| `shared/` | Package `@erp/shared` — Zod contracts, DTOs, `ROLE_ROUTES` và business rules |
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
