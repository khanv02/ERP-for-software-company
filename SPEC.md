# SPEC — ERP for Software Companies

## §G Goal
Build Connected Modular Monolith ERP unifying Admin, Master Data, HR, PM, Finance & Reports on Supabase PostgreSQL via NestJS BFF & Next.js App Router.

## §C Constraints
- Stack: Next.js `^15.2.0` + React `^19.0.0` (`frontend/`), NestJS `^12.6.3` (`backend/`), Zod `^3.24.2` (`shared/` `@erp/shared`), Supabase Auth + PostgreSQL + RLS (`supabase/`), `pnpm@10.32.1` + Corepack.
- TypeScript `strict: true`; `⊥` `any` (use `unknown` + Zod or `@erp/shared` DTOs).
- Auth: Supabase Auth invite-only (`@supabase/ssr`); `⊥` public signup at `/login`; `admin` provisions users.
- BFF flow: `Browser → NestJS /api/v1/* (Bearer JWT) → Supabase PostgreSQL (user-scoped JWT + RLS)`. `SUPABASE_SERVICE_ROLE_KEY` restricted strictly to `backend/` privileged ops (user provisioning, atomic payroll lock); `⊥` in `frontend/`.
- Currency: single base currency `USD` (`NUMERIC(18, 2)`) in DB; FE handles `USD`/`VND`/`EUR` display conversion only.
- Pagination: keyset/cursor by `(created_at, id)` (`?cursor=<created_at_id>&limit=<n>`, max `100`), `⊥` unbounded list queries.
- Immutability: `locked` records (`timesheets`, `leave_requests`, `payroll_periods`, `journal_entries`) `⊥` `UPDATE`/`DELETE` via NestJS guard + DB trigger.
- Build order: `@erp/shared` contracts → `frontend/` complete (UI/routes/RBAC mocks) → `supabase/` migrations/RLS/triggers → `backend/` NestJS BFF & FE wiring.
- Migrations: `⊥` edit applied SQL files in `supabase/migrations/`; always add new migration file.
- Non-goals: `⊥` Redis, queues, microservices, multi-currency FX ledger, or auto-running test suites.

## §I Interfaces

