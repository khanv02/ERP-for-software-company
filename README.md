# ERP for Software Companies

Hệ thống **ERP nội bộ cho công ty phần mềm** xây dựng theo kiến trúc **Connected Modular Monolith**, thống nhất **Admin, Master Data, HR, Project Management, Finance & Reports** trên một nguồn dữ liệu duy nhất (**Supabase PostgreSQL**).

Dữ liệu được nhập một lần và liên thông xuyên suốt:
**Admin & Master Data → My Workspace / Projects / HR → Payroll Lock & Transactions → Reports & Dashboard**.

![ERP for Software Companies Banner](docs/banner.svg)

---

## Mục lục

1. [Tính năng chính & Bảo đảm nghiệp vụ](#tính-năng-chính--bảo-đảm-nghiệp-vụ)
2. [Tech Stack & Kiến trúc hệ thống](#tech-stack--kiến-trúc-hệ-thống)
3. [Cấu trúc thư mục](#cấu-trúc-thư-mục)
4. [Phân quyền 5 vai trò (RBAC Matrix)](#phân-quyền-5-vai-trò-rbac-matrix)
5. [Danh sách REST API (`/api/v1/*`)](#danh-sách-rest-api-apiv1)
6. [Cơ sở dữ liệu & Migrations](#cơ-sở-dữ-liệu--migrations)
7. [Cài đặt & Chạy dự án](#cài-đặt--chạy-dự-án)
8. [Các đường dẫn Frontend](#các-đường-dẫn-frontend)
9. [Credit](#credit)

---

## Tính năng chính & Bảo đảm nghiệp vụ

- **Bảo mật 3 lớp (Defense-in-depth):**
  - **Next.js Server Middleware:** Kiểm tra phiên Supabase Auth và đối chiếu `profiles.role` ngay trên server trước khi trả trang; người dùng truy cập route ngoài quyền bị redirect về trang mặc định.
  - **NestJS BFF Guards:** Xác thực Bearer JWT (`JwtAuthGuard`), kiểm tra quyền theo controller/method (`RolesGuard`), và lọc trường dữ liệu nhạy cảm theo vai trò (PM không thấy `hourlyRateUsd` / `annualLeaveBalance`, Employee không thấy `budgetUsd` / `clientName`).
  - **PostgreSQL RLS & Least Privilege:** Toàn bộ 11 bảng bật Row-Level Security (`private.current_user_role()`), thu hồi quyền truy cập schema `public` khỏi `anon`, và cô lập dự án của PM theo `pm_id = auth.uid()`.
- **Hạch toán & Nghiệp vụ chuẩn:**
  - **Sổ cái kép (Double-entry Ledger):** Trigger `DEFERRABLE` ở PostgreSQL bảo đảm mọi bút toán luôn cân bằng `SUM(debit_usd) = SUM(credit_usd)` và tối thiểu 2 dòng. Duyệt hóa đơn AR/AP tự động sinh bút toán và cập nhật số dư tài khoản đúng một lần (idempotent).
  - **Chốt kỳ lương nguyên tử (Payroll Period Lock):** Một RPC duy nhất khóa đồng thời kỳ lương, timesheet (`week_start + 2 ngày` thuộc kỳ) và đơn nghỉ phép (`start_date` thuộc kỳ). Bản ghi ở trạng thái `locked` bị chặn `UPDATE`/`DELETE` ở cả NestJS lẫn trigger DB.
  - **Nghỉ phép & Timesheet:** Tự động tính số ngày công Mon–Fri từ khoảng ngày (cho phép `0.5` ngày nếu cùng 1 ngày làm việc), trừ phép năm nguyên tử khi duyệt, và cộng giờ đã duyệt/khóa vào dự án qua view `v_project_logged_hours`.
- **Tiền tệ & Đa ngôn ngữ:**
  - DB lưu duy nhất **`USD` (`NUMERIC(18, 2)`)**.
  - Frontend hỗ trợ chuyển đổi hiển thị **`USD / VND / EUR`** đồng bộ toàn app từ `GET /api/v1/fx-rates` (lấy tỷ giá realtime từ **Coinbase**, fallback **FXRatesAPI**, cache 15 phút) và đa ngôn ngữ **`VI / EN`**.
- **Onboarding nhân viên 2 chế độ:**
  - Mặc định gửi email mời Supabase (`/auth/callback` → `/set-password` → `POST /api/v1/me/activate` chuyển `invited → active`).
  - Hoặc Admin nhập sẵn mật khẩu khởi tạo (tối thiểu 8 ký tự) tại `/admin` để tạo nhanh tài khoản `active` ngay lập tức.
- **Tách biệt Đăng nhập thật, Dev Mode & Health Check:**
  - `/login` chia cổng theo 5 vai trò, đối chiếu lại `profiles.role` trên server (lệch vai trò tự động đăng xuất và báo lỗi).
  - Dev Mode nằm tách riêng tại `/dev-mode` (chỉ hoạt động khi chạy `pnpm dev`, trả `404` ở bản production).
  - Trang chẩn đoán hệ thống độc lập tại `/health`.

---

## Tech Stack & Kiến trúc hệ thống

- **Monorepo:** Node.js `>=20.0.0`, `pnpm@10.32.1` (workspaces via Corepack)
- **Frontend (`frontend/`):** Next.js `^15.2.0` (App Router), React `^19.0.0`, TypeScript `strict: true`, TanStack React Query (`useInfiniteQuery` cursor pagination), `@supabase/ssr`, GSAP, Lucide Icons, CSS Modules
- **Backend (`backend/`):** NestJS `^12.6.3` (`@nestjs/platform-express`), TypeScript `strict: true`, `tsx`, `@supabase/supabase-js`, Zod validation pipes & global exception filter
- **Shared (`shared/`):** `@erp/shared` — single-source Zod schemas, DTO types, constants (`ROLES`, `ROLE_ROUTES`), và pure domain rules (`hr-rules.ts`)
- **Database & Auth (`supabase/`):** Supabase PostgreSQL + Auth + RLS + Triggers + Atomic `SECURITY DEFINER` RPCs (`0001`–`0008`)
- **Container (`docker/`):** `docker-compose.yml` + `frontend.Dockerfile` + `backend.Dockerfile`

```text
Browser / Next.js (:3000)
   │  SSR Middleware RBAC + React Query
   │  Authorization: Bearer <Supabase JWT>
   ▼
NestJS BFF API (:4000 /api/v1/*) ──► Coinbase / FXRatesAPI (GET /api/v1/fx-rates)
   │  JwtAuthGuard + RolesGuard + ZodValidationPipe
   │  User-scoped JWT (RLS) & Service Role (Admin/Atomic RPCs)
   ▼
Supabase Cloud PostgreSQL (11 tables · RLS · Triggers · Views)

Shared Contracts: frontend ──► @erp/shared ◄── backend
```

---

## Cấu trúc thư mục

```text
erp/
├── backend/
│   ├── scripts/
│   │   └── seed-admin.mjs          # CLI tạo tài khoản Admin đầu tiên (Auth + profiles)
│   ├── src/
│   │   ├── main.ts                 # Bootstrap NestJS, /api/v1 prefix, CORS, Security Headers
│   │   ├── app.module.ts           # Root module + global JwtAuthGuard, RolesGuard, Filter
│   │   ├── health.controller.ts    # Public GET / và GET /health
│   │   ├── fx.controller.ts        # Public GET /api/v1/fx-rates (cache 15 phút)
│   │   ├── common/                 # Guards, decorators, cursor pagination, Supabase client
│   │   └── modules/                # admin/, master-data/, projects/, hr/, transactions/, reports/
│   └── test/                       # Node native unit tests
├── frontend/
│   ├── next.config.ts              # Đọc NEXT_PUBLIC_* từ .env gốc, Security Headers
│   ├── src/
│   │   ├── middleware.ts           # Server-side RBAC, chặn /dev-mode ở production
│   │   ├── app/                    # login/, auth/callback/, set-password/, health/, dev-mode/, (app)/*
│   │   ├── components/             # layout/ (AppShell, Sidebar, Topbar, SyncErrorBanner) & ui/
│   │   ├── features/               # admin/, auth/, dashboard/, dev/, hr/, master-data/, my-workspace/, projects/, reports/, transactions/
│   │   └── lib/                    # api-client, supabase, role-context, erp-store, currency-context, company-settings, i18n
│   └── test/                       # Utility unit tests (currency, paginate, csv)
├── shared/
│   ├── src/                        # constants.ts, contracts/*, domain/hr-rules.ts
│   └── test/                       # Contract & business rule unit tests
├── supabase/
│   ├── migrations/                 # 0001 → 0008 SQL migrations
│   ├── seed.sql                    # Dữ liệu mẫu khởi đầu (departments, accounts, payroll_periods)
│   └── config.toml                 # Cấu hình Supabase
├── docker/                         # docker-compose.yml & Dockerfiles
├── docs/                           # Thiết kế tham chiếu & dashboard.jpeg
├── .env.example                    # Mẫu biến môi trường ở thư mục gốc
└── SPEC.md                         # Đặc tả kỹ thuật, invariants (§V) & danh sách task (§T)
```

---

## Phân quyền 5 vai trò (RBAC Matrix)

| Vai trò | Trang truy cập | Phạm vi dữ liệu & Quyền hạn chính |
|---|---|---|
| **`admin`** | Tất cả 8 màn hình | Quản trị user, vai trò, cấu hình công ty (`company_settings`), phòng ban, tài khoản, dự án, nhân sự, tài chính, báo cáo. |
| **`hr`** | `/dashboard`, `/master-data`, `/hr`, `/reports`, `/my-workspace` | Đọc/tạo phòng ban, duyệt/từ chối đơn nghỉ phép, tạo & chốt kỳ lương, xem chi phí phòng ban & giờ dự án. |
| **`finance`** | `/dashboard`, `/master-data`, `/transactions`, `/reports`, `/my-workspace` | Quản lý hệ thống tài khoản, tạo/duyệt hóa đơn AR/AP, ghi bút toán kép, xem báo cáo P&L và chi phí phòng ban (không xem bảng lương cá nhân). |
| **`pm`** | `/dashboard`, `/projects`, `/reports`, `/my-workspace` | Tạo/cập nhật **dự án của mình (`pm_id = auth.uid()`)**, duyệt/từ chối timesheet thuộc dự án mình quản lý (chỉ xem danh bạ tên/email nhân viên, ẩn lương giờ). |
| **`employee`** | `/my-workspace` | Tạo & gửi timesheet, đơn nghỉ phép của chính mình; xem số dư phép năm và trạng thái chốt kỳ (chỉ xem mã/tên dự án, ẩn ngân sách hợp đồng). |

---

## Danh sách REST API (`/api/v1/*`)

Tất cả endpoint list đều hỗ trợ keyset cursor pagination `?cursor=<iso_uuid>&limit=<1..100>` trả về `{ data, meta: { nextCursor, limit } }`.

| Resource / Nhóm | Endpoints | Quyền |
|---|---|---|
| **System & FX** | `GET /health` · `GET /api/v1/fx-rates` | Public |
| **Session & Onboarding** | `GET /api/v1/me` · `POST /api/v1/me/activate` | Authenticated |
| **Users** | `GET /api/v1/users` · `POST /api/v1/users` · `PATCH /api/v1/users/:id` | Read: `admin \| hr \| pm` *(PM ẩn lương)* · Write: `admin` |
| **Company Settings** | `GET /api/v1/company-settings` · `PUT /api/v1/company-settings` | Read: All · Put: `admin` |
| **Departments & Accounts** | `GET\|POST /api/v1/departments` · `PATCH /api/v1/departments/:id`<br>`GET\|POST /api/v1/accounts` · `PATCH /api/v1/accounts/:id` | Departments write: `admin \| hr`<br>Accounts write: `admin \| finance` |
| **Projects** | `GET\|POST /api/v1/projects` · `PATCH /api/v1/projects/:id` | Write: `admin \| pm` *(PM theo `pm_id`)* · Read: All *(Employee ẩn budget)* |
| **Timesheets** | `GET\|POST /api/v1/timesheets` · `PATCH /api/v1/timesheets/:id`<br>`POST /api/v1/timesheets/:id/{submit\|approve\|reject}` | Draft/Submit: Owner<br>Approve/Reject: Assigned `pm \| admin` |
| **Leave Requests** | `GET\|POST /api/v1/leave-requests` · `PATCH /api/v1/leave-requests/:id`<br>`POST /api/v1/leave-requests/:id/{submit\|approve\|reject}` | Draft/Submit: Owner<br>Approve/Reject: `hr \| admin` |
| **Payroll Periods** | `GET\|POST /api/v1/payroll-periods` · `POST /api/v1/payroll-periods/:id/lock` | Read: All · Create/Lock: `hr \| admin` |
| **Invoices & Journals** | `GET\|POST /api/v1/invoices` · `PATCH /api/v1/invoices/:id` · `POST /api/v1/invoices/:id/approve`<br>`GET\|POST /api/v1/journal-entries` | `finance \| admin` |
| **Dashboard & Reports** | `GET /api/v1/dashboard` · `GET /api/v1/reports?kind=...` | `admin \| finance \| hr \| pm` *(lọc theo role)* |

---

## Cơ sở dữ liệu & Migrations

Thư mục [supabase/migrations/](supabase/migrations/) gồm 8 migration tăng dần (không chỉnh sửa migration đã apply):

| File | Nội dung chính |
|---|---|
| `0001_core_schema.sql` | Tạo 10 bảng lõi, khóa ngoại, kiểm tra `USD`, chỉ mục `(created_at DESC, id DESC)`, và views (`v_reports_pnl`, `v_reports_department_cost`, `v_dashboard_summary`). |
| `0002_rls_and_lock_triggers.sql` | Bật RLS, trigger chống sửa/xóa bản ghi `locked`, kiểm tra bút toán kép `DEFERRABLE`, và 4 RPC nguyên tử (`rpc_lock_payroll_period`, `rpc_approve_leave_request`, `rpc_approve_invoice`, `rpc_create_journal_entry`). |
| `0003_immutability_and_project_hours.sql` | Bất biến hóa đơn đã duyệt & bút toán đã `posted`, bổ sung cột `rejection_reason`, và view `v_project_logged_hours`. |
| `0004_security_hardening.sql` | Thu hồi quyền `EXECUTE` trên `rpc_*` khỏi `anon`/`authenticated`; cố định `search_path = public` cho các trigger function. |
| `0005_private_role_helper.sql` | Di chuyển `current_user_role()` sang schema `private` để làm sạch Supabase Security Advisor. |
| `0006_company_settings.sql` | Bảng singleton `company_settings` và chính sách RLS. |
| `0007_security_least_privilege.sql` | Thu hồi toàn bộ quyền `anon` trên schema `public`; giới hạn RLS `profiles_select` (`admin \| hr \| owner`) và `projects_select`. |
| `0008_pm_project_isolation.sql` | Cô lập `projects_select` cho `pm` chỉ xem các dự án có `pm_id = auth.uid()`. |

---

## Cài đặt & Chạy dự án

### 1. Yêu cầu môi trường
- **Node.js** `>= 20.0.0` (đã test trên `v24.13.0`)
- **pnpm** `10.32.1` (bật sẵn qua `corepack enable`)
- Một project **Supabase Cloud** (đã chạy các migration `0001`–`0008` và `seed.sql`), hoặc Docker / Supabase CLI nếu muốn chạy local.

### 2. Cấu hình biến môi trường (`.env`)
Copy `.env.example` thành `.env` tại thư mục gốc (`erp/.env`) và điền đủ khóa Supabase của bạn:

```bash
cp .env.example .env
```

> **Lưu ý bảo mật:** Bạn chỉ cần duy nhất 1 file `.env` ở gốc. `backend/` đọc file này lúc khởi động, còn `frontend/next.config.ts` chỉ trích xuất các biến bắt đầu bằng `NEXT_PUBLIC_*` — `SUPABASE_SERVICE_ROLE_KEY` không bao giờ đi vào frontend.

### 3. Cài dependencies & Tạo tài khoản Admin đầu tiên

```bash
corepack enable
pnpm install

# Tạo user Admin đầu tiên trên Supabase Auth + public.profiles
node backend/scripts/seed-admin.mjs admin@company.com MatKhauManh123! "ERP Admin"
```

### 4. Chạy ứng dụng & Kiểm tra

```bash
pnpm dev            # Chạy song song Frontend (:3000) và Backend (:4000)
pnpm dev:fe         # Chỉ chạy Frontend (:3000)
pnpm dev:be         # Chỉ chạy Backend (:4000)

pnpm typecheck      # Kiểm tra TypeScript toàn repo (shared, backend, frontend)
pnpm build          # Build production cả 3 workspace
```

Chạy unit test theo từng workspace:

```bash
pnpm --filter @erp/shared test
pnpm --filter backend test
pnpm --filter frontend test
```

Chạy bằng Docker Compose:

```bash
docker compose -f docker/docker-compose.yml up --build
```

---

## Các đường dẫn Frontend

- **Live Mode (`http://localhost:3000`):**
  - Xác thực & kích hoạt: `/login`, `/auth/callback`, `/set-password`
  - Ứng dụng chính: `/dashboard`, `/admin`, `/master-data`, `/hr`, `/projects`, `/transactions`, `/reports`, `/my-workspace`
- **Chẩn đoán độc lập (hoạt động ở cả production & dev):**
  - `/health` — Kiểm tra sống kết nối `NestJS /health`, `/api/v1/fx-rates`, và cấu hình Supabase host
- **Dev Sandbox (chỉ bật khi chạy `pnpm dev`, trả `404` ở bản production):**
  - `/dev-mode` — Chọn nhanh 1 trong 5 vai trò giả lập trên bộ nhớ để thử nghiệm UI tách biệt hoàn toàn khỏi Live Auth

---

## Credit

Giao diện tham khảo từ Figma Community — [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), đã tùy biến cho ERP:

- [Md. Masum Rana](https://www.figma.com/files/team/1601184709555114414/resources/community/@4844378c_c043_4?fuid=1601184707742325082)
- [Haviz Enggar](https://www.figma.com/files/team/1601184709555114414/resources/community/@arshaviz)
