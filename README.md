<div align="center">

<img src="docs/banner.svg" alt="ERP for Software Companies" width="100%" />

# ERP for Software Companies

**Enterprise Modular Monolith ERP cho công ty phần mềm — hợp nhất Admin, Nhân sự, Dự án, Kế toán Kép & Kiểm toán trên PostgreSQL 16 + Redis 7.**

<p>
  <img src="https://img.shields.io/badge/version-2.0.0-1d4ed8" alt="Version" />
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
  <a href="#thử-nhanh-với-docker">Chạy nhanh</a> •
  <a href="#tài-khoản-demo-5-vai-trò">Demo 5 Role</a> •
  <a href="#technical-challenges--engineering-trade-offs">Engineering Trade-offs</a> •
  <a href="#api--swagger">API</a>
</p>

</div>

---

<div align="center">
  <img src="docs/screenshots/dashboard.jpeg" alt="Dashboard" width="100%" />
</div>

## Giới thiệu

Dữ liệu được nhập **một lần** và liên thông xuyên suốt qua 1 nguồn sự thật duy nhất (**PostgreSQL 16**):

**Admin & Master Data → My Workspace / Projects / HR → Payroll Lock & Double-Entry Finance → Audit Trail & Reports**

Dự án được xây dựng theo kiến trúc **Connected Modular Monolith** (không phụ thuộc BaaS bên thứ ba), chạy trọn gói bằng một lệnh `docker compose up` với **PostgreSQL 16** (RLS, triggers, views, atomic PL/pgSQL RPCs), **Redis 7** (caching + instant session revocation), **NestJS BFF**, và **Next.js 15 App Router** (Classic Light & Dark Indigo theme + GSAP 60fps animations).

---

## Tính năng nổi bật

- **Bảo mật 3 lớp (Defense-in-Depth) + Self-Hosted Auth:**
  - **HttpOnly Cookie JWT + `scrypt`:** Mật khẩu băm bằng `crypto.scryptSync` + `timingSafeEqual`; JWT lưu trong cookie `HttpOnly; SameSite=Lax` chống XSS token theft.
  - **Thu hồi phiên tức thì bằng Redis:** Khi Admin khóa tài khoản, đổi role hoặc người dùng đổi mật khẩu, Redis đánh dấu `revoked:user:<id>` để vô hiệu hóa JWT cũ ngay lập tức.
  - **PostgreSQL Row-Level Security (RLS) độc lập không cần Supabase:** Backend mở 2 pool riêng biệt — `erp_app` (`NOSUPERUSER NOBYPASSRLS`) đặt `SET LOCAL app.current_user_id` trong mỗi transaction để DB ép phân quyền ở tầng dòng; `erp_admin` chỉ dùng cho auth, audit và atomic RPCs.
  - **Production Hardening:** `helmet`, `@nestjs/throttler` (chống brute-force `/api/v1/auth/login`), và **Swagger OpenAPI** tương tác tại `/api/docs`.
- **Kế toán kép (Double-Entry Accounting) hoàn chỉnh:**
  - Trigger `DEFERRABLE` bảo đảm mọi bút toán luôn cân bằng (`SUM(debit) = SUM(credit)`) và ≥ 2 dòng; cấm sửa loại tài khoản sau khi đã có phát sinh.
  - Vòng đời hóa đơn AR/AP đầy đủ: `draft → submitted → approved` (tự động ghi nhận công nợ AR/AP idempotent) → **`paid`** (`Dr Cash / Cr AR` hoặc `Dr AP / Cr Cash`) hoặc **`reversed`** (sinh **Credit Note** đảo ngược bút toán gốc, không xóa dữ liệu kế toán).
  - **Segregation of Duties:** Chặn tự duyệt hóa đơn, tự duyệt timesheet và tự duyệt đơn nghỉ phép của chính mình.
