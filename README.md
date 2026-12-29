<div align="center">

<img src="docs/banner.svg" alt="ERP for Software Companies" width="100%" />

# ERP for Software Companies

**Self-Hosted Connected Modular Monolith ERP cho công ty phần mềm — hợp nhất Quản trị, Nhân sự, Dự án (Kanban), Lịch công ty, Kế toán Kép, Tìm kiếm Toàn cục & Kiểm toán trên PostgreSQL 16 + Redis 7.**

<p>
  <img src="https://img.shields.io/badge/version-2.2.0-1d4ed8" alt="Version" />
  <img src="https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs" alt="Next.js 15" />
  <img src="https://img.shields.io/badge/NestJS-12-e0234e?logo=nestjs" alt="NestJS 12" />
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178c6?logo=typescript" alt="TypeScript" />
  <img src="https://img.shields.io/badge/PostgreSQL-16-4169e1?logo=postgresql&logoColor=white" alt="PostgreSQL 16" />
  <img src="https://img.shields.io/badge/Redis-7-dc382d?logo=redis&logoColor=white" alt="Redis 7" />
  <img src="https://img.shields.io/badge/Docker-Compose-2496ed?logo=docker&logoColor=white" alt="Docker Compose" />
  <img src="https://img.shields.io/badge/OpenAPI-Swagger-85ea2d?logo=swagger&logoColor=black" alt="Swagger" />
</p>

<p>
  <a href="#giao-diện-hệ-thống">Giao diện</a> •
  <a href="#tính-năng-nổi-bật">Tính năng</a> •
  <a href="#kiến-trúc-hệ-thống">Kiến trúc</a> •
  <a href="#cấu-trúc-thư-mục">Cấu trúc</a> •
  <a href="#chạy-nhanh-với-docker">Chạy nhanh</a> •
  <a href="#tài-khoản-demo--dev-mode">Demo 5 Role</a> •
  <a href="#api--swagger">API</a> •
  <a href="#kiểm-thử--ci">Kiểm thử &amp; CI</a>
</p>

</div>

---

## Giao diện hệ thống

<div align="center">
  <img src="docs/screenshots/dashboard.png" alt="Dashboard — Thống kê điều hành & Báo cáo Doanh thu" width="100%" />
  <p><sub><b>Tổng quan Điều hành (Dashboard):</b> Thống kê 4 chỉ số, Ví tổng quan, Bộ chọn tỷ giá trực tiếp và Biểu đồ Doanh thu / Chi phí phân kỳ.</sub></p>
</div>

| Đăng nhập (Live Demo & Dev Mode) | Bảng Kanban Dự án |
| :---: | :---: |
| <img src="docs/screenshots/login.png" alt="Login Split-Screen UI" width="100%" /> | <img src="docs/screenshots/kanban.png" alt="Projects Kanban Board" width="100%" /> |

| Lịch công ty (Company Calendar) | Không gian Nhân viên (6 trang độc lập) |
| :---: | :---: |
| <img src="docs/screenshots/calendar.png" alt="Company Calendar" width="100%" /> | <img src="docs/screenshots/employee-workspace.png" alt="Employee Workspace 6-page Sidebar" width="100%" /> |

---

## Giới thiệu

Dữ liệu được nhập **một lần** và liên thông xuyên suốt qua một nguồn sự thật duy nhất (**PostgreSQL 16**):

**Admin & Master Data → My Workspace / Projects (Kanban) / Calendar / HR → Payroll Lock & Double-Entry Finance → Global Search, Audit Trail & Reports**

Dự án theo kiến trúc **Connected Modular Monolith** tự vận hành 100% (không phụ thuộc BaaS bên thứ ba), khởi chạy trọn bộ bằng một lệnh `docker compose up` với **PostgreSQL 16** (RLS `NOBYPASSRLS`, triggers, SQL views, atomic PL/pgSQL RPCs, `pg_trgm`/`unaccent`), **Redis 7** (cache-aside, distributed rate limiting, khóa đăng nhập, idempotency tài chính, thu hồi JWT tức thì), **NestJS 12 BFF**, và **Next.js 15 App Router** (Classic Light ↔ Dark Indigo, song ngữ VI/EN, logo `</>` tối giản đơn sắc).

