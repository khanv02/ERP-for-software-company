<div align="center">

<img src="docs/banner.svg" alt="ERP for Software Companies" width="100%" />

# ERP for Software Companies

**ERP nội bộ cho công ty phần mềm — một nguồn dữ liệu duy nhất cho Admin, Nhân sự, Dự án và Tài chính.**

<p>
  <img src="https://img.shields.io/badge/version-0.1.0-blue" alt="Version" />
  <img src="https://img.shields.io/badge/status-MVP-yellow" alt="Status" />
  <img src="https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs" alt="Next.js" />
  <img src="https://img.shields.io/badge/NestJS-12-e0234e?logo=nestjs" alt="NestJS" />
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178c6?logo=typescript" alt="TypeScript" />
  <img src="https://img.shields.io/badge/PostgreSQL-Supabase-3ecf8e?logo=supabase" alt="Supabase" />
</p>

<p>
  <a href="#tính-năng-nổi-bật">Tính năng</a> •
  <a href="#kiến-trúc-hệ-thống">Kiến trúc</a> •
  <a href="#phân-quyền">Phân quyền</a> •
  <a href="#cài-đặt-nhanh">Cài đặt</a> •
  <a href="#cấu-trúc-dự-án">Cấu trúc</a> •
  <a href="#roadmap">Roadmap</a>
</p>

</div>

---

<div align="center">
  <img src="docs/screenshots/dashboard.jpeg" alt="Dashboard" width="100%" />
</div>

## Giới thiệu

Dữ liệu được nhập **một lần** và liên thông xuyên suốt:

**Admin & Master Data → My Workspace / Projects / HR → Payroll Lock & Transactions → Reports & Dashboard**

Thay vì vá nhiều công cụ rời rạc, dự án gộp 4 miền nghiệp vụ vào một **Connected Modular Monolith** trên Supabase PostgreSQL, nơi giờ công, đơn nghỉ phép, bút toán kế toán và báo cáo cùng đọc trên một sổ dữ liệu.

> [!TIP]
> Chưa có Supabase? Chạy `pnpm dev` rồi mở `/dev-mode` để xem toàn bộ UI với dữ liệu mẫu, không cần cấu hình Auth.

## Tính năng nổi bật

- **Bảo mật 3 lớp (defense-in-depth):**
  - Next.js Server Middleware kiểm tra phiên Supabase Auth và đối chiếu `profiles.role` trước khi trả trang.
  - NestJS BFF Guards xác thực Bearer JWT (`JwtAuthGuard`), kiểm tra quyền theo route (`RolesGuard`) và lọc trường nhạy cảm theo vai trò.
  - PostgreSQL RLS + least privilege: toàn bộ 11 bảng bật Row-Level Security, `anon` bị thu hồi quyền trên schema `public`, PM chỉ thấy dự án của mình.
- **Sổ cái kép (double-entry):** trigger `DEFERRABLE` bảo đảm mọi bút toán cân bằng và có tối thiểu 2 dòng; duyệt hóa đơn AR/AP tự sinh bút toán đúng một lần (idempotent).
- **Chốt kỳ lương nguyên tử:** một RPC khóa đồng thời kỳ lương, timesheet và đơn nghỉ phép trong một transaction; bản ghi `locked` bị chặn `UPDATE`/`DELETE` ở cả NestJS lẫn trigger DB.
- **Quy tắc nhân sự thật:** tự tính ngày công Mon–Fri (cho phép `0.5` ngày), trừ phép năm nguyên tử khi duyệt, cộng giờ đã duyệt vào dự án qua view.
- **Tiền tệ & đa ngôn ngữ:** DB chỉ lưu `USD`; frontend đổi hiển thị `USD / VND / EUR` từ tỷ giá realtime (Coinbase, fallback FXRatesAPI, cache 15 phút) và `VI / EN`.
- **Onboarding 2 chế độ:** gửi email mời Supabase, hoặc Admin tạo tài khoản `active` ngay bằng mật khẩu khởi tạo.
- **Tách biệt môi trường:** `/login` cho đăng nhập thật, `/dev-mode` cho UI sandbox (tự `404` ở production), `/health` cho chẩn đoán hệ thống.

