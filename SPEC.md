# SPEC — ERP for Software Companies

## §G Goal
Build self-hosted Connected Modular Monolith ERP unifying Admin, Master Data, HR, PM, Double-Entry Finance, Search, Audit & Reports on PostgreSQL 16 + Redis 7 via NestJS BFF & Next.js App Router.

## §C Constraints
- Stack: Next.js `^15.2.0` + React `^19.0.0` (`frontend/`), NestJS `^12.6.3` (`backend/`), Zod `^3.24.2` (`shared/` `@erp/shared`), PostgreSQL 16 + Redis 7 (`db/`, `docker/`), `pnpm` workspaces.
- TypeScript `strict: true`; `⊥` `any` (use `unknown` + Zod or `@erp/shared` DTOs).
- Auth: self-hosted `scrypt` password hash + `HttpOnly; SameSite=Lax` JWT cookie (`erp_session`); `⊥` public signup at `/login`; `admin` provisions users.
- BFF flow: `Browser → Next.js Middleware RBAC → NestJS /api/v1/* (JWT + Redis revocation/profile cache) → PostgreSQL 16 (erp_app NOBYPASSRLS + SET LOCAL app.current_user_id)`. `erp_admin` pool restricted strictly to auth, audit logs & atomic PL/pgSQL RPCs.
- Redis 7 (`ioredis` + `bullmq`): graceful degradation to PostgreSQL on outage; handles JWT revocation, distributed `@nestjs/throttler`, per-email login lockout, `Idempotency-Key` replay, FX cache, cache-aside reads (`auth:profile`, `company_settings`, versioned RLS-scoped `dashboard`/`reports`/`search`), and Hybrid Outbox → BullMQ relay (`erp-jobs`, `noeviction`).
- Currency: single base currency `USD` (`NUMERIC(18, 2)`) in DB; FE handles `USD`/`VND`/`EUR` display conversion only.
- Pagination: keyset/cursor by `(created_at DESC, id DESC)` (`?cursor=<base64url>&limit=<1..100>&q=<opt>`), `⊥` unbounded list queries.
- Immutability: `locked` records (`timesheets`, `leave_requests`, `payroll_periods`, `journal_entries`) & `audit_logs` `⊥` `UPDATE`/`DELETE` via NestJS guard + DB trigger.
- Migrations: `⊥` edit applied SQL files in `db/migrations/`; always add new migration file.
- Non-goals: `⊥` microservices, external BaaS lock-in, multi-currency FX ledger, or auto-running full integration suite after edits.

## §I Interfaces

