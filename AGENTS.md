# AGENTS.md

## 1. Project Context & Tech Stack
**ERP for a software company** built as a **Connected Modular Monolith**, unifying HR, PM, Finance, Audit, and Admin on a single source of truth (**PostgreSQL 16 + Redis 7**).

- **Runtime & Package Manager:** Node.js `>=20.0.0`, `pnpm` workspaces (`>=9.0.0`).
- **Frontend (`frontend/`):** Next.js `^15.2.0` (App Router), React `^19.0.0`, TypeScript `^5.8.2`, `@tanstack/react-query`, `gsap`, `lucide-react` `^1.88.0`.
- **Backend (`backend/`):** NestJS `^12.6.3` (`@nestjs/platform-express`), TypeScript `^5.8.2`, `pg` (node-postgres), `ioredis`, `jsonwebtoken`, `cookie-parser`, `helmet`, `@nestjs/throttler`, `@nestjs/swagger`, Zod `^3.24.2`.
- **Shared (`shared/`):** `@erp/shared` package containing Zod `^3.24.2`, shared TypeScript types/DTOs, and constants.
- **Database & Cache (`db/`, `docker/`):** Standalone PostgreSQL 16 (RLS via `erp_app` `NOBYPASSRLS` + `SET LOCAL app.current_user_id`, triggers, views, atomic PL/pgSQL RPCs) + Redis 7 (FX caching & instant JWT session revocation).

---

## 2. Commands
Run from repo root (`erp/`):
```bash
pnpm install        # Install dependencies across all workspaces
pnpm dev            # Run frontend (:3000) and backend (:4000) in parallel
pnpm dev:fe         # Run frontend only
pnpm dev:be         # Run backend only
pnpm build          # Build all packages
pnpm typecheck      # Typecheck entire repo (tsc --noEmit)
docker compose -f docker/docker-compose.yml up --build   # Run frontend + backend containers
```
*(Note: Workspace unit tests exist in `shared/`, `frontend/`, and `backend/` via `pnpm --filter @erp/shared test`, `pnpm --filter frontend test`, and `pnpm --filter backend test`; root `lint` script is not configured yet.)*

---

## 3. Architecture & Directory Map
Dependency flow: `frontend` → `@erp/shared` ← `backend` → `PostgreSQL 16 + Redis 7`.
Frontend must **not** contain heavy business logic or secret keys; all business operations go through the Backend API (with HttpOnly `erp_session` JWT cookie).

```text
erp/
├── docker/               # Docker setup (docker-compose.yml, frontend.Dockerfile, backend.Dockerfile)
├── docs/                 # UI design references (figma/) & screenshots/
├── frontend/src/
│   ├── app/              # Next.js App Router (login/, (app)/{dashboard,admin,master-data,hr,projects,transactions,reports,my-workspace})
│   ├── features/         # Colocated domain slices (<domain>/{*-view.tsx, *-modals.tsx, api.ts, mock-data.ts})
│   ├── components/       # Shared UI reused across >= 2 features (layout/, ui/)
│   └── lib/              # app-providers.tsx, query-provider.tsx, erp-store.tsx, role-context.tsx, i18n/, api-client.ts, supabase.ts
├── backend/src/
│   ├── main.ts           # NestJS bootstrap, /api/v1 global prefix, CORS
│   ├── app.module.ts     # Root module wiring global guards & exception filter
│   ├── health.controller.ts # Public GET / and GET /health endpoints
│   ├── common/           # JwtAuthGuard, RolesGuard, ZodValidationPipe, AllExceptionsFilter, SupabaseModule, cursor.ts, errors.ts
│   └── modules/          # Domain modules: admin/, master-data/, projects/, hr/, transactions/, reports/
├── shared/src/
│   ├── index.ts          # Barrel export
│   ├── constants.ts      # ROLES, APPROVAL_STATUSES, ROLE_ROUTES
│   ├── contracts/        # Single-source Zod schemas + z.infer DTOs (common, auth, admin, master-data, hr, projects, transactions, reports)
│   └── domain/           # Pure shared business rules (hr-rules.ts: lock/approve/submit)
└── supabase/
    ├── migrations/       # 0001_core_schema.sql & 0002_rls_and_lock_triggers.sql (RLS, triggers, atomic RPCs)
    ├── seed.sql          # Idempotent dev seed data
    └── config.toml       # Supabase config
```

---

## 4. Code Style & Conventions
- **Type-safety:** 100% TypeScript `strict: true`. Avoid `any`; use `unknown` + Zod parsing or types from `@erp/shared`.
- **Naming:**
  - Files/folders: `kebab-case` (e.g., `leave-request.service.ts`). React components: `PascalCase` exports inside `kebab-case` files.
  - Database SQL: `snake_case` with plural table names (`profiles`, `leave_requests`, `timesheets`).
- **Validation & Contracts:** Define Zod schemas and inferred DTOs in `shared/src/` and import from `@erp/shared` in both `frontend` and `backend`. Never duplicate schemas.
- **State & Data Fetching:** Prefer React Server Components for list/static views; colocate feature API calls in `frontend/src/features/<domain>/api.ts` using `lib/api-client.ts`.
- **Error Handling:** Backend returns standardized JSON errors via middleware in `backend/src/common/`; never swallow errors (`empty catch`).
- **Prefer:** `zod`, `@erp/shared`, Supabase Auth & RLS.
- **Documentation:** Write all documentation (docs, specs, code comments, etc.) in **English** to save tokens and optimize agent comprehension, except `README.md`.
- **Avoid:** Calling `SUPABASE_SERVICE_ROLE_KEY` in `frontend/`; adding heavy ORMs or extra state libraries unless strictly needed.

---

## 5. Boundaries (Do's & Don'ts)
- **DO NOT** edit SQL files in `db/migrations/` that have already been applied; always create a new migration file for schema changes.
- **DO NOT** manually edit `pnpm-lock.yaml`, commit `.env` / `.env.local`, or hardcode API keys/JWT secrets.
- **DO NOT** bypass JWT verification, backend role guards, or PostgreSQL RLS (`erp_app`) for convenience.
- **DO NOT** allow editing/deleting records in `locked` status (locked timesheets/leaves for payroll or invoicing).
- **DO NOT** automatically run the test suite after code edits; only run tests when explicitly requested by the user (prefer `pnpm typecheck` for quick checks).
- **KEEP IT MINIMAL:** Avoid premature infrastructure (Redis, queues, microservices) until scale-out is explicitly required.

---

## 6. Git Workflow & Branching
- **Protected `main`:** Keep `main` always buildable (`pnpm typecheck` passes). Never force-push `main` or leave half-finished WIP directly on `main`.
- **Branch per Task / Feature:** Branch off `main` using `<type>/<scope>-<short-kebab>` (e.g. `feat/shared-contracts`, `feat/fe-hr-page`, `feat/be-auth`, `fix/fe-wallet`). Keep one branch focused on one `SPEC.md` task (`§T`) or isolated fix so any branch can be reverted independently.
- **Backup Before Risky Changes:** Create a backup branch/tag (e.g. `backup/<name>-YYYYMMDD`) before rebasing, rewriting history, or applying destructive DB/schema refactors.
- **Scoped Commits:** Use Conventional Commits scoped by workspace folder (`(frontend)`, `(backend)`, `(shared)`, `(docker)`, `(supabase)`), and omit the scope for root/global changes (`docs: ...`, `chore: ...`). Split multi-package changes into separate scoped commits.
- **Merge & Cleanup:** Merge back to `main` only after `pnpm typecheck` passes, then delete the merged feature branch.