---

## Tính năng nổi bật

- **Không gian làm việc chuyên biệt cho từng vai trò (5 Roles):**
  - **Admin (`/admin`, `/dashboard`):** Ma trận phân quyền **RBAC & RLS**, quản lý người dùng, cấu hình công ty, và **Nhật ký kiểm toán bất biến (`audit_logs`)** lưu trước/sau (`before_data`, `after_data`).
  - **PM (`/projects`, `/calendar`):** Bảng **Kanban kéo thả** (`project_tasks` có RLS), theo dõi **Tiến độ đốt ngân sách dự án (Budget Burn)**, **Tải công việc đội ngũ (Team Workload)** và duyệt timesheet.
  - **HR (`/hr`, `/calendar`):** Quản lý nhân sự, phân tích **Hiệu suất & Cảnh báo quá tải (>45h/tuần)**, duyệt nghỉ phép trừ phép năm nguyên tử (`SELECT ... FOR UPDATE`), và **Khóa kỳ lương nguyên tử (`rpc_lock_payroll_period`)**.
  - **Finance (`/transactions`, `/reports`):** **Kế toán kép (Double-Entry)** cân bằng tự động bằng `DEFERRABLE` trigger, vòng đời hóa đơn AR/AP (`draft → submitted → approved → paid | reversed` kèm **Credit Note** đảo bút toán), và **Báo cáo Tuổi nợ AR / AP Aging** (`Trong hạn`, `1–30`, `31–60`, `>60 ngày`) xuất CSV.
  - **Employee (6 trang Sidebar độc lập):** **Công việc của tôi** (`/my-workspace` — Kanban cá nhân + ghi giờ 1 chạm), **Chấm công** (`/my-workspace/timesheets`), **Nghỉ phép** (`/my-workspace/leaves`), **Lịch công ty** (`/calendar`), **Phiếu lương** (`/my-workspace/payslips` — xuất CSV / In PDF), và **Hồ sơ cá nhân** (`/my-workspace/profile`).
- **Bảo mật nhiều lớp (Defense-in-Depth) & Self-Hosted Auth:**
  - **HttpOnly Cookie JWT + `scrypt`:** Băm mật khẩu bằng `crypto.scryptSync` + `timingSafeEqual`; JWT lưu trong cookie `HttpOnly; SameSite=Lax` chống XSS.
  - **PostgreSQL Row-Level Security (RLS) độc lập:** Hai pool tách biệt — `erp_app` (`NOSUPERUSER NOBYPASSRLS`) gắn `SET LOCAL app.current_user_id` trong mọi transaction để DB ép phân quyền tầng dòng; `erp_admin` giới hạn cho auth, audit logs và atomic RPCs.
  - **Redis Security & Cache-Aside:** Thu hồi JWT tức thì khi đăng xuất/đổi quyền/đổi mật khẩu (`revoked:user:<id>`); khóa tạm email 15 phút sau 5 lần sai (`429 ACCOUNT_LOCKED`); rate limiting phân tán; cache-aside phân tầng (`auth:profile`, `company_settings`, FX stampede dedup, versioned `dashboard`/`reports`/`search`); hỗ trợ **`Idempotency-Key`** cho giao dịch tài chính và chốt lương; tự degrade về PostgreSQL khi Redis gián đoạn.
- **Tìm kiếm Toàn cục (`Ctrl+K` / `⌘K`) & Xuất dữ liệu:**
  - Migration `0004_search_indexes.sql` dùng `pg_trgm` + `unaccent` + GIN trigram indexes hỗ trợ tìm **không dấu tiếng Việt** (`nguyen` → `Nguyễn`) và tuân thủ RLS cho mọi vai trò.
  - Xuất **CSV** (chống formula injection) và **In / PDF** cho Báo cáo, Tuổi nợ AR/AP, Bút toán và Phiếu lương; hỗ trợ gửi email mời qua **Resend** (`RESEND_API_KEY`) và cảnh báo **Slack** (`SLACK_WEBHOOK_URL`).
