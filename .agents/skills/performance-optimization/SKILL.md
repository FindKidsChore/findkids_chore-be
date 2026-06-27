---
name: performance-optimization
description: Hướng dẫn tối ưu hóa hiệu năng hệ thống Backend (NestJS, PostgreSQL, Redis, MongoDB).
---

# Tối ưu hóa Hiệu năng (Performance Optimization)

## 1. Cơ Sở Dữ Liệu PostgreSQL (Prisma)

- Chỉ query những cột thực sự cần thiết bằng `select`. Không query toàn bộ bảng nếu không dùng đến.
- Khi cộng/trừ Điểm sao (Stars) hoặc Tiền, **bắt buộc dùng Prisma Transactions** để đảm bảo tính ACID và tránh Race Conditions.
- Tạo Index (`@@index`) cho các trường thường xuyên dùng trong mệnh đề `WHERE` (ví dụ: `familyId`, `userId`).

## 2. Cơ Sở Dữ Liệu MongoDB (Mongoose)

- Dữ liệu chat và feed Locket rất lớn. Bắt buộc tạo Index cho `createdAt` để sort nhanh.
- Tránh việc lưu mảng con (embedded arrays) quá lớn (ví dụ: không nhét 1 triệu comment vào trong mảng của 1 document bài viết). Thay vào đó, tạo bảng `Comments` riêng và ref tới ID bài viết.

## 3. Caching bằng Redis

- Tận dụng `Redis` để lưu (Cache) session đăng nhập của người dùng.
- Cache lại các bảng xếp hạng (Leaderboards) hoặc thống kê tuần, không tính toán lại liên tục bằng DB mỗi khi người dùng tải lại trang.

## 4. Tác vụ Ngầm (BullMQ)

- Bất kỳ API nào xử lý quá 500ms (Gửi Email OTP, Push Notification lên điện thoại, Gửi ảnh qua FastAPI) đều **phải đưa vào BullMQ**.
- API trả về 202 Accepted ngay lập tức, và worker chạy ẩn dưới nền (Background jobs) thông qua Redis.
