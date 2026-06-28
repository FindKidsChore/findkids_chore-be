# Kiến trúc Hệ thống Thông báo (Notifications) - Background Worker (nestjs-worker)

## Vai trò của Module
Tại ứng dụng `nestjs-worker`, module Notifications đóng vai trò là **Consumer / Processor (Người xử lý)**.
Nó chạy hoàn toàn tách biệt khỏi `nestjs-core` và có nhiệm vụ duy nhất là lắng nghe Hàng đợi (Redis Queue). Khi có một công việc (Job) mới như gửi Email hoặc Push Notification, nó sẽ "bốc" ra và tiến hành gọi API tới bên thứ 3.

## Các Thành phần chính

### 1. `NotificationProcessor`
- Sử dụng `@Processor('notifications')` của BullMQ để lắng nghe.
- Dựa vào tên của Job (`send-email`, `send-push`) để điều hướng gọi Service tương ứng.

### 2. `EmailService`
- Tích hợp thư viện `resend` để thực sự gửi Email.

### 3. `PushService`
- Tích hợp `firebase-admin` (v12) để gửi thông báo Push tới thiết bị di động của người dùng (App).
- Tương tác với Database (`PrismaService`) để lấy các Token thiết bị (Device Tokens) của User cần gửi.

## Lưu ý quan trọng
- Mọi Data Transfer Object (DTO) nhận từ Queue (như `SendEmailPayload`) phải được import từ gói dùng chung `@findkids/ts-types`.
- File này chưa bổ sung config Firebase thực tế (cần thiết lập trong biến môi trường để chạy thật, hiện đang chạy Mock Mode khi thiếu config).