- **Trải nghiệm hiện đại:**
  - Trang `/login` split-screen 2 cột tích hợp công tắc **Live Demo ↔ Dev Mode** trực tiếp, chuyển tài khoản nhanh 1-click trên menu Avatar ở Topbar, giao diện **Classic Light ↔ Dark Indigo**, song ngữ **VI / EN**, và quy đổi tiền tệ hiển thị **USD / VND / EUR**.

---

## Công nghệ sử dụng

| Thành phần | Công nghệ | Vai trò trong hệ thống |
| :--- | :--- | :--- |
| **Frontend** | Next.js 15 (App Router), React 19, TypeScript | SSR Middleware RBAC, TanStack React Query (`useInfiniteQuery`), Kanban & Calendar, Global `Ctrl+K` Search, GSAP, Dual-Theme & Print/PDF |
| **Backend** | NestJS 12, TypeScript, `pg` (node-postgres) | REST BFF `/api/v1/*`, parameterized SQL, ZodValidationPipe, Helmet, Throttler, IdempotencyInterceptor, Swagger `/api/docs` |
| **Database** | PostgreSQL 16 (Docker) | 14 bảng (gồm `project_tasks`), 5 SQL views, RLS (`NOBYPASSRLS`), triggers bất biến & cân bằng, 7 atomic PL/pgSQL RPCs, `pg_trgm` + `unaccent` |
| **Cache & Security** | Redis 7 (`ioredis`) | Cache-aside (`auth:profile`, `company_settings`, `dashboard`/`reports`, `search`, FX), rate limiting phân tán, login lockout, `Idempotency-Key` & JWT revocation |
| **Shared** | `@erp/shared` | Single-source Zod schemas + DTOs + `ROLE_ROUTES` + pure HR rules dùng chung FE & BE |
| **DevOps & CI** | Docker Compose, GitHub Actions, pnpm 10 | 1-command stack + CI tự dựng Postgres 16 & Redis 7, chạy migration `0001..0006`, typecheck, build & bộ test |

---

## Kiến trúc hệ thống

```mermaid
flowchart LR
  U["Browser / Next.js 15 (:3000)"] -->|"HttpOnly Cookie (erp_session)"| MW["Next.js Middleware RBAC"]
  MW -->|"GET /api/v1/me (4s timeout)"| API["NestJS 12 BFF (:4000 /api/v1/*)"]
  U -->|"React Query · Kanban · Ctrl+K Search"| API
  API -->|"Helmet · Throttler · JwtAuth · Roles · Idempotency"| SVC["Domain Services + Zod"]
  SVC -->|"Cache-Aside · Rate Limit · Lockout · Revocation · Idempotency"| REDIS[("Redis 7 (:6379)")]
  SVC -->|"erp_app (RLS + pg_trgm/unaccent)"| PG[("PostgreSQL 16 (:5432)\nRLS · Triggers · Views · RPCs")]
  SVC -->|"erp_admin (Auth · Audit · Atomic RPCs)"| PG
  SVC -.->|"Spot FX · Invite Email · Alerts"| EXT["Coinbase / Resend / Slack"]
```

> Xem thêm sơ đồ chi tiết đã render trong `docs/diagrams/rendered/`:
> [Kiến trúc](docs/diagrams/rendered/01-architecture.svg) · [Cơ sở dữ liệu (ER)](docs/diagrams/rendered/02-database-er.svg) · [Vòng đời Hóa đơn](docs/diagrams/rendered/03-invoice-lifecycle.svg) · [Lộ trình đọc code](docs/diagrams/rendered/04-reading-roadmap.svg)

---

## Cấu trúc thư mục