## Công nghệ sử dụng

| Thành phần | Công nghệ | Ghi chú |
| :--- | :--- | :--- |
| **Frontend** | Next.js 15 (App Router), React 19, TypeScript | React Query `useInfiniteQuery`, GSAP, CSS Modules |
| **Backend** | NestJS 12, TypeScript | BFF `/api/v1/*`, Zod validation pipe, global exception filter |
| **Database & Auth** | Supabase PostgreSQL | RLS, triggers, views, atomic `SECURITY DEFINER` RPCs |
| **Shared** | `@erp/shared` | Zod schemas + DTO + pure domain rules dùng chung 2 phía |
| **Tooling** | pnpm 10.32.1, Node.js ≥ 20, Docker | Monorepo workspaces, Corepack |

## Kiến trúc hệ thống

```text
Browser / Next.js (:3000)
   │  SSR Middleware RBAC + React Query
   │  Authorization: Bearer <Supabase JWT>
   ▼
NestJS BFF API (:4000 /api/v1/*) ──► Coinbase / FXRatesAPI
   │  JwtAuthGuard + RolesGuard + ZodValidationPipe
   │  User-scoped JWT (RLS) & Service Role (Admin/Atomic RPCs)
   ▼
Supabase Cloud PostgreSQL (11 tables · RLS · Triggers · Views)

Shared Contracts: frontend ──► @erp/shared ◄── backend
```

Frontend không giữ business logic hay secret key. Mọi thao tác nghiệp vụ đi qua Backend API; `SUPABASE_SERVICE_ROLE_KEY` chỉ tồn tại trong `backend/` cho provisioning và RPC nguyên tử.

## Phân quyền

| Vai trò | Trang truy cập | Phạm vi dữ liệu & quyền hạn chính |
|---|---|---|
| **`admin`** | Tất cả 8 màn hình | Quản trị user, vai trò, cấu hình công ty, phòng ban, tài khoản, dự án, nhân sự, tài chính, báo cáo. |
| **`hr`** | `/dashboard`, `/master-data`, `/hr`, `/reports`, `/my-workspace` | Quản lý phòng ban, duyệt/từ chối nghỉ phép, tạo & chốt kỳ lương, xem chi phí phòng ban. |
| **`finance`** | `/dashboard`, `/master-data`, `/transactions`, `/reports`, `/my-workspace` | Hệ thống tài khoản, hóa đơn AR/AP, bút toán kép, báo cáo P&L (không xem lương cá nhân). |
| **`pm`** | `/dashboard`, `/projects`, `/reports`, `/my-workspace` | Tạo/cập nhật dự án của mình, duyệt timesheet thuộc dự án mình quản lý (ẩn lương giờ). |
| **`employee`** | `/my-workspace` | Timesheet và đơn nghỉ phép của chính mình, số dư phép năm, trạng thái chốt kỳ (ẩn ngân sách dự án). |

## API

Tất cả endpoint list dùng keyset cursor pagination `?cursor=<iso_uuid>&limit=<1..100>`, trả về `{ data, meta: { nextCursor, limit } }`. Lỗi trả `{ error: { code, message, details? } }`.

<details>
<summary><b>Xem danh sách endpoint đầy đủ</b></summary>

