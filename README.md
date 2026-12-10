# ERP for Software Companies

ERP theo mô hình **Connected Modular Monolith** cho công ty phần mềm: HR, PM, Kế toán và Admin dùng chung một nguồn dữ liệu (**Supabase PostgreSQL**) — nhập một lần, liên thông **Admin → Master Data → Transactions → Reports**.

![Dashboard](docs/screenshots/dashboard.jpeg)

*Giao diện Dashboard hiện tại (dữ liệu mock).*

## Tech Stack

- **Monorepo:** Node.js `>=20`, pnpm `10.32.1` (workspaces)
- **Frontend (`frontend/`):** Next.js 15 (App Router), React 19, TypeScript, CSS Modules, GSAP, i18n `VI / EN`
- **Backend (`backend/`):** NestJS 12 (Express), TypeScript, tsx, Zod
- **Shared (`shared/`):** `@erp/shared` — Zod schemas, types, constants, pure domain rules
- **DB & Auth (`supabase/`):** PostgreSQL, Auth JWT, RLS, migrations (`0001`–`0004`) & triggers/RPCs
- **Container (`docker/`):** Docker Compose

## Cấu trúc

```text
frontend/   Next.js UI
backend/    NestJS REST API
shared/     @erp/shared dùng chung FE & BE
supabase/   Migrations, seed, config
docker/     docker-compose + Dockerfiles
docs/       Tham chiếu Figma + ảnh chụp UI
```

## Kiến trúc

```text
frontend (:3000) ──JWT──> backend (:4000) ──service role──> supabase (Postgres + RLS)
        └────────── @erp/shared (Zod contracts) ──────────┘
```

## Trạng thái module

| Module | UI | API | DB |
| --- | --- | --- | --- |
| Auth | có (`/login`) | `/api/v1/me` | `profiles` + RLS |
| Dashboard | có | `/api/v1/dashboard` | `v_dashboard_summary` |
| Master Data | có | `/departments`, `/accounts` | `departments`, `accounts` |
| Transactions | có | `/invoices`, `/journal-entries` | `invoices`, `journal_*` |
| Reports | có | `/api/v1/reports` | `v_reports_*`, `v_project_logged_hours` |
| Admin | có | `/api/v1/users` | `profiles` + `auth.admin` |
| HR | có | `/leave-requests`, `/payroll-periods` | `leave_requests`, `payroll_periods` |
| Projects | có | `/projects`, `/timesheets` | `projects`, `timesheets` |
| My Workspace | có | `/timesheets`, `/leave-requests` | RLS theo `auth.uid()` |

UI tự dùng **Live API** khi đã cấu hình Supabase `.env` (kèm Dev Mode mock khi chưa cấu hình DB ở môi trường dev); còn bước kiểm thử end-to-end trên Supabase local & Docker (`SPEC.md` T16).

## Yêu cầu môi trường

- Node.js `>=20`, pnpm `>=9` (repo pin `pnpm@10.32.1` qua Corepack)
- Docker — cần cho `docker compose` và Supabase local
- [Supabase CLI](https://supabase.com/docs/guides/cli) — chỉ khi chạy DB local

## Chạy dự án

```bash
corepack enable
pnpm install
pnpm dev            # FE :3000 + BE :4000
```

Các lệnh khác: `pnpm dev:fe`, `pnpm dev:be`, `pnpm typecheck`, `pnpm build`.
Docker: `docker compose -f docker/docker-compose.yml up --build`.
Kết nối Supabase thật: copy `.env.example` → `.env` (hoặc điền `SUPABASE_SERVICE_ROLE_KEY`), tạo tài khoản Admin đầu tiên rồi chạy:

```bash
node backend/scripts/seed-admin.mjs admin@company.com StrongPass123 "ERP Admin"
pnpm dev
```

## Supabase local

```bash
supabase start      # Postgres + Auth + Storage
supabase db reset   # apply migrations/ + seed.sql
```

Cấu hình: `supabase/config.toml`. Seed: `supabase/seed.sql`.

## Đường dẫn local

- Frontend `http://localhost:3000`: `/dashboard`, `/admin`, `/master-data`, `/transactions`, `/reports`, `/hr`, `/projects`, `/my-workspace`, `/login`
- Backend `http://localhost:4000`: `/health`

## Credit

UI tham khảo từ Figma Community — [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), đã chỉnh sửa cho ERP:

- [Md. Masum Rana](https://www.figma.com/files/team/1601184709555114414/resources/community/@4844378c_c043_4?fuid=1601184707742325082)
- [Haviz Enggar](https://www.figma.com/files/team/1601184709555114414/resources/community/@arshaviz)