```text
erp/
├── .github/workflows/ci.yml      # GitHub Actions CI (Postgres 16 + Redis 7 + Unit & Integration tests)
├── db/
│   ├── init/00-init-erp.sh       # Auto-init role erp_app + chạy migration khi bật Docker Postgres
│   ├── migrations/               # 0001_schema .. 0006_fix_pm_task_update_rls (RLS, triggers, RPCs, pg_trgm, project_tasks)
│   ├── migrate.mjs               # Runner migration & seed idempotent
│   └── seed.sql                  # Dữ liệu mẫu + 5 tài khoản demo (scrypt hashes) + task Kanban mẫu
├── docker/                       # docker-compose.yml, backend.Dockerfile, frontend.Dockerfile
├── docs/                         # banner.svg, screenshots/, figma/ & diagrams/
├── shared/                       # @erp/shared — single-source contracts & domain rules
│   └── src/
│       ├── constants.ts          # ROLES, APPROVAL_STATUSES, ROLE_ROUTES
│       ├── contracts/            # Zod schemas: common, auth, admin, master-data, hr, projects (+tasks), transactions, reports, search
│       └── domain/hr-rules.ts    # Pure business rules (working days, Wednesday period rule, lock/approve/submit)
├── backend/                      # NestJS 12 BFF API (:4000)
│   ├── scripts/seed-admin.mjs    # CLI khởi tạo tài khoản admin độc lập
│   ├── test/                     # Unit tests (common, redis-tier12, search-notifications, tasks) & integration.test.mjs
│   └── src/
│       ├── main.ts               # Bootstrap ứng dụng
│       ├── app.setup.ts          # Helmet, CORS, trust proxy, /api/v1 prefix & Swagger /api/docs
│       ├── app.module.ts         # Root module (RedisThrottlerStorage, global guards & filters)
│       ├── health.controller.ts  # GET / và GET /health (kiểm tra Postgres + Redis)
│       ├── fx.controller.ts      # GET /api/v1/fx-rates (L1 + Redis + stampede dedup)
│       ├── common/
│       │   ├── security/         # jwt-auth.guard, roles.guard, app-throttler.guard, decorators, auth.types, password
│       │   ├── infra/            # database.module, database.service, redis.service, redis-throttler.storage, audit.service, notification.service
│       │   └── http/             # all-exceptions.filter, idempotency.interceptor, zod-validation.pipe, errors, cursor
│       └── modules/              # auth/, admin/, master-data/, projects/ (+tasks), hr/, transactions/, reports/, search/
└── frontend/                     # Next.js 15 App Router (:3000)
    ├── test/lib-utils.test.mjs   # Unit tests (currency, paginate, CSV escape, budget burn, AR/AP aging, team utilization)
    └── src/
        ├── middleware.ts         # SSR RBAC route guard
        ├── app/                  # icon.svg, login/, set-password/, health/, dev-mode/, (app)/{dashboard,calendar,admin,master-data,hr,projects,transactions,reports,my-workspace/{timesheets,leaves,payslips,profile}}
        ├── components/           # layout/ (topbar, sidebar, global-search) & ui/ (brand-logo, modal, pagination, badges)
        ├── features/             # Domain slices: admin, auth, calendar, dashboard, dev, hr, master-data, my-workspace, projects (+kanban), reports, transactions
        └── lib/                  # api-client, erp-store, erp-analytics, role-context, theme-context, currency-context, company-settings, use-query-search, csv, i18n/
```

---

## Chạy nhanh với Docker

### Cách 1: Local Dev (PostgreSQL + Redis trong Docker, FE/BE hot-reload)
```bash
# 1. Cài đặt dependencies toàn monorepo
pnpm install

# 2. Khởi chạy PostgreSQL 16 + Redis 7 (tự động migrate & seed)
docker compose -f docker/docker-compose.yml up -d postgres redis

# 3. Chạy song song Frontend (:3000) và Backend (:4000)
pnpm dev
```

### Cách 2: Chạy trọn bộ 4 container bằng 1 lệnh
```bash
docker compose -f docker/docker-compose.yml up --build
```

- **Web App:** `http://localhost:3000/login`
- **Swagger OpenAPI Docs:** `http://localhost:4000/api/docs`
- **Health Check (Postgres + Redis):** `http://localhost:4000/health`
- **Áp dụng migration mới / reset seed:** `node db/migrate.mjs` hoặc `node db/migrate.mjs --seed`