| Nhóm | Endpoints | Quyền |
|---|---|---|
| **System & FX** | `GET /health` · `GET /api/v1/fx-rates` | Public |
| **Session & Onboarding** | `GET /api/v1/me` · `POST /api/v1/me/activate` | Authenticated |
| **Users** | `GET` · `POST` · `PATCH /api/v1/users/:id` | Read: `admin \| hr \| pm` · Write: `admin` |
| **Company Settings** | `GET` · `PUT /api/v1/company-settings` | Read: All · Write: `admin` |
| **Departments** | `GET` · `POST` · `PATCH /api/v1/departments/:id` | Write: `admin \| hr` |
| **Accounts** | `GET` · `POST` · `PATCH /api/v1/accounts/:id` | Write: `admin \| finance` |
| **Projects** | `GET` · `POST` · `PATCH /api/v1/projects/:id` | Write: `admin \| pm` (theo `pm_id`) |
| **Timesheets** | `GET` · `POST` · `PATCH` · `POST /:id/{submit\|approve\|reject}` | Owner ghi draft · `pm \| admin` duyệt |
| **Leave Requests** | `GET` · `POST` · `PATCH` · `POST /:id/{submit\|approve\|reject}` | Owner ghi draft · `hr \| admin` duyệt |
| **Payroll Periods** | `GET` · `POST` · `POST /:id/lock` | `hr \| admin` |
| **Invoices & Journals** | `GET` · `POST` · `PATCH` · `POST /:id/approve` · `GET/POST /journal-entries` | `finance \| admin` |
| **Dashboard & Reports** | `GET /api/v1/dashboard` · `GET /api/v1/reports?kind=...` | Lọc theo role |

</details>

## Database & Migrations

8 migration tăng dần trong [`supabase/migrations/`](supabase/migrations/). Quy ước: **không sửa file đã apply**, luôn thêm migration mới.

<details>
<summary><b>Xem chi tiết 0001 → 0008</b></summary>

| File | Nội dung chính |
|---|---|
| `0001_core_schema.sql` | 10 bảng lõi, khóa ngoại, check `USD`, index cursor, views báo cáo. |
| `0002_rls_and_lock_triggers.sql` | RLS toàn bộ bảng, trigger bất biến `locked`, kiểm tra bút toán kép, 4 RPC nguyên tử. |
| `0003_immutability_and_project_hours.sql` | Bất biến hóa đơn/bút toán đã duyệt, `rejection_reason`, view `v_project_logged_hours`. |
| `0004_security_hardening.sql` | Thu hồi `EXECUTE` trên `rpc_*`, cố định `search_path` cho trigger. |
| `0005_private_role_helper.sql` | Chuyển `current_user_role()` sang schema `private`. |
| `0006_company_settings.sql` | Bảng singleton `company_settings` + RLS. |
| `0007_security_least_privilege.sql` | Thu hồi quyền `anon`, siết `profiles_select` và `projects_select`. |
| `0008_pm_project_isolation.sql` | PM chỉ đọc dự án có `pm_id = auth.uid()`. |

</details>

## Cài đặt nhanh

### 1. Yêu cầu hệ thống

- **Node.js** `>= 20` (đã test trên `v24`)
- **pnpm** `10.32.1` — bật bằng `corepack enable`
- Một project **Supabase Cloud** đã chạy migration `0001`–`0008` và `seed.sql` (hoặc Docker / Supabase CLI nếu chạy local)

### 2. Khởi chạy cục bộ

```bash
# Clone repository
git clone https://github.com/khanv02/ERP-for-software-company.git
cd ERP-for-software-company

# Cài dependencies
corepack enable
pnpm install

# Cấu hình biến môi trường
cp .env.example .env
```

<details>
<summary><b>Xem danh sách biến môi trường (.env)</b></summary>

| Biến | Mô tả | Ví dụ |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | URL project Supabase | `https://xxx.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Anon key (frontend) | `eyJhbGci...` |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key (**chỉ backend**) | `eyJhbGci...` |
| `NEXT_PUBLIC_API_URL` | Địa chỉ NestJS BFF | `http://localhost:4000` |
| `PORT` | Cổng backend | `4000` |
| `FRONTEND_URL` | URL frontend cho redirect invite | `http://localhost:3000` |
| `RESEND_API_KEY`, `SLACK_WEBHOOK_URL` | Tích hợp tuỳ chọn (chưa dùng ở MVP) | — |

</details>

> **Bảo mật:** chỉ cần một file `.env` ở thư mục gốc. `frontend/next.config.ts` chỉ đọc các biến `NEXT_PUBLIC_*`, nên `SUPABASE_SERVICE_ROLE_KEY` không bao giờ đi vào bundle frontend.