- **Nhân sự, Timesheet & Chốt kỳ lương nguyên tử:**
  - Tự tính ngày công Mon–Fri (`0.5` ngày cho đơn trong ngày), chặn trùng lịch nghỉ phép, trừ phép năm nguyên tử (`SELECT ... FOR UPDATE`), giới hạn 80h/tuần và chặn log giờ vào dự án đã đóng.
  - **Xóa bản nháp (`DELETE`) & Sửa gửi lại đơn bị từ chối (`rejected → draft/submitted`)** kèm hiển thị rõ lý do từ chối.
  - Chốt kỳ lương (`rpc_lock_payroll_period`) chặn khóa nếu còn đơn `submitted` đang treo, khóa đồng thời kỳ lương + timesheet + nghỉ phép, và trigger DB cấm mọi `UPDATE`/`DELETE` sau khi `locked`.
- **Nhật ký kiểm toán bất biến (`audit_logs`):**
  - Tự động ghi nhận trước/sau (`before_data`, `after_data`) mọi thao tác nhạy cảm; PostgreSQL trigger `trg_audit_logs_immutable` **cấm tuyệt đối `UPDATE`/`DELETE`** kể cả với superuser; xem trực tiếp trong tab **Audit Logs** tại `/admin`.
- **Giao diện Dual-Theme & Animations mượt mà:**
  - Chuyển đổi mượt mà **Classic Light Enterprise ↔ Dark Indigo** trên Topbar (lưu `localStorage`, chống chớp trắng SSR), đa ngôn ngữ **VI / EN**, chuyển đổi tiền tệ hiển thị **USD / VND / EUR** (cache tỷ giá trên Redis), và chuyển động GSAP 60fps tôn trọng `prefers-reduced-motion`.

---

## Công nghệ sử dụng

| Thành phần | Công nghệ | Vai trò trong hệ thống |
| :--- | :--- | :--- |
| **Frontend** | Next.js 15 (App Router), React 19, TypeScript | SSR Middleware RBAC, TanStack React Query (`useInfiniteQuery`), GSAP, Dual-Theme CSS Variables |
| **Backend** | NestJS 12, TypeScript, `pg` (node-postgres) | REST BFF `/api/v1/*`, parameterized SQL, ZodValidationPipe, Helmet, Throttler, Swagger `/api/docs` |
| **Database** | PostgreSQL 16 (Docker) | 13 bảng, 5 SQL views, RLS (`NOBYPASSRLS`), triggers bất biến & cân bằng, 7 atomic PL/pgSQL RPCs |
| **Cache & Security** | Redis 7 (`ioredis`) | Cache-aside (`auth:profile`, `company_settings`, `dashboard`/`reports`, `search`, FX), distributed rate limiting, login lockout, `Idempotency-Key` replay & JWT revocation |
| **Shared** | `@erp/shared` | Single-source Zod schemas + DTOs + pure domain rules dùng chung FE & BE |
| **DevOps & CI** | Docker Compose, GitHub Actions, pnpm 10 | 1-command local stack + CI tự chạy migration, typecheck, build, unit & integration tests |

---

## Kiến trúc hệ thống

```mermaid
flowchart LR
  U["Browser / Next.js 15 (:3000)"] -->|"HttpOnly Cookie (erp_session)"| MW["Next.js Middleware RBAC"]
  MW -->|"GET /api/v1/me"| API["NestJS BFF API (:4000 /api/v1/*)"]
  U -->|"React Query + credentials: include"| API
  API -->|"Helmet · Throttler · JwtAuthGuard · RolesGuard"| SVC["Domain Services + Zod"]
  SVC -->|"FX Cache & Session Revocation"| REDIS[("Redis 7 (:6379)")]
  SVC -->|"erp_app (SET LOCAL app.current_user_id)"| PG[("PostgreSQL 16 (:5432)\nRLS · Triggers · Views · RPCs")]
  SVC -->|"erp_admin (Auth · Audit · Atomic RPCs)"| PG
  API -->|"Spot FX"| FX["Coinbase / FXRatesAPI"]
```

---

## Thử nhanh với Docker

### Cách 1: Chạy Local Dev (PostgreSQL + Redis trong Docker, FE/BE hot-reload)
```bash
# 1. Cài dependencies
pnpm install

# 2. Khởi chạy PostgreSQL 16 + Redis 7 (tự động migrate & seed dữ liệu mẫu)
docker compose -f docker/docker-compose.yml up -d postgres redis

# 3. Chạy Frontend (:3000) và Backend (:4000) song song
pnpm dev
```