<details>
<summary><b>Biến môi trường chính (<code>.env.example</code>)</b></summary>

| Biến | Bắt buộc | Mô tả |
|---|---|---|
| `DATABASE_URL` | Có | Chuỗi kết nối role `erp_app` (`NOBYPASSRLS`) cho truy vấn người dùng |
| `DATABASE_ADMIN_URL` | Có | Chuỗi kết nối `erp_admin` cho auth, migrations, audit và atomic RPCs |
| `REDIS_URL` | Khuyến nghị | URL Redis 7 (`redis://localhost:6379`); tự degrade về Postgres nếu bỏ trống |
| `JWT_SECRET` | Có | Chuỗi bí mật HS256 (≥ 16 ký tự, nên 64 hex chars ở production) |
| `FRONTEND_URL` / `NEXT_PUBLIC_API_URL` | Có | Origin CORS và địa chỉ API cho trình duyệt |
| `INTERNAL_API_URL` | Docker | URL nội bộ cho Next.js middleware (`http://backend:4000` trong Docker Compose) |
| `TRUST_PROXY` | Tuỳ chọn | Đặt `true` khi chạy sau Nginx/Cloudflare để rate limit đọc đúng IP thật |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `SLACK_WEBHOOK_URL` | Tuỳ chọn | Bật gửi email mời tài khoản (Resend) và cảnh báo Slack |

</details>

---

## Tài khoản Demo & Dev Mode

Trên trang `/login`, mục **Vào nhanh 5 vai trò** có công tắc chuyển trực tiếp giữa:
- **Live Demo:** Đăng nhập thật qua NestJS + PostgreSQL 16 + Redis 7 (mật khẩu chung **`Password123!`**).
- **Dev Mode** *(chỉ bật khi chạy `pnpm dev`, tự ẩn ở production)*: Vào trực tiếp dữ liệu mock ngay trên trình duyệt để xem nhanh UI kể cả khi chưa bật Backend.

| Vai trò | Email | Mật khẩu | Trang mặc định | Phạm vi chính |
|---|---|---|---|---|
| **`admin`** | `admin@acme.dev` | `Password123!` | `/dashboard` | Toàn quyền + quản lý user + Ma trận RBAC & **Audit Logs** |
| **`hr`** | `hr@acme.dev` | `Password123!` | `/dashboard` | Phòng ban, Hiệu suất/Quá tải đội ngũ, duyệt nghỉ phép & chốt kỳ lương |
| **`finance`** | `finance@acme.dev` | `Password123!` | `/dashboard` | Tài khoản kế toán, duyệt/thanh toán/credit note hóa đơn, bút toán kép & Tuổi nợ AR/AP |
| **`pm`** | `pm@acme.dev` | `Password123!` | `/dashboard` | Dự án quản lý, Kanban, Budget Burn, Team Workload & duyệt timesheet |
| **`employee`** | `employee@acme.dev` | `Password123!` | `/my-workspace` | 6 trang độc lập: Công việc (Kanban), Chấm công, Nghỉ phép, Lịch công ty, Phiếu lương CSV/PDF, Hồ sơ |

---

## Technical Challenges & Engineering Trade-offs

1. **Tại sao chọn `pg` (raw parameterized SQL) thay vì ORM?**
   - Khai thác trực tiếp tính năng PostgreSQL 16: `DEFERRABLE` constraint triggers cân bằng sổ cái kép, SQL views tổng hợp báo cáo, `SELECT ... FOR UPDATE` chống race condition, `SET LOCAL app.current_user_id` cho RLS, và `pg_trgm`/`unaccent` cho tìm kiếm tiếng Việt không dấu.
2. **Duy trì PostgreSQL RLS không phụ thuộc Supabase:**
   - Tách riêng role `erp_app` (`NOSUPERUSER NOBYPASSRLS`) với quyền tối thiểu (không truy cập `public.users` hay `rpc_*`). Mọi truy vấn người dùng chạy qua `withUserTransaction(userId)` — đảm bảo defense-in-depth kể cả khi tầng service thiếu điều kiện `WHERE`.