### 3. Tạo tài khoản Admin đầu tiên

```bash
node backend/scripts/seed-admin.mjs admin@company.com MatKhauManh123! "ERP Admin"
```

### 4. Chạy ứng dụng

```bash
pnpm dev          # Frontend (:3000) + Backend (:4000)
pnpm dev:fe       # Chỉ frontend
pnpm dev:be       # Chỉ backend

pnpm typecheck    # TypeScript toàn repo
pnpm build        # Build production cả 3 workspace
```

Unit test theo workspace:

```bash
pnpm --filter @erp/shared test
pnpm --filter backend test
pnpm --filter frontend test
```

Chạy bằng Docker:

```bash
docker compose -f docker/docker-compose.yml up --build
```

## Cấu trúc dự án

```text
erp/
├── backend/
│   ├── scripts/seed-admin.mjs      # CLI tạo Admin đầu tiên (Auth + profiles)
│   ├── src/
│   │   ├── main.ts                 # Bootstrap, /api/v1 prefix, CORS, security headers
│   │   ├── common/                 # Guards, cursor pagination, Supabase client, errors
│   │   └── modules/                # admin, master-data, projects, hr, transactions, reports
│   └── test/                       # Node native unit tests
├── frontend/
│   ├── next.config.ts              # Đọc NEXT_PUBLIC_* từ .env gốc
│   ├── src/
│   │   ├── middleware.ts           # Server-side RBAC, chặn /dev-mode ở production
│   │   ├── app/                    # login, auth/callback, set-password, health, dev-mode, (app)
│   │   ├── components/             # layout (AppShell, Sidebar, Topbar) & ui
│   │   ├── features/               # admin, auth, dashboard, dev, hr, master-data,
│   │   │                           # my-workspace, projects, reports, transactions
│   │   └── lib/                    # api-client, supabase, role-context, erp-store, i18n
│   └── test/
├── shared/
│   ├── src/                        # constants, contracts/*, domain/hr-rules
│   └── test/
├── supabase/
│   ├── migrations/                 # 0001 → 0008
│   ├── seed.sql                    # Dữ liệu mẫu (departments, accounts, payroll_periods)
│   └── config.toml
├── docker/                         # docker-compose.yml & Dockerfiles
├── docs/                           # banner.svg, screenshots/
└── SPEC.md                         # Đặc tả, invariants (§V) & task list (§T)
```

## Đường dẫn Frontend

| Đường dẫn | Mô tả |
|---|---|
| `/login`, `/auth/callback`, `/set-password` | Đăng nhập và kích hoạt tài khoản |
| `/dashboard`, `/admin`, `/master-data`, `/hr` | Ứng dụng chính |
| `/projects`, `/transactions`, `/reports`, `/my-workspace` | Ứng dụng chính |
| `/health` | Chẩn đoán backend, FX rates, cấu hình Supabase (cả production) |
| `/dev-mode` | UI sandbox với dữ liệu mẫu — chỉ chạy khi `pnpm dev`, `404` ở production |

## Roadmap

- [x] Contracts, migrations, RLS và trigger bất biến
- [x] NestJS BFF + 5 vai trò RBAC
- [x] Live API cho 8 màn hình (React Query, cursor pagination)
- [x] Chốt kỳ lương, sổ cái kép, tỷ giá realtime
- [ ] Docker compose + E2E 5 vai trò trên Supabase Cloud
- [ ] CI/CD (GitHub Actions)

## Credit

Giao diện tham khảo từ Figma Community — [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), đã tùy biến cho ERP:

- [Md. Masum Rana](https://www.figma.com/files/team/1601184709555114414/resources/community/@4844378c_c043_4?fuid=1601184707742325082)
- [Haviz Enggar](https://www.figma.com/files/team/1601184709555114414/resources/community/@arshaviz)

## Giấy phép

Mã nguồn nội bộ (`private`), chưa phát hành dưới giấy phép mã nguồn mở.
