<div align="center">

<img src="docs/banner.svg" alt="ERP for Software Companies" width="100%" />

# ERP for Software Companies

**Self-Hosted Connected Modular Monolith ERP cho công ty phần mềm — hợp nhất Admin, Nhân sự, Dự án, Kế toán Kép, Tìm kiếm Toàn cục & Kiểm toán trên PostgreSQL 16 + Redis 7.**

<p>
  <img src="https://img.shields.io/badge/version-2.1.0-1d4ed8" alt="Version" />
  <img src="https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs" alt="Next.js 15" />
  <img src="https://img.shields.io/badge/NestJS-12-e0234e?logo=nestjs" alt="NestJS 12" />
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178c6?logo=typescript" alt="TypeScript" />
  <img src="https://img.shields.io/badge/PostgreSQL-16-4169e1?logo=postgresql&logoColor=white" alt="PostgreSQL 16" />
  <img src="https://img.shields.io/badge/Redis-7-dc382d?logo=redis&logoColor=white" alt="Redis 7" />
  <img src="https://img.shields.io/badge/Docker-Compose-2496ed?logo=docker&logoColor=white" alt="Docker Compose" />
  <img src="https://img.shields.io/badge/OpenAPI-Swagger-85ea2d?logo=swagger&logoColor=black" alt="Swagger" />
</p>

<p>
  <a href="#tính-năng-nổi-bật">Tính năng</a> •
  <a href="#kiến-trúc-hệ-thống">Kiến trúc</a> •
  <a href="#cấu-trúc-thư-mục">Cấu trúc thư mục</a> •
  <a href="#chạy-nhanh-với-docker">Chạy nhanh</a> •
  <a href="#tài-khoản-demo-5-vai-trò">Demo 5 Role</a> •
  <a href="#api--swagger">API</a> •
  <a href="#kiểm-thử--ci">Kiểm thử &amp; CI</a>
</p>

</div>

---

<div align="center">
  <img src="docs/screenshots/dashboard.jpeg" alt="Dashboard" width="100%" />
</div>

## Giới thiệu

Dữ liệu được nhập **một lần** và liên thông xuyên suốt qua một nguồn sự thật duy nhất (**PostgreSQL 16**):

**Admin & Master Data → My Workspace / Projects / HR → Payroll Lock & Double-Entry Finance → Global Search, Audit Trail & Reports**

Dự án theo kiến trúc **Connected Modular Monolith** tự vận hành 100% (không phụ thuộc BaaS bên thứ ba), khởi chạy trọn bộ bằng một lệnh `docker compose up` với **PostgreSQL 16** (RLS `NOBYPASSRLS`, triggers, SQL views, atomic PL/pgSQL RPCs, `pg_trgm`/`unaccent`), **Redis 7** (cache-aside, distributed rate limiting, khóa đăng nhập, idempotency tài chính, thu hồi JWT tức thì), **NestJS 12 BFF**, và **Next.js 15 App Router** (Classic Light ↔ Dark Indigo + GSAP 60fps).

---

## Tính năng nổi bật

- **Bảo mật nhiều lớp (Defense-in-Depth) & Self-Hosted Auth:**
  - **HttpOnly Cookie JWT + `scrypt`:** Băm mật khẩu bằng `crypto.scryptSync` + `timingSafeEqual`; JWT lưu trong cookie `HttpOnly; SameSite=Lax` chống XSS.
  - **PostgreSQL Row-Level Security (RLS) độc lập:** Hai pool tách biệt — `erp_app` (`NOSUPERUSER NOBYPASSRLS`) gắn `SET LOCAL app.current_user_id` trong mọi transaction để DB ép phân quyền ở tầng dòng; `erp_admin` chỉ dùng cho auth, audit logs và atomic RPCs.
  - **Redis Security & Resilience:** Thu hồi JWT tức thì khi **đăng xuất**, khóa tài khoản, đổi role hoặc đổi mật khẩu (`revoked:user:<id>`); khóa tạm email 15 phút sau 5 lần sai mật khẩu (`429 ACCOUNT_LOCKED`); rate limiting phân tán qua Redis (`@nestjs/throttler` + `trust proxy`); tự động fallback về PostgreSQL và reconnect nếu Redis tạm gián đoạn.
- **Redis Cache-Aside & An toàn Giao dịch Tài chính:**
  - Cache-aside phân tầng cho hồ sơ xác thực (`auth:profile:<id>`), `company_settings`, tỷ giá FX (L1 + Redis + chống cache stampede), và báo cáo/dashboard/tìm kiếm gắn `reports:version` + cô lập key theo từng `pm:<userId>`.
  - Hỗ trợ header **`Idempotency-Key`** (khóa `SET NX` 30s + replay 24h với header `Idempotency-Replayed: true`) cho tạo/duyệt/thanh toán/hoàn hủy hóa đơn, bút toán kép và chốt kỳ lương.
