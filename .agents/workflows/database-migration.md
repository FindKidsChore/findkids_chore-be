# WORKFLOW: QUY TRÌNH CẬP NHẬT DATABASE (DATABASE MIGRATION)

Khi có yêu cầu thêm tính năng mới làm thay đổi cấu trúc dữ liệu (Ví dụ: Thêm cột `is_premium` vào bảng Users), bắt buộc phải tuân thủ nghiêm ngặt 3 bước sau:

## Bước 1: Cập nhật Tài liệu Kiến trúc

- Mở file `docs/DATABASE_SCHEMA.md`.
- Ghi chú cột mới/bảng mới vào Sơ đồ ERD và phần Đặc tả (Table Definitions). Việc này giúp mọi lập trình viên đều nắm được thông tin.

## Bước 2: Cập nhật gói TypeScript (Shared Types)

- Mở file `packages/ts-types/database.types.ts`.
- Cập nhật Interface tương ứng (VD: Thêm `is_premium?: boolean;` vào `interface User`).
- Chạy lệnh build cho package này để Web và Mobile cập nhật Types mới.

## Bước 3: Tạo file Migration (Prisma ORM)

- Mở file `schema.prisma` trong thư mục Backend, tiến hành cập nhật bảng dữ liệu.
- Chạy lệnh `npx prisma migrate dev --name <tên-thay-đổi>`.
- **Quan trọng:** NestJS Backend sẽ đảm nhiệm việc cấu hình logic Bảo mật (Guards). Front-end chỉ cần update lại Types thông qua việc build gói `packages/ts-types`.
