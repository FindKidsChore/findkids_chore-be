# 00. HƯỚNG DẪN CÀI ĐẶT MÔI TRƯỜNG LOCAL (LOCAL SETUP GUIDE)

Tài liệu này là bước ĐẦU TIÊN mà mọi lập trình viên mới (Newcomers) phải thực hiện khi tham gia dự án FINDKIDS CHORE. Đảm bảo bạn làm theo đúng thứ tự để không gặp lỗi môi trường.

## 1. Yêu cầu hệ thống (Prerequisites)

- **Node.js**: v20.x trở lên (Khuyến nghị dùng `nvm` để quản lý).
- **Yarn** hoặc **pnpm**: Dự án sử dụng Turborepo nên cài đặt `pnpm` là tốt nhất (`npm install -g pnpm`).
- **Python**: v3.10+ (dành cho module AI).
- **Docker & Docker Compose**: BẮT BUỘC phải cài đặt (Docker Desktop trên Windows/Mac) để chạy các Database ảo.

## 2. Khởi tạo Cơ sở hạ tầng (Database & Redis)

Chúng ta không cài đặt trực tiếp Postgres hay Redis lên máy tính để tránh rác máy. Sử dụng Docker:

```bash
# Đứng ở thư mục gốc của dự án (FINDKIDS_CHORE-BE)
docker-compose up -d
```

Lệnh này sẽ tải và chạy ngầm (detached mode) các container sau:

- **PostgreSQL** (Port: 5432)
- **MongoDB** (Port: 27017)
- **Redis** (Port: 6379)

## 3. Cài đặt thư viện (Dependencies)

```bash
# Tải toàn bộ node_modules cho cả monorepo
pnpm install
```

## 4. Cấu hình biến môi trường (.env)

Dự án có sẵn file `.env.example` ở các thư mục app. Bạn cần copy ra file `.env` thật:

```bash
# Ở root hoặc trong apps/nestjs-core
cp .env.example .env
```

_(Lưu ý: Mật khẩu Database trong `.env` phải khớp với cấu hình trong `docker-compose.yml`)_.

## 5. Áp dụng Database Schema (Prisma)

Với cơ sở dữ liệu đã có lịch sử migration của dự án, chạy từ thư mục gốc để kiểm tra và áp dụng migration còn thiếu rồi sinh Prisma Client.

```bash
npx prisma migrate status --schema apps/nestjs-core/prisma/schema.prisma
npx prisma migrate deploy --schema apps/nestjs-core/prisma/schema.prisma
npx prisma generate --schema apps/nestjs-core/prisma/schema.prisma
```

Thống kê từng bé cần migration `20261203190000_archive_overdue_chore_occurrences` để cài trigger lưu các lượt quá hạn. Giao nhiệm vụ nhiều bé cần `20261204100000_add_chore_assignment_batch` để lưu khóa chống giao trùng. `db push` chỉ đồng bộ cấu trúc Prisma và sẽ bỏ qua SQL tạo trigger trong migration.

## 6. Khởi động Ứng dụng

Sử dụng Turborepo để chạy song song (Paralell) tất cả các dịch vụ (API, Worker, v.v.):

```bash
# Ở thư mục gốc (root)
pnpm run dev
```

Kiểm tra:

- NestJS API sẽ chạy ở: `http://localhost:3000` (Truy cập `http://localhost:3000/api/docs` để xem Swagger).
- NestJS Worker sẽ tự động kết nối với Redis ở background.

Nếu tất cả báo xanh (Green Logs), **CHÚC MỪNG BẠN!** Môi trường của bạn đã sẵn sàng để code. Hãy chuyển sang đọc bài [01-TONG_QUAN_DU_AN.md](./01-TONG_QUAN_DU_AN.md).