### §I.env
- `DATABASE_URL` (`erp_app`), `DATABASE_ADMIN_URL` (`erp_admin`), `JWT_SECRET` ! set for `backend/`; `?` `REDIS_URL`, `PORT`, `FRONTEND_URL`.
- `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_DEMO_LOGIN_ENABLED` ! set for `frontend/`.
- `?` `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `SLACK_WEBHOOK_URL` (optional outbound invite emails & Slack alerts).
- `?` `BULLMQ_ENABLED`, `BULLMQ_SCHEDULERS_ENABLED`, `BULLMQ_CONCURRENCY`, `OVERDUE_DIGEST_CRON` (BullMQ relay/scheduler controls).

### §I.db (`db/migrations/`)
- `0001_schema.sql`: `users`, `departments`, `profiles`, `accounts`, `projects`, `payroll_periods`, `timesheets`, `leave_requests`, `journal_entries`, `journal_lines`, `invoices`, `company_settings`; views `v_reports_pnl`, `v_reports_department_cost`, `v_dashboard_summary`, `v_project_logged_hours`, `v_reports_project_hours`.
- `0002_rls_triggers_functions.sql`: RLS policies ∀ table (`erp_app`), `locked` triggers, deferred journal balance trigger, atomic PL/pgSQL RPCs (`rpc_approve_leave`, `rpc_approve_invoice`, `rpc_lock_payroll_period`, `rpc_create_journal_entry`).
- `0003_audit_payments_and_resubmission.sql`: immutable `audit_logs`, invoice `paid`/`reversed` lifecycle (`rpc_pay_invoice`, `rpc_reverse_invoice`), rejected resubmission support.
- `0004_search_indexes.sql`: `pg_trgm` + `unaccent` extensions, `immutable_unaccent(text)`, GIN trigram indexes ∀ searchable ERP tables.
- `0005_project_tasks.sql`: `project_tasks` Kanban table, `erp_app` RLS policies (admin/pm/employee), board & `pg_trgm` indexes.
- `0006_fix_pm_task_update_rls.sql`: allow `pm` assigned to task on other project → update `status|position` under RLS.
- `0007_psa_project_billing.sql`: `projects.billing_rate_usd`, `timesheets.{is_billable,billed_invoice_id}` + CHECK constraint, `prevent_locked_timesheet_mutation()` (supports Order A bill, Order B payroll-lock, Order C credit-note unbill), `rpc_reverse_invoice` unbilling, owner RLS `billed_invoice_id IS NULL`, atomic `rpc_generate_project_invoice`.
- `0008_dynamic_rbac.sql`: `roles`, `permissions` (25 orthogonal codes), `role_permissions`, `executive` read-only role, FK `profiles.role → roles.slug`, system-role & admin lockout triggers, `private.has_permission(text)` / `private.is_active_user()`, dynamic RLS across all 13 tables.
- `0009_rbac_and_psa_hardening.sql`: dynamic admin permissions in `rpc_approve_invoice`.
- `0010_perf_indexes.sql`: composite/partial performance indexes & sargable dashboard view.
- `0011_system_design_hardening.sql`: `users.sessions_revoked_at`, `outbox_events` transactional outbox (CHECK constraints + partial poll index + RLS lockdown), append-only `SECURITY DEFINER` RPCs `rpc_record_audit` & `rpc_enqueue_outbox`.
- `0012_security_and_audit_rpc_hardening.sql`: bind `rpc_record_audit` actor (`id`/`email`/`role`) strictly to `public.profiles` when `session_user = 'erp_app'` and revoke `EXECUTE` on `rpc_enqueue_outbox` from `erp_app`.

### §I.api (`backend/` NestJS BFF `/api/v1/*`)
- Envelope: `200/201 { data, meta?: { nextCursor: string | null, limit: number } }` | `4xx/5xx { error: { code: string, message: string, details?: unknown, requestId?: string } }`
- `GET /health/live` → `200 { status: 'alive', service: 'erp-backend', uptimeSec }`; `GET /health/ready` & `GET /health` → `200` (`ok|degraded`) or `503` (`unhealthy|draining`); non-prod adds `pool`, `outbox`, `bullmq` (`waiting` incl. `prioritized`), `eventLoopLagMs` (public)
- `GET /api/docs` → Swagger OpenAPI UI (non-prod or `ENABLE_SWAGGER=true`)
- `POST /api/v1/auth/{login|logout|logout-all|change-password}` → HttpOnly cookie JWT (`jti` per-device logout + DB-backed `sessions_revoked_at` global revocation) + per-email lockout (`5` fails / 15m → `429`)
- `GET /api/v1/me` → `200 { data: Profile }`
- `GET /api/v1/search?q=<1..100>&limit=<1..10>` → RLS-scoped global search across allowed entities (Redis cached 30s)
- `GET|POST|PATCH /api/v1/users` → `admin` (`POST` sends Resend invite email when configured); `GET /api/v1/audit-logs` → `admin:audit_logs`
- `GET|POST|PATCH|DELETE /api/v1/roles` → `admin:roles` (`GET` also `admin:users`); live CRUD + Redis `auth:profile` invalidation for all affected users + system/in-use role protection
- `GET|PUT /api/v1/company-settings` → read all roles (Redis cached); replace `admin`
- `GET /api/v1/fx-rates` → public cached USD/VND/EUR spot rates (L1 + Redis + stampede dedup)
- `GET|POST|PATCH /api/v1/departments` → read `admin|hr|finance|pm`; write `admin|hr` (`?q=` supported)
- `GET|POST|PATCH /api/v1/accounts` → read `admin|finance|hr`; write `admin|finance` (`?q=` supported)
- `GET|POST|PATCH /api/v1/projects` → read all roles (employee directory-only, PM own-only); write `admin|pm` (`?q=` supported)
- `POST /api/v1/projects/:id/generate-invoice` → `admin|pm|finance` (PM own-only; idempotent via `Idempotency-Key` + `FOR UPDATE` RPC; optional `offsetAccountId` defaults to active revenue account for PM least-privilege RLS)
- `GET|POST|PATCH|DELETE /api/v1/tasks` → Kanban tasks; `admin|pm` manage (PM own projects only); `employee` reads/moves `status|position` on assigned tasks only (`?q=&projectId=&status=`)
- `GET|POST|PATCH|DELETE /api/v1/timesheets` & `POST /:id/{submit|approve|reject}` → owner writes `draft|rejected`; assigned `pm|admin` decides (`?q=` supported)
- `GET|POST|PATCH|DELETE /api/v1/leave-requests` & `POST /:id/{submit|approve|reject}` → owner writes `draft|rejected`; `hr|admin` decides (`?q=` supported)
- `GET|POST /api/v1/payroll-periods` & `POST /:id/lock` → `hr|admin` (idempotent via `Idempotency-Key`, Slack alert on lock)
- `GET|POST|PATCH /api/v1/invoices` & `POST /:id/{approve|pay|credit-note}` → `finance|admin` (idempotent via `Idempotency-Key`, Slack alert on approve/pay, `?q=` supported)
- `GET|POST /api/v1/journal-entries` → `finance|admin` (idempotent via `Idempotency-Key`, `?q=` supported)
- `GET /api/v1/dashboard` & `GET /api/v1/reports` → role-filtered KPIs & reports (versioned Redis cache-aside, PM keys include `userId`)
- `GET /api/v1/reports/aging` → `admin|finance` SQL `GROUP BY` AR/AP aging buckets across 100% of approved unpaid invoices (versioned Redis cache-aside)
- `GET /api/v1/reports/utilization` → `admin|hr|pm` PostgreSQL CTE weekly hours & leave utilization per employee (`pm` scoped to own projects via `erp_app` RLS, least-privilege `position: null`; versioned Redis cache-aside)
- `GET /api/v1/reports/project-profitability` → `admin|finance|pm` SQL CTE billed AR revenue vs. labor cost & unbilled billable hours per project (`pm` scoped to own projects, zero employee-rate leak; versioned Redis cache-aside)
- `GET /api/v1/notifications/summary` → all roles lightweight SQL `COUNT(*)` badges & latest locked/open payroll periods for Topbar (versioned Redis cache-aside keyed by `role:userId`)

### §I.ui (`frontend/src/app/`)
- `/login` → email/password sign-in + optional demo 1-click login; `/set-password` for invited users.
- App routes derived dynamically from `APP_ROUTES` + `getRoutesForPermissions` (`shared/src/constants.ts`):
  - `admin`: `/dashboard`, `/calendar`, `/admin`, `/master-data`, `/hr`, `/projects`, `/transactions`, `/reports`, `/my-workspace`
  - `executive`: read-only `/dashboard`, `/calendar`, `/admin` (audit logs), `/master-data`, `/hr`, `/projects`, `/transactions`, `/reports`, `/my-workspace`
  - `hr`: `/dashboard`, `/calendar`, `/master-data`, `/hr`, `/reports`, `/my-workspace`
  - `finance`: `/dashboard`, `/calendar`, `/master-data`, `/transactions`, `/reports`, `/my-workspace`
  - `pm`: `/dashboard`, `/calendar`, `/projects`, `/reports`, `/my-workspace`
  - `employee`: `/my-workspace` (My Tasks), `/my-workspace/{timesheets,leaves,payslips,profile}`, `/calendar` (`/` → `/my-workspace`; other roles `/` → `/dashboard`)
- Grouped domain Sidebar (6 standalone Employee pages), minimalist monochrome `</>` `BrandLogo` + `icon.svg`, Vuexy-style Dashboard (Statistics strip + diverging Revenue Report), Admin Roles & Permissions matrix, Company Calendar (`/calendar`), Project Kanban Board (`/projects`), PM Budget Burn & Team Workload, HR Utilization & Burnout, Finance AR/AP Aging, Global Topbar search (`Ctrl+K` / `⌘K`), CSV & Print/PDF exports.

## §V Invariants
- `V1`: `∀` `/api/v1/*` req (non-public) → verify HS256 JWT + Redis `revoked:jti:<jti>` / `revoked:user:<id>` + PG `users.sessions_revoked_at` (`iatMs <= revokedBefore` → `401`).
- `V2`: `∀` protected route/API → enforce dynamic `@RequirePermission` in NestJS `RolesGuard` (`403`) & `canAccessRouteWithPermissions` in Next.js middleware (redirect).
- `V3`: `∀` PostgreSQL table → RLS enabled via `erp_app` (`NOBYPASSRLS`); `employee` reads/writes own rows only; `pm` sees/approves only projects where `pm_id = current_user_id` (or `admin`).
- `V4`: `∀` `timesheets | leave_requests | payroll_periods | journal_entries` where `status = 'locked'`, & `∀` `audit_logs` → `UPDATE`/`DELETE` rejected (`409` in NestJS + DB trigger).
- `V5`: `POST /api/v1/payroll-periods/:id/lock` → blocks if pending `submitted` items exist; atomically locks period + approved timesheets (`week_start + 2 days ∈ [start_date, end_date]`) + approved leaves (`start_date ∈ [start_date, end_date]`).
- `V6`: `∀` `journal_lines` row → single positive side (`CHECK`); `∀` `journal_entries` → `SUM(debit_usd) = SUM(credit_usd)` & `≥ 2` lines (`DEFERRABLE` trigger + `422` in NestJS).
- `V7`: `POST /api/v1/invoices/:id/{approve|pay|credit-note}` → idempotent via DB `FOR UPDATE` + `uq_journal_entries_source` + optional `Idempotency-Key` header in Redis.
- `V8`: `∀` DB money column → `USD` (`NUMERIC(18, 2)`); `⊥` FX conversion persisted in DB.
- `V9`: `∀` list endpoint → cursor pagination by `(created_at DESC, id DESC)` (`cursor`, `limit ≤ 100`, optional `q`); deterministic order + `nextCursor`.
- `V10`: `∀` DTO/validation → defined once in `shared/src/contracts/` via Zod & imported by both `frontend/` & `backend/`.
- `V11`: `∀` date/URL-dependent FE component → browser-only state (`new Date()`, `window.location.search`) initialized post-mount (`useEffect`) to avoid SSR hydration mismatch.
- `V12`: `INSERT`, `submit`, or `approve/reject` of `timesheets`/`leave_requests` inside a `locked` `payroll_period` → rejected (`409`).
- `V13`: `POST /api/v1/leave-requests/:id/approve` (`leave_type = 'annual'`) → atomically verify `days ≤ profiles.annual_leave_balance` & decrement (`422` if insufficient).
- `V14`: `createLeaveRequestSchema` computes Mon–Fri working days from `[startDate, endDate]`; rejects weekend-only ranges; `0.5` allowed only when `startDate === endDate` is a working day.
- `V15`: `∀` Redis-cached role/user data (`dashboard`, `reports`, `search`, `auth:profile`) → cache key ! encode caller authorization scope (`userId` for `pm`/user-scoped data); Redis outage → graceful fallback to PostgreSQL.
- `V16`: `∀` billable timesheet (`is_billable = true`, `status ∈ {'approved','locked'}`) → `billed_invoice_id` transitions strictly atomic via `rpc_generate_project_invoice` (`FOR UPDATE` ordered by `id`, prevents double-billing) & cleared only by `rpc_reverse_invoice` on AR credit-note reversal; billed timesheet `⊥` edit/delete.
- `V17`: `∀` `/api/v1/*` permission-gated endpoint & PostgreSQL RLS policy → authorize via dynamic `role_permissions` (`@RequirePermission` + `private.has_permission(perm)`); role mutation invalidates Redis `auth:profile` for all assigned users & bumps `ver:finance|hr|projects|search`; `admin` permissions & `is_system` roles `⊥` remove/delete (`409`).
- `V18`: `∀` HTTP req → `X-Request-Id` propagated via `AsyncLocalStorage` across FE, structured JSON logs, SQL timings, `audit_logs.metadata.requestId` & `ApiError.error.requestId`; PG enforces `lock_timeout (3s) < statement_timeout (10s) < idle_in_tx (15s) < HTTP (20s) < Idempotency TTL (30s)`; `55P03→409`, `57014→504`.
- `V19`: `∀` `Idempotency-Key` replay → SHA-256 canonical body hash checked via `timingSafeEqual`; payload mismatch → `422 IDEMPOTENCY_PAYLOAD_MISMATCH`.
- `V20`: `∀` JWT logout → revokes `jti` only; `logout-all`/password/role/status revocation persists `users.sessions_revoked_at` in PG + Redis; `audit_logs` & `outbox_events` co-committed atomically via `SECURITY DEFINER` RPCs (zero plaintext passwords in outbox JSONB).
- `V21`: `∀` outbox event → relayed to BullMQ (`erp-jobs`, isolated `RedisOptions`, `jobId = outbox-<id>-<attempt>`, priority `1` invites / `5` alerts, `concurrency: 5`, `limiter: 10/s`, PG keeps 5-attempt backoff & DLQ); Redis/BullMQ outage → immediate inline PG fallback (`V15`). Redis runs `noeviction`.

## §T Tasks
id|status|task|cites
---|---|---|---
T1-T23|x|MVP ERP (shared Zod contracts, Next.js 8-page RBAC UI, double-entry ledger, HR/Payroll lock, cursor pagination, live FX switcher)|V1-V14
T24|x|Migrate from Supabase to standalone PostgreSQL 16 (`erp_app` `NOBYPASSRLS` + `erp_admin`), self-hosted `scrypt`/HttpOnly JWT, `audit_logs`, invoice pay/credit-note, Dual-Theme UI & CI|V1-V14,I.db
T25|x|Implement Redis Tier 1 & Tier 2: `RedisThrottlerStorage`, L1-first FX stampede lock, cache-aside (`auth:profile`, `company_settings`, versioned `dashboard`/`reports`), per-email login lockout, `IdempotencyInterceptor` + unit tests|V1,V7,V15
T26|x|Add Global Search (`0004_search_indexes.sql`, `GET /api/v1/search`, Topbar `Ctrl+K`, server-side `?q=` across list pages), Resend/Slack `NotificationService`, and Print/PDF + Payslip CSV exports|V3,V9,V11,V15
T27|x|Add Vuexy-inspired grouped Sidebar & Dashboard (Statistics + diverging P&L Revenue Report), Admin Roles & Permissions Matrix, Company Calendar (`/calendar`), and Project Kanban Board (`0005_project_tasks.sql`, `/api/v1/tasks`)|V2,V3,V9,V10,V11
T28|x|Phase A role upgrades & audit hardening: Employee 6-page Sidebar split (`/my-workspace/{timesheets,leaves,payslips,profile}`), PM Budget Burn & Team Workload, HR Utilization & Burnout (`computeTeamUtilization`), Finance AR/AP Aging (`computeAgingBuckets`), `0006_fix_pm_task_update_rls.sql`, tightened UI copy, minimalist monochrome `</>` logo|V2,V3,V5,V9,V10,V11
T29|x|Migrate FE server state from monolithic `erp-store.tsx` to colocated TanStack Query hooks (`erpKeys`) & add SQL+Redis aggregation endpoints (`/reports/aging`, `/reports/utilization`, `/notifications/summary`) removing 50-row client caps in Reports, Projects, HR, and Topbar|V2,V3,V9,V10,V15
T30|x|Add PSA Project Billing & Profitability (`0007_psa_project_billing.sql`, `POST /api/v1/projects/:id/generate-invoice`, `GET /api/v1/reports/project-profitability`, billable timesheet checkbox, `BillProjectModal`, Margin cards + CSV export)|V2,V3,V4,V7,V10,V11,V15,V16
T31|x|Add Dynamic Custom Roles (PBAC): `0008_dynamic_rbac.sql` (`roles`/`permissions`/`role_permissions`, `private.has_permission`, `executive` read-only role), `/api/v1/roles` CRUD with Redis invalidation, `@RequirePermission` across backend, permission-driven middleware/sidebar/views, live Admin Role Builder UI|V1,V2,V3,V10,V15,V17
T32|x|Lean Production-Ready System Design Hardening: `AsyncLocalStorage` `X-Request-Id` JSON logging, PG timeout hierarchy (`3s/10s/15s`), `LifecycleService` + `/health/{live,ready}` (`503`), SHA-256 payload-bound idempotency, `jti` logout + `users.sessions_revoked_at` fallback, `0011_system_design_hardening.sql` (`outbox_events` + `SECURITY DEFINER` atomic audit/outbox RPCs + `OutboxWorkerService`), API CSP, Redis AOF & `127.0.0.1` Docker port binds|V1,V7,V15,V18,V19,V20
T33|x|BullMQ Hybrid Outbox Relay & Job Schedulers: `bullmq` (`erp-jobs` queue/worker, isolated `RedisOptions`, fast-fail `Queue`, `concurrency: 5`, `limiter: 10/s`, priority `1/5`), shared `dispatchOutboxEvent` + claim/attempt guards, post-commit coalesced `nudge()`, `FxService` refresh-ahead (`*/8 * * * *` UTC), daily overdue AR Slack digest (single CTE + dedup rollback), daily 30-day outbox pruning, Redis `noeviction`, `0012_security_and_audit_rpc_hardening.sql`|V15,V20,V21

## §B Bugs
id|date|cause|fix
---|---|---|---
B1|2026-12-27|`changePassword` activating `invited` user skipped `bumpReportsVersion()`|bump reports version when `wasInvited`
B2|2026-12-29|`AppThrottlerGuard` inherited `ThrottlerGuard` `Reflector` metadata from peer-resolved `@nestjs/core` copy, crashing `tsx watch` (`pnpm dev:be`) with `UnknownDependenciesException`|explicit constructor `@Inject(Reflector)` + `@InjectThrottlerOptions()` + `@InjectThrottlerStorage()` in `AppThrottlerGuard`