- **Tìm kiếm Toàn cục (`Ctrl+K` / `⌘K`) & Tìm kiếm Server-Side:**
  - Migration `0004_search_indexes.sql` bật `pg_trgm` + `unaccent` + GIN trigram indexes giúp tìm **không dấu tiếng Việt** (`nguyen` → `Nguyễn`) và chịu lỗi chính tả.
  - `GET /api/v1/search` chạy hoàn toàn trong `withUserTransaction` (tuân thủ RLS theo 5 vai trò) và tự chuyển đúng tab/bộ lọc khi bấm kết quả; các thanh tìm kiếm trên từng trang đều gọi `?q=` về server (không giới hạn ở các trang cursor đã tải).
- **Kế toán kép (Double-Entry Accounting) hoàn chỉnh:**
  - Trigger `DEFERRABLE` bảo đảm mọi bút toán luôn cân bằng (`SUM(debit) = SUM(credit)`) và ≥ 2 dòng; chặn sửa loại tài khoản đã có phát sinh.
  - Vòng đời hóa đơn AR/AP: `draft → submitted → approved` (tự động hạch toán công nợ idempotent) → **`paid`** hoặc **`reversed`** (sinh **Credit Note** đảo bút toán, không xóa lịch sử kế toán).
  - **Segregation of Duties:** Chặn tự duyệt hóa đơn, timesheet và đơn nghỉ phép của chính mình.
- **Nhân sự, Timesheet, Chốt kỳ lương & Thông báo:**
  - Tự tính ngày công Mon–Fri (`0.5` ngày cho đơn trong ngày), chặn trùng lịch nghỉ, trừ phép năm nguyên tử (`SELECT ... FOR UPDATE`), giới hạn 80h/tuần, xóa bản nháp (`DELETE`) & sửa gửi lại đơn bị từ chối.
  - Chốt kỳ lương nguyên tử (`rpc_lock_payroll_period`) chặn khóa nếu còn đơn treo và đóng băng mọi bản ghi `locked` bằng DB trigger.
  - **Thông báo & Xuất dữ liệu:** Gửi email mời nhân sự qua **Resend** (`RESEND_API_KEY`) và cảnh báo **Slack** (`SLACK_WEBHOOK_URL`) khi chốt lương/duyệt/thanh toán hóa đơn; hỗ trợ **CSV** (chống formula injection) và **In / PDF** cho Báo cáo, Bút toán và Phiếu lương cá nhân.
- **Nhật ký kiểm toán bất biến (`audit_logs`) & Giao diện Dual-Theme:**
  - Lưu trước/sau (`before_data`, `after_data`) mọi thao tác nhạy cảm; trigger `trg_audit_logs_immutable` cấm `UPDATE`/`DELETE` kể cả superuser; xem trực tiếp tại `/admin`.
  - Chuyển đổi mượt **Classic Light ↔ Dark Indigo**, song ngữ **VI / EN**, quy đổi hiển thị **USD / VND / EUR** và hiệu ứng GSAP tôn trọng `prefers-reduced-motion`.

---

## Công nghệ sử dụng

| Thành phần | Công nghệ | Vai trò trong hệ thống |
| :--- | :--- | :--- |
| **Frontend** | Next.js 15 (App Router), React 19, TypeScript | SSR Middleware RBAC (4s timeout), TanStack React Query (`useInfiniteQuery`), Global `Ctrl+K` Search, GSAP, Dual-Theme & Print/PDF |
| **Backend** | NestJS 12, TypeScript, `pg` (node-postgres) | REST BFF `/api/v1/*`, parameterized SQL, ZodValidationPipe, Helmet, Throttler, IdempotencyInterceptor, Swagger `/api/docs` |
| **Database** | PostgreSQL 16 (Docker) | 13 bảng, 5 SQL views, RLS (`NOBYPASSRLS`), triggers bất biến & cân bằng, 7 atomic PL/pgSQL RPCs, `pg_trgm` + `unaccent` |
| **Cache & Security** | Redis 7 (`ioredis`) | Cache-aside (`auth:profile`, `company_settings`, `dashboard`/`reports`, `search`, FX), rate limiting phân tán, login lockout, `Idempotency-Key` & JWT revocation |
| **Shared** | `@erp/shared` | Single-source Zod schemas + DTOs + `ROLE_ROUTES` + pure HR rules dùng chung FE & BE |
| **DevOps & CI** | Docker Compose, GitHub Actions, pnpm 10 | 1-command stack + CI tự dựng Postgres 16 & Redis 7, chạy migration, typecheck, build & toàn bộ 41 tests |

---

## Kiến trúc hệ thống

