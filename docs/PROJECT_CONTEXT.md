# BỐI CẢNH DỰ ÁN (PROJECT CONTEXT) - CẬP NHẬT HIỆN TẠI

_Tài liệu này tổng hợp lại toàn bộ những công việc đã được cấu hình và thiết lập để giữ ngữ cảnh (context) rõ ràng cho các giai đoạn phát triển tiếp theo._

---

## 1. Kiến trúc Hệ thống (Architecture)

Dự án áp dụng mô hình **Modular Monolith kết hợp Microservices** để tách biệt Backend Node.js và AI Python, được đặt chung trong một Monorepo quản lý bởi **Turborepo**.

- **App 1: `nestjs-core` (Node.js/TypeScript)**
  - Đóng vai trò là API Gateway và xử lý các Business Logic chính (Auth, Chore, Reward, Community, Analytics).
  - Sử dụng **Prisma ORM** tương tác với **PostgreSQL** (Core Data).
  - Kết nối **Redis** + **BullMQ** để xử lý hàng đợi (Background Jobs).
- **App 2: `fastapi-ai` (Python 3.10)**
  - Đóng vai trò là AI Service độc lập xử lý nhận diện hình ảnh chấm điểm tự động.
  - Tương tác với **MongoDB** (lưu trữ Metadata ảnh và phân tích AI tạm thời).
  - Giao tiếp với `nestjs-core` qua gRPC hoặc REST nội bộ.

---

## 2. Những thiết lập DevOps & Môi trường đã hoàn thành

### 2.1. Quản trị Monorepo (Turborepo) - Cấu hình đa ngôn ngữ

Để Turborepo (vốn là công cụ của thế giới JavaScript) có thể chạy đồng thời cả Node.js và Python cùng lúc, chúng ta đã thiết lập một luồng "cầu nối" (bridge) đặc biệt:

1. **Tạo `package.json` ảo cho Python**: Đã bổ sung một file `package.json` bên trong thư mục `apps/fastapi-ai` đóng vai trò như một Proxy.
2. **Khai báo lệnh Script bọc ngoài**: Trong `package.json` ảo đó, định nghĩa lệnh `"dev": ".\\venv\\Scripts\\uvicorn main:app --reload --port 8000"`.
3. **Cấu hình `turbo.json`**: Cấu hình `"persistent": true` và `"cache": false` cho script `"dev"` để báo cho Turborepo biết đây là các Server chạy liên tục, không được Cache.
4. Nhờ cơ chế trên, khi gõ lệnh `npx turbo run dev` ở thư mục gốc, Turbo sẽ tự động quét toàn bộ thư mục `apps/`, tìm thấy chữ `"dev"` trong cả `nestjs-core` lẫn `fastapi-ai` và **khởi động cả 2 service cùng một lúc** một cách song song.
5. Cấu hình UI cho Terminal (`npx turbo run dev --ui=tui`) giúp hiển thị log 2 service tách biệt và gọn gàng.

### 2.2. Xóa bỏ PM2 ở môi trường Local

- Ban đầu đã cài đặt PM2, nhưng sau đó loại bỏ (`ecosystem.config.js`) vì PM2 gây xung đột với đường dẫn ảo của Monorepo trên Windows và làm mất khả năng HMR (Hot-Reload) cực nhanh của Turborepo.
- Chốt lại: **Chỉ dùng Turborepo cho Local Dev**.

### 2.3. Tối ưu hóa Docker Production

- **`nestjs-core`**:
  - Đã tích hợp `pm2` vào Stage cuối cùng của Dockerfile (`pm2-runtime`).
  - Giúp NestJS tự động giám sát và Auto-Restart tiến trình ngay bên trong Container khi lên Production.
- **`fastapi-ai`**:
  - Đã cài đặt thêm `gunicorn` vào `requirements.txt`.
  - Thay thế lệnh chạy mặc định trong Docker bằng lệnh khởi tạo Gunicorn kèm theo `4 Uvicorn Workers`.
  - Loại bỏ hoàn toàn sự phụ thuộc vào các công cụ của Node.js bên trong môi trường Python, đảm bảo Container tinh gọn và tối đa hóa hiệu suất CPU bằng GIL (Global Interpreter Lock).

---

## 3. Hệ thống Tài liệu (Documentation)

Toàn bộ tài liệu quy hoạch kiến trúc (Planning) đã được soạn thảo đầy đủ tại thư mục `docs/`:

- **`docs/onboarding/`**: Hướng dẫn cho Developer mới (Kiến trúc, Cách chạy, Luồng nghiệp vụ, Turborepo).
- **`docs/plans/`**: Chia thành 10 Module chi tiết từ `01` đến `10` chứa API Contract, JSON Schema và thiết kế Database (Postgres & MongoDB).
- **`docs/code-flows/`**: Chứa các luồng nghiệp vụ chi tiết (ví dụ: `UC_EmailAuth-flow.md`).
- **`docs/diagrams/`**: Chứa sơ đồ thiết kế chi tiết (ví dụ: `UC_EmailAuth` activity, sequence, class diagrams).

---

## 4. Trạng thái Hiện tại (Current State)

- Hệ thống đã có thể khởi chạy hoàn hảo bằng lệnh: `npx turbo run dev`
- Cả hai service (`nestjs-core` và `fastapi-ai`) đang giao tiếp trơn tru trên môi trường dev.
- **Tiến độ code**: Đã Xong phần Setup. **Chưa viết Business Logic Code.**

## 5. Bước tiếp theo (Next Steps)

Cần bắt tay vào code các Logic nghiệp vụ theo thứ tự ưu tiên:

1. Setup Cấu trúc Boilerplate cho `nestjs-core` (Prisma module, Middleware, JWT Strategy).
2. Code Module xác thực (Auth - Đăng ký/Đăng nhập, sinh Code Mời).
3. Thiết lập kết nối gRPC/REST từ NestJS sang FastAPI.