### Cách 2: Chạy trọn bộ 4 container bằng 1 lệnh
```bash
docker compose -f docker/docker-compose.yml up --build
```

- **Web App:** `http://localhost:3000/login`
- **Swagger OpenAPI Docs:** `http://localhost:4000/api/docs`
- **Health Check (Postgres + Redis):** `http://localhost:4000/health`
- **Reset dữ liệu mẫu bất cứ lúc nào:** `node db/migrate.mjs --seed`

---

## Tài khoản Demo (5 vai trò)

Tất cả tài khoản mẫu dùng chung mật khẩu **`Password123!`** và có nút **đăng nhập nhanh 1-click** ngay trên trang `/login` (gọi API xác thực thật):

| Vai trò | Email | Mật khẩu | Trang mặc định | Phạm vi chính |
|---|---|---|---|---|
| **`admin`** | `admin@acme.dev` | `Password123!` | `/dashboard` | Toàn quyền + quản lý user + xem **Audit Logs** |
| **`hr`** | `hr@acme.dev` | `Password123!` | `/dashboard` | Phòng ban, duyệt nghỉ phép, tạo & chốt kỳ lương |
| **`finance`** | `finance@acme.dev` | `Password123!` | `/dashboard` | Tài khoản kế toán, duyệt/thanh toán/credit note hóa đơn, bút toán kép |
| **`pm`** | `pm@acme.dev` | `Password123!` | `/dashboard` | Dự án mình quản lý (`PRJ-CORE`, `PRJ-FIN`) & duyệt timesheet dự án |
| **`employee`** | `employee@acme.dev` | `Password123!` | `/my-workspace` | Log timesheet, tạo/xóa nháp, sửa & gửi lại đơn bị từ chối |

---

## Technical Challenges & Engineering Trade-offs

> *Phần này tóm tắt các quyết định kỹ thuật trọng tâm của hệ thống:*

1. **Tại sao chọn `pg` (raw parameterized SQL) thay vì ORM (Prisma/TypeORM)?**
   - Hệ thống tận dụng sâu sức mạnh PostgreSQL: `DEFERRABLE` constraint triggers cân bằng sổ cái kép, SQL views tổng hợp báo cáo, `SELECT ... FOR UPDATE` chống race condition khi duyệt phép/thanh toán, và `SET LOCAL app.current_user_id` cho Row-Level Security. Dùng `pg` giúp kiểm soát chính xác transaction, tránh overhead/N+1 của ORM và 100% chống SQL Injection bằng tham số hóa (`$1, $2`).
2. **Làm sao duy trì PostgreSQL RLS mà không cần Supabase?**
   - Superuser trong PostgreSQL mặc định có `BYPASSRLS`. Hệ thống tạo riêng role `erp_app` (`NOSUPERUSER NOBYPASSRLS`) với quyền tối thiểu (`SELECT` bảng `audit_logs` chỉ cho admin, không cho đụng `public.users` chứa password hash hay `rpc_*`). Mọi truy vấn người dùng chạy trong `withUserTransaction(userId)` gọi `set_config('app.current_user_id', $1, true)` — đảm bảo defense-in-depth kể cả khi tầng service lỡ thiếu `WHERE`.
3. **Microsecond Keyset Cursor Pagination `(created_at, id) < ($1, $2)`:**
   - Thay vì `OFFSET` (chậm $O(N)$ và lặp/sót dòng khi dữ liệu thay đổi), mọi danh sách đều dùng keyset pagination. Đặc biệt, vì JS `Date.toISOString()` cắt mất microsecond của PostgreSQL `timestamptz`, `DatabaseService` cấu hình custom `pg` type parser cho OID `1184` giữ nguyên độ chính xác microsecond (`.US`) để không bao giờ trượt cursor.
4. **Tính bất biến tài chính & Idempotency:**
   - Hóa đơn đã duyệt không bao giờ bị sửa/xóa; thanh toán (`rpc_pay_invoice`) và đảo bút toán (`rpc_reverse_invoice`) dùng `FOR UPDATE` + partial unique index `uq_journal_entries_source` nên bấm gọi lại nhiều lần vẫn idempotent và giữ phương trình kế toán `Assets = Liabilities + Equity + Revenue - Expense` luôn cân bằng tuyệt đối.