### §I.env
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_API_URL` ! set for `frontend/`.
- `PORT`, `FRONTEND_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` ! set for `backend/`.
- `?` `RESEND_API_KEY`, `SLACK_WEBHOOK_URL` (optional notifications post-MVP).

### §I.db (`supabase/migrations/`)
- `departments`: `id, code, name, manager_id → profiles, is_active, created_at`
- `profiles`: `id → auth.users, full_name, email, role ∈ ROLES, department_id → departments, position, contract_type, annual_leave_balance, hourly_rate_usd, status, created_at`
- `accounts`: `id, code, name, type ∈ (asset|liability|equity|revenue|expense), system_code? ∈ (ar|ap|cash), balance_usd, is_active, created_at`
- `projects`: `id, code, name, client_name, pm_id → profiles, budget_hours, budget_usd, status ∈ (active|on_hold|closed), created_at`
- `timesheets`: `id, employee_id → profiles, project_id → projects, week_start, hours, note, status ∈ APPROVAL_STATUSES, approved_by → profiles, payroll_period_id → payroll_periods, created_at`
- `leave_requests`: `id, employee_id → profiles, leave_type ∈ (annual|sick|unpaid), start_date, end_date, days, reason, status ∈ APPROVAL_STATUSES, approved_by → profiles, payroll_period_id → payroll_periods, created_at`
- `payroll_periods`: `id, period_key (YYYY-MM), start_date, end_date, status ∈ (open|locked), locked_by → profiles, locked_at, created_at`
- `invoices`: `id, invoice_no, direction ∈ (ar|ap), project_id? → projects, offset_account_id → accounts, counterparty, issue_date, due_date, total_usd, status ∈ APPROVAL_STATUSES, journal_entry_id? → journal_entries, created_by → profiles, created_at`
- `journal_entries`: `id, reference_no, entry_date, description, source_type ∈ (manual|invoice|payroll), source_id?, status ∈ (draft|posted|locked), created_by → profiles, created_at`
- `journal_lines`: `id, entry_id → journal_entries (CASCADE), account_id → accounts, debit_usd, credit_usd`
- `company_settings`: `id = true` (singleton), `company_name, email_domain, card_brand, updated_at, updated_by`
- Views: `v_reports_pnl`, `v_reports_department_cost`, `v_dashboard_summary`, `v_project_logged_hours` (read-only aggregations).

### §I.api (`backend/` NestJS BFF `/api/v1/*`)
- Envelope: `200/201 { data, meta?: { nextCursor: string | null, limit: number } }` | `4xx/5xx { error: { code: string, message: string, details?: unknown } }`
- `GET /health` → `200 { status: 'ok', service: 'erp-backend' }` (public)
- `GET /api/v1/me` → `200 { data: Profile }`
- `GET|POST|PATCH /api/v1/users` → `admin` only (`POST` invites via `auth.admin`)
- `GET|PUT /api/v1/company-settings` → read all authenticated roles; replace `admin` only
- `GET /api/v1/fx-rates` → public cached USD/VND/EUR spot rates (`coinbase` primary)
- `GET|POST|PATCH /api/v1/departments` → read `admin|hr|finance|pm`; write `admin|hr`
- `GET|POST|PATCH /api/v1/accounts` → read `admin|finance|hr`; write `admin|finance`
- `GET|POST|PATCH /api/v1/projects` → read `admin|pm|finance|hr|employee`; write `admin|pm`
- `GET|POST|PATCH /api/v1/timesheets` & `POST /api/v1/timesheets/:id/{submit|approve|reject}` → owner writes `draft`; assigned `pm` or `admin` approves/rejects
- `GET|POST|PATCH /api/v1/leave-requests` & `POST /api/v1/leave-requests/:id/{submit|approve|reject}` → owner writes `draft`; `hr` or `admin` approves/rejects
- `GET|POST /api/v1/payroll-periods` & `POST /api/v1/payroll-periods/:id/lock` → `hr|admin` (`lock` atomically locks approved period items)
- `GET|POST|PATCH /api/v1/invoices` & `POST /api/v1/invoices/:id/approve` → `finance|admin` (`approve` auto-posts `journal_entries`)
- `GET|POST /api/v1/journal-entries` → `finance|admin` (manual balanced entries)
- `GET /api/v1/dashboard` → role-filtered KPIs (`admin|finance|hr|pm`)
- `GET /api/v1/reports` → P&L, project hours & department cost (`admin|finance|hr|pm`)

### §I.ui (`frontend/src/app/`)
- `/login` → email/password sign-in only (no signup link).
- App routes per `ROLE_ROUTES` (`shared/src/constants.ts`):
  - `admin`: `/dashboard`, `/admin`, `/master-data`, `/hr`, `/projects`, `/transactions`, `/reports`, `/my-workspace`
  - `hr`: `/dashboard`, `/master-data`, `/hr`, `/reports`, `/my-workspace`
  - `finance`: `/dashboard`, `/master-data`, `/transactions`, `/reports`, `/my-workspace`
  - `pm`: `/dashboard`, `/projects`, `/reports`, `/my-workspace`
  - `employee`: `/my-workspace` (`/` redirects to `/my-workspace`; other roles `/` → `/dashboard`)

## §V Invariants
- `V1`: `∀` `/api/v1/*` req → verify Supabase JWT before handler; missing/invalid → `401`.
- `V2`: `∀` protected route/API → enforce `role ∈ allowed_roles` in NestJS guard & Next.js route guard; mismatch → `403`.
- `V3`: `∀` PostgreSQL table → RLS enabled; `employee` reads/writes own rows (`auth.uid()`) only; `pm` approves `timesheets` only for projects where `projects.pm_id = auth.uid()` (or `admin`).
- `V4`: `∀` `timesheets | leave_requests | payroll_periods | journal_entries` where `status = 'locked'` → `UPDATE` & `DELETE` rejected (`409` in NestJS + PostgreSQL `BEFORE UPDATE OR DELETE` trigger).
- `V5`: `POST /api/v1/payroll-periods/:id/lock` → atomically transitions period to `locked` & updates `approved` `timesheets` (`week_start + 2 days ∈ [start_date, end_date]`, i.e. ≥ 3 Mon–Fri working days) + `leave_requests` (`start_date ∈ [start_date, end_date]`) to `locked` inside single DB transaction.
- `V6`: `∀` `journal_lines` row → `(debit_usd > 0 & credit_usd = 0) | (credit_usd > 0 & debit_usd = 0)` (`CHECK`); `∀` `journal_entries` → `SUM(debit_usd) = SUM(credit_usd)` & `≥ 2` lines (`DEFERRABLE` constraint trigger / atomic RPC + `422` in NestJS).
- `V7`: `POST /api/v1/invoices/:id/approve` → idempotent; transitions `submitted → approved` & creates linked `journal_entry` (`source_type = 'invoice'`) between `invoices.offset_account_id` & `accounts.system_code ∈ (ar|ap)` exactly once.
- `V8`: `∀` DB money column → `USD` (`NUMERIC(18, 2)`); `⊥` FX conversion persisted in DB.
- `V9`: `∀` list endpoint → cursor pagination by `(created_at DESC, id DESC)` (`cursor`, `limit ≤ 100`); deterministic order + `nextCursor`.
- `V10`: `∀` DTO/validation → defined once in `shared/src/contracts/` via Zod & imported by both `frontend/` & `backend/`.
- `V11`: `∀` date-dependent FE component (`DateRangeCalendar`) → `new Date()` initialized post-mount (`useEffect`) to avoid SSR hydration mismatch.
- `V12`: `INSERT`, `submit`, or `approve/reject` of `timesheets` (`week_start + 2 days`) / `leave_requests` (`start_date`) falling inside a `locked` `payroll_period` → rejected (`409` in NestJS + DB trigger).
- `V13`: `POST /api/v1/leave-requests/:id/approve` (`leave_type = 'annual'`) → atomically verify `days ≤ profiles.annual_leave_balance` & decrement balance (`422` if insufficient).
- `V14`: `createLeaveRequestSchema` computes Mon–Fri working days from `[startDate, endDate]`; rejects weekend-only ranges and requires `days` to match working days (`0.5` allowed only when `startDate === endDate` is a working day).

## §T Tasks
id|status|task|cites
---|---|---|---
T1|x|Add `*.tsbuildinfo` to `.gitignore`, untrack `frontend/tsconfig.tsbuildinfo`, fix `shared` build + `docker/backend.Dockerfile` for `@erp/shared`|I.env
T2|x|Define Zod contracts & DTOs in `shared/src/contracts/` (`auth`, `admin`, `master-data`, `hr`, `projects`, `transactions`, `reports`, `pagination`)|V9,V10,I.api
T3|x|Fix `DateRangeCalendar` SSR date hydration & slice/wire `Pagination` across `transactions`, `admin`, `master-data`, `reports` views|V9,V11
T4|x|Build `/login` page + `@supabase/ssr` session helper & replace Dev Role Switcher (`RouteGuard` + `ROLE_ROUTES` done)|V1,V2,I.ui
T5|x|Build `/hr` UI (`leave_requests` approval, `profiles` directory, `payroll_periods` close modal) with `@erp/shared` mock shapes|V5,V10,I.ui
T6|x|Build `/projects` UI (`projects` list/form, weekly `timesheets` approval table) with `@erp/shared` mock shapes|V3,V10,I.ui
T7|x|Build `/my-workspace` UI (personal weekly timesheet form, leave request form, payslip/lock status) & role-aware `/dashboard` widgets|V2,V8,I.ui
T8|x|Create `supabase/migrations/0001_core_schema.sql` (10 tables, FKs, `USD` checks, `reports` views)|V6,V8,I.db
T9|x|Create `supabase/migrations/0002_rls_and_lock_triggers.sql` (RLS policies ∀ table, `locked` update/delete/insert triggers, deferred journal balance trigger, `seed.sql`)|V3,V4,V5,V6,V12,I.db
T10|x|Implement NestJS auth/role guards (`JwtAuthGuard`, `RolesGuard`, user-scoped Supabase client, `ZodValidationPipe`, standard error filter) in `backend/src/common/`|V1,V2,V3,I.api
T11|x|Implement `admin` & `master-data` NestJS modules (`/api/v1/me`, `/users` invite, `/departments`, `/accounts`) with cursor pagination|V2,V9,V10,I.api
T12|x|Implement `hr` & `projects` NestJS modules (`/projects`, `/timesheets` submit/approve/reject, `/leave-requests` + `V13` balance deduct, `/payroll-periods/:id/lock`)|V3,V4,V5,V9,V12,V13,I.api
T13|x|Implement `transactions` NestJS module (`/invoices` + idempotent auto-post `approve`, `/journal-entries` double-entry validation)|V4,V6,V7,V8,I.api
T14|x|Implement `dashboard` & `reports` NestJS modules (role-filtered KPIs, P&L, project hours, department cost)|V2,V8,I.api
T15|x|Replace FE mock data across all 8 app pages with live `frontend/src/features/*/api.ts` calls to NestJS BFF|V1,V10,I.api,I.ui
T16|.|Run `pnpm typecheck`, `pnpm build`, and verify Docker compose + end-to-end role flows manually|V1,V4,V7
T17|x|Create `supabase/migrations/0004_security_hardening.sql` (revoke `rpc_*` from `anon`/`authenticated`, pin `search_path` on triggers) & apply to Supabase|V1,V2,V3
T18|x|Wire live Dashboard history & Reports charts, hide mock-only widgets in Live Mode, add HR/Projects rejection reason modal|V2,I.ui
T19|x|Provision first admin user (`backend/scripts/seed-admin.mjs`) & verify live 5-role E2E flows on Supabase Cloud|V1,V2,V3
T20|x|Run `pnpm build` and all workspace unit tests (`shared`, `backend`, `frontend`)|V10
T21|x|Move `current_user_role()` to `private` schema via `0005_private_role_helper.sql` & verify 0 Security Advisor warnings|V3
T22|x|Refactor `erp-store.tsx` to React Query `useInfiniteQuery` & wire `nextCursor` Load More pagination across views|V9,I.ui
T23|x|Standardize resource-oriented API/store CRUD, persist `company_settings` (`GET/PUT`), add Topbar currency switcher & fix HR pagination/modal awaits|I.api,I.ui

## §B Bugs
id|date|cause|fix
---|---|---|---
