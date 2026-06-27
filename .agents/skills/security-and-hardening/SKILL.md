---
name: security-and-hardening
description: Hướng dẫn bảo mật Backend (NestJS). Áp dụng khi viết Auth, Socket.io và cấp quyền.
---

# Bảo mật và Làm cứng Hệ thống (Security & Hardening)

## 1. Xác thực (Authentication)

- Sử dụng **JWT (JSON Web Token)** để bảo vệ mọi API REST.
- Đừng bao giờ lưu Mật khẩu thô vào Database. Bắt buộc dùng `bcrypt` với độ lợi (salt rounds) ít nhất là 10.
- Bắt buộc kiểm tra quyền (Authorization): Trẻ em không được phép gọi API của Phụ huynh (như duyệt việc nhà, mua vật phẩm).

## 2. Bảo mật Realtime (Socket.io)

- Khi Client kết nối vào WebSocket, phải chứng thực Token ở bước Handshake. Nếu Token sai, ngắt kết nối lập tức.
- Các kênh (Rooms) chat gia đình phải được phân tách. Người ngoài không được phép `join` vào Room gia đình khác.

## 3. Ngăn chặn Spam và Tấn công (Rate Limiting)

- API Đăng nhập, Quên mật khẩu, Gửi OTP: Bắt buộc gắn **Rate Limit** cực gắt (VD: 3 lần/phút) để chống Brute-force.
- File tải lên (Upload ảnh Việc nhà): Phải giới hạn kích thước (VD: max 5MB) và chỉ chấp nhận định dạng hình ảnh (jpg, png, webp) để tránh shell upload.

## 4. Dữ liệu Nhạy cảm

- Tuyệt đối không commit các khóa bí mật (`JWT_SECRET`, `SUPABASE_KEY`, `OPENAI_API_KEY`) vào code.
- Mọi khóa bí mật phải gọi qua `process.env` và để trong file `.env`. (File `.env` đã được chặn trong `.gitignore`).