---

## API & Swagger

Tất cả endpoint danh sách hỗ trợ cursor pagination `?cursor=<iso_uuid>&limit=<1..100>` và trả envelope chuẩn `{ data, meta?: { nextCursor, limit } }`. Mở **`http://localhost:4000/api/docs`** khi backend đang chạy để xem và test trực tiếp OpenAPI spec.

<details>
<summary><b>Xem danh sách endpoint chính</b></summary>

| Nhóm | Endpoints | Quyền |
|---|---|---|
| **System & Docs** | `GET /health` · `GET /api/docs` · `GET /api/v1/fx-rates` | Public |
| **Search** | `GET /api/v1/search?q=<term>&limit=<n>` (Topbar `Ctrl+K`) + `?q=` trên các endpoint danh sách | Authenticated (RLS) |
| **Auth** | `POST /api/v1/auth/{login\|logout\|change-password}` · `GET /api/v1/me` | Public / Authenticated |
| **Admin & Audit** | `GET\|POST\|PATCH /api/v1/users` · `GET\|PUT /api/v1/company-settings` · `GET /api/v1/audit-logs` | `admin` |
| **Master Data** | `GET\|POST\|PATCH /api/v1/departments` · `GET\|POST\|PATCH /api/v1/accounts` | `admin \| hr \| finance` |
| **Projects & Time** | `GET\|POST\|PATCH /api/v1/projects` · `GET\|POST\|PATCH\|DELETE /api/v1/timesheets` · `POST /:id/{submit\|approve\|reject}` | Owner / `pm \| admin` |
| **HR & Payroll** | `GET\|POST\|PATCH\|DELETE /api/v1/leave-requests` · `POST /:id/{submit\|approve\|reject}` · `GET\|POST /api/v1/payroll-periods` · `POST /:id/lock` | Owner / `hr \| admin` |
| **Finance** | `GET\|POST\|PATCH /api/v1/invoices` · `POST /:id/{approve\|pay\|credit-note}` · `GET\|POST /api/v1/journal-entries` | `finance \| admin` |
| **Reports** | `GET /api/v1/dashboard` · `GET /api/v1/reports?kind=pnl\|project_hours\|department_cost` | `admin \| finance \| hr \| pm` |

</details>

---

## Kiểm thử & CI

```bash
pnpm typecheck                       # Kiểm tra TypeScript strict toàn monorepo
pnpm build                           # Build @erp/shared, backend và frontend
pnpm --filter @erp/shared test       # Unit tests cho Zod schemas & HR rules
pnpm --filter backend test           # Unit tests cho cursor, errors, password
pnpm --filter frontend test          # Unit tests cho CSV, paginate, helpers
pnpm --filter backend test:integration  # Integration tests trực tiếp với PostgreSQL + Redis
```

GitHub Actions (`.github/workflows/ci.yml`) tự động dựng `postgres:16-alpine` + `redis:7-alpine`, chạy migration + seed, `typecheck`, `build` và toàn bộ unit + integration tests trên mỗi commit/PR.

---

## Cấu trúc dự án

```text
erp/
├── .github/workflows/ci.yml  # GitHub Actions CI (Postgres 16 + Redis 7 + tests)
├── db/
│   ├── migrations/           # 0001_schema, 0002_rls_triggers_functions, 0003_audit_payments_and_resubmission, 0004_search_indexes
│   ├── init/00-init-erp.sh   # Auto-init cho Docker PostgreSQL
│   ├── migrate.mjs           # Idempotent migration & seed runner
│   └── seed.sql              # Demo data + 5 role accounts (scrypt hashes)
├── docker/                   # docker-compose.yml (postgres, redis, backend, frontend) + Dockerfiles
├── shared/                   # @erp/shared — Zod contracts, DTOs & pure domain rules
├── backend/                  # NestJS 12 BFF (pg, ioredis, JWT HttpOnly cookie, Helmet, Throttler, Swagger)
└── frontend/                 # Next.js 15 App Router (Classic Light & Dark Indigo themes, GSAP, React Query)
```
