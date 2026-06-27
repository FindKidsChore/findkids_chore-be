# BỐI CẢNH (CONTEXT): DATABASE SCHEMA

## 1. Mô tả Module

Cấu trúc Cơ sở Dữ liệu chính (PostgreSQL) sử dụng Prisma ORM cho ứng dụng FindKids Chore. Schema này chịu trách nhiệm lưu trữ thông tin về Gia đình, Người dùng (Phụ huynh & Trẻ em), và Các công việc nhà (Chores).

## 2. Luồng Dữ liệu (Data Flow)

- Cơ sở dữ liệu: PostgreSQL (Khai báo trong `.env` biến `DATABASE_URL`).
- Toàn bộ các truy vấn từ `nestjs-core` sẽ thông qua Prisma Client đã được sinh ra tại `node_modules/@prisma/client`.

## 3. Những lưu ý kỹ thuật (Gotchas / Security)

- **Single Table Inheritance:** Bảng `User` dùng chung cho cả Phụ Huynh và Trẻ Em (được phân biệt bằng cột `role`: `PARENT` hoặc `CHILD`).
- **Đăng nhập của Trẻ Em:** Cột `password` là TÙY CHỌN (`String?`). Trẻ em không cần tài khoản riêng, chỉ cần dùng `joinCode` của bảng `Family` để đăng nhập.
- **Tối ưu hóa Truy vấn (Performance):** Đã đánh `@@index` cho `familyId`, `assigneeId`, và `status` để tăng tốc độ lấy danh sách Việc nhà và Xếp hạng.
- **Giao dịch (Transactions):** BẤT CỨ KHI NÀO cộng hoặc trừ `stars` (Điểm sao) của Trẻ em, AI phải BẮT BUỘC sử dụng `$transaction` của Prisma để tránh lỗi đồng thời (Race condition).

## 4. Tình trạng (TODOs)

- Mới chỉ có Cấu trúc Bảng. Chưa có dữ liệu hạt giống (Seed Data).
- Cần viết `AuthModule` và `AuthController` để cung cấp API đăng nhập dựa trên `joinCode` và `password`.
