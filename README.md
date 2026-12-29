<div align="center">

<img src="docs/banner.svg" alt="ERP for Software Companies" width="100%" />

# ERP for Software Companies

**Hệ thống ERP tự vận hành (Self-Hosted) cho công ty phần mềm — gom Quản trị, Nhân sự, Dự án, Kế toán kép và Báo cáo về một nguồn dữ liệu duy nhất.**

<p>
  <img src="https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs" alt="Next.js" />
  <img src="https://img.shields.io/badge/NestJS-12-e0234e?logo=nestjs" alt="NestJS" />
  <img src="https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript" alt="TypeScript" />
  <img src="https://img.shields.io/badge/PostgreSQL-16-4169e1?logo=postgresql&logoColor=white" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/Redis-7-dc382d?logo=redis&logoColor=white" alt="Redis" />
  <img src="https://img.shields.io/badge/Docker-Compose-2496ed?logo=docker&logoColor=white" alt="Docker" />
</p>

</div>

---

## Tổng quan

Dự án được xây dựng theo kiến trúc **Modular Monolith** không phụ thuộc dịch vụ BaaS ngoài:

- **Một nguồn dữ liệu duy nhất:** PostgreSQL 16 bảo vệ bằng **Row-Level Security (RLS)**, triggers bất biến cho dữ liệu đã khóa sổ và sổ kế toán kép tự cân bằng.
- **Nhanh & an toàn:** Redis 7 xử lý cache-aside, rate limiting, thu hồi JWT tức thì, khóa đăng nhập sai nhiều lần và `Idempotency-Key` cho giao dịch tài chính (tự chuyển về PostgreSQL nếu Redis tắt).
- **Trải nghiệm gọn nhẹ:** Song ngữ **VI / EN**, giao diện **Sáng / Tối**, tìm kiếm toàn cục `Ctrl+K`, hỗ trợ xuất CSV / In PDF.

---

## Chạy nhanh

### Cách 1: Chạy Local Dev (hot-reload)
```bash
pnpm install
docker compose -f docker/docker-compose.yml up -d postgres redis
pnpm dev
```

### Cách 2: Chạy trọn bộ bằng Docker
```bash
docker compose -f docker/docker-compose.yml up --build
```

- **Ứng dụng Web:** `http://localhost:3000/login`
- **Tài liệu API (Swagger):** `http://localhost:4000/api/docs`
- **Kiểm tra trạng thái:** `http://localhost:4000/health`

> Cấu hình biến môi trường xem trong [`.env.example`](.env.example).

---

## 5 vai trò & Tài khoản Demo

Trang `/login` có sẵn nút đăng nhập nhanh 1-click (**Live Demo** qua API thật hoặc **Dev Mode** offline khi chạy local). Mật khẩu chung: **`Password123!`**.

| Vai trò | Email | Phạm vi chính |
| :--- | :--- | :--- |
| **Admin** | `admin@acme.dev` | Toàn quyền, quản lý người dùng, cấu hình, phân quyền & Audit Logs |
| **HR** | `hr@acme.dev` | Nhân sự, duyệt nghỉ phép, hiệu suất đội ngũ & chốt kỳ lương |
| **Finance** | `finance@acme.dev` | Sổ kế toán kép, hóa đơn AR/AP, thanh toán, Credit Note & báo cáo tài chính |
| **PM** | `pm@acme.dev` | Dự án phụ trách, Kanban công việc, ngân sách giờ & duyệt timesheet |
| **Employee** | `employee@acme.dev` | Công việc cá nhân, chấm công, nghỉ phép, lịch công ty, phiếu lương & hồ sơ |

---

## Cấu trúc dự án

| Thư mục | Vai trò |
| :--- | :--- |
| `frontend/` | Ứng dụng Next.js 15 (App Router, SSR RBAC, React Query, UI theo từng phân hệ) |
| `backend/` | NestJS 12 REST API (`/api/v1/*`, xác thực JWT HttpOnly, phân quyền & Swagger) |
| `shared/` | Gói `@erp/shared` — Zod schemas, kiểu dữ liệu và luật nghiệp vụ dùng chung FE & BE |
| `db/` | Migrations SQL (schema, RLS, triggers, RPCs, search index) và dữ liệu mẫu (`seed.sql`) |
| `docker/` | Dockerfile và `docker-compose.yml` khởi chạy toàn hệ thống |

---

## Lệnh thường dùng

```bash
pnpm dev                # Chạy đồng thời Frontend (:3000) và Backend (:4000)
pnpm typecheck          # Kiểm tra TypeScript toàn monorepo
pnpm build              # Build toàn bộ packages
node db/migrate.mjs     # Chạy migration mới (thêm --seed để nạp lại dữ liệu mẫu)
pnpm -r test            # Chạy unit tests các workspace
```

## Tài liệu liên quan

- [`SPEC.md`](SPEC.md) — Đặc tả kiến trúc, bất biến hệ thống và danh sách API
- [`AGENTS.md`](AGENTS.md) — Quy ước code và luồng làm việc trong repo
- [`docs/diagrams/`](docs/diagrams/) — Sơ đồ kiến trúc, cơ sở dữ liệu và quy trình nghiệp vụ