3. **Microsecond Keyset Cursor Pagination `(created_at, id) < ($1, $2)`:**
   - Tránh suy giảm hiệu năng $O(N)$ của `OFFSET` và giữ nguyên độ chính xác microsecond của `timestamptz` (OID `1184`) qua custom `pg` type parser để không trượt cursor.
4. **Redis Cache-Aside an toàn với RLS & Idempotency tài chính:**
   - Mọi key cache theo vai trò đều mã hóa phạm vi truy cập (`pm:<userId>`), invalidation tức thì bằng `reports:version` (`INCR`) sau commit, và kết hợp `Idempotency-Key` (Redis `SET NX`) cùng unique index `uq_journal_entries_source` để giữ phương trình kế toán `Assets = Liabilities + Equity + Revenue - Expense` luôn cân bằng tuyệt đối.

---

## API & Swagger

Tất cả endpoint danh sách hỗ trợ `?cursor=<base64url>&limit=<1..100>&q=<keyword>` và trả envelope chuẩn `{ data, meta?: { nextCursor, limit } }`. Mở **`http://localhost:4000/api/docs`** để xem và test trực tiếp OpenAPI spec.

<details>
<summary><b>Xem danh sách endpoint chính</b></summary>

| Nhóm | Endpoints | Quyền |
|---|---|---|
| **System & Docs** | `GET /health` · `GET /api/docs` · `GET /api/v1/fx-rates` | Public |
| **Search** | `GET /api/v1/search?q=<term>&limit=<1..10>` (Topbar `Ctrl+K`) + `?q=` trên danh sách | Authenticated (RLS) |
| **Auth** | `POST /api/v1/auth/{login\|logout\|change-password}` · `GET /api/v1/me` | Public / Authenticated |
| **Admin & Audit** | `GET\|POST\|PATCH /api/v1/users` · `GET\|PUT /api/v1/company-settings` · `GET /api/v1/audit-logs` | `admin` |
| **Master Data** | `GET\|POST\|PATCH /api/v1/departments` · `GET\|POST\|PATCH /api/v1/accounts` | `admin \| hr \| finance` |
| **Projects, Tasks & Time** | `GET\|POST\|PATCH /api/v1/projects` · `GET\|POST\|PATCH\|DELETE /api/v1/tasks` · `GET\|POST\|PATCH\|DELETE /api/v1/timesheets` · `POST /:id/{submit\|approve\|reject}` | Owner / `pm \| admin` |
| **HR & Payroll** | `GET\|POST\|PATCH\|DELETE /api/v1/leave-requests` · `POST /:id/{submit\|approve\|reject}` · `GET\|POST /api/v1/payroll-periods` · `POST /:id/lock` (`Idempotency-Key`) | Owner / `hr \| admin` |
| **Finance** | `GET\|POST\|PATCH /api/v1/invoices` · `POST /:id/{approve\|pay\|credit-note}` · `GET\|POST /api/v1/journal-entries` (`Idempotency-Key`) | `finance \| admin` |
| **Reports** | `GET /api/v1/dashboard` · `GET /api/v1/reports?kind=pnl\|project_hours\|department_cost` | `admin \| finance \| hr \| pm` |

</details>

---

## Kiểm thử & CI

```bash
pnpm typecheck                          # Kiểm tra TypeScript strict toàn monorepo
pnpm build                              # Build @erp/shared, backend và frontend
pnpm --filter @erp/shared test          # 11 unit tests (Zod schemas & HR rules)
pnpm --filter frontend test             # 6 unit tests (currency, paginate, CSV, budget burn, AR/AP aging, team utilization)
pnpm --filter backend test              # 30 unit tests (cursor, errors, password, Redis Tier 1–2, Search RLS, Tasks, Notification, Logout)
pnpm --filter backend test:integration  # 7 integration tests trực tiếp trên PostgreSQL 16 + Redis 7
```