```mermaid
flowchart LR
  U["Browser / Next.js 15 (:3000)"] -->|"HttpOnly Cookie (erp_session)"| MW["Next.js Middleware RBAC"]
  MW -->|"GET /api/v1/me (4s timeout)"| API["NestJS 12 BFF (:4000 /api/v1/*)"]
  U -->|"React Query + Ctrl+K Search"| API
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
├── .github/workflows/ci.yml      # GitHub Actions CI (Postgres 16 + Redis 7 + 41 tests)
├── db/
│   ├── init/00-init-erp.sh       # Auto-init role erp_app + chạy migration khi bật Docker Postgres
│   ├── migrations/               # 0001_schema .. 0004_search_indexes (RLS, triggers, RPCs, pg_trgm)
│   ├── migrate.mjs               # Runner migration & seed idempotent
│   └── seed.sql                  # Dữ liệu mẫu + 5 tài khoản demo (scrypt hashes)
├── docker/                       # docker-compose.yml, backend.Dockerfile, frontend.Dockerfile
├── docs/                         # Banner, screenshots, Figma & sơ đồ Mermaid (docs/diagrams/)
├── shared/                       # @erp/shared — single-source contracts & domain rules
│   └── src/
│       ├── constants.ts          # ROLES, APPROVAL_STATUSES, ROLE_ROUTES
│       ├── contracts/            # Zod schemas: common, auth, admin, master-data, hr, projects, transactions, reports, search
│       └── domain/hr-rules.ts    # Pure business rules (leave working days, lock/approve/submit)
├── backend/                      # NestJS 12 BFF API (:4000)
│   ├── scripts/seed-admin.mjs    # CLI khởi tạo tài khoản admin độc lập
│   ├── test/                     # Unit tests (common, redis-tier12, search-notifications) & integration.test.mjs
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
│       └── modules/              # auth/, admin/, master-data/, projects/, hr/, transactions/, reports/, search/
└── frontend/                     # Next.js 15 App Router (:3000)
    ├── test/lib-utils.test.mjs   # Unit tests (currency, paginate, CSV escape)
    └── src/
        ├── middleware.ts         # SSR RBAC route guard
        ├── app/                  # login/, set-password/, health/, dev-mode/, (app)/{8 màn hình nghiệp vụ}
        ├── components/           # layout/ (topbar, sidebar, global-search) & ui/ (modal, pagination, badges)
        ├── features/             # Domain slices: admin, auth, dashboard, dev, hr, master-data, my-workspace, projects, reports, transactions
        └── lib/                  # api-client, erp-store, role-context, theme-context, currency-context, company-settings, use-query-search, csv, i18n/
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

## Tài khoản Demo (5 vai trò)

Tất cả tài khoản mẫu dùng chung mật khẩu **`Password123!`** và có nút **đăng nhập nhanh 1-click** trên trang `/login` (gọi API xác thực thật):

| Vai trò | Email | Mật khẩu | Trang mặc định | Phạm vi chính |
|---|---|---|---|---|
| **`admin`** | `admin@acme.dev` | `Password123!` | `/dashboard` | Toàn quyền + quản lý user + xem **Audit Logs** |
| **`hr`** | `hr@acme.dev` | `Password123!` | `/dashboard` | Phòng ban, duyệt nghỉ phép, tạo & chốt kỳ lương |
| **`finance`** | `finance@acme.dev` | `Password123!` | `/dashboard` | Tài khoản kế toán, duyệt/thanh toán/credit note hóa đơn, bút toán kép |
| **`pm`** | `pm@acme.dev` | `Password123!` | `/dashboard` | Dự án mình quản lý (`PRJ-CORE`, `PRJ-FIN`) & duyệt timesheet dự án |
| **`employee`** | `employee@acme.dev` | `Password123!` | `/my-workspace` | Log timesheet, nghỉ phép, xuất phiếu lương CSV/PDF |

---

## Technical Challenges & Engineering Trade-offs

1. **Tại sao chọn `pg` (raw parameterized SQL) thay vì ORM?**
   - Hệ thống khai thác trực tiếp tính năng PostgreSQL 16: `DEFERRABLE` constraint triggers cân bằng sổ cái kép, SQL views tổng hợp báo cáo, `SELECT ... FOR UPDATE` chống race condition, `SET LOCAL app.current_user_id` cho RLS, và `pg_trgm`/`unaccent` cho tìm kiếm tiếng Việt không dấu.
2. **Duy trì PostgreSQL RLS mà không phụ thuộc Supabase:**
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
| **Projects & Time** | `GET\|POST\|PATCH /api/v1/projects` · `GET\|POST\|PATCH\|DELETE /api/v1/timesheets` · `POST /:id/{submit\|approve\|reject}` | Owner / `pm \| admin` |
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
pnpm --filter frontend test             # 3 unit tests (currency, paginate, CSV)
pnpm --filter backend test              # 21 unit tests (cursor, errors, password, Redis Tier 1–2, Search RLS, Notification, Logout)
pnpm --filter backend test:integration  # 6 integration tests trực tiếp trên PostgreSQL 16 + Redis 7
```

GitHub Actions (`.github/workflows/ci.yml`) tự động dựng `postgres:16-alpine` + `redis:7-alpine`, chạy `node db/migrate.mjs --seed`, `typecheck`, `build` và toàn bộ **41 tests** trên mỗi lần push/PR.
