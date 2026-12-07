# Kiến trúc Hệ thống Thông báo (Notifications) - Background Worker (nestjs-worker)

## Cuộc gọi Android khi khóa màn hình

- `call-push.ts` chuyển `INCOMING_CALL` thành FCM data-only, priority high, TTL tối đa 60 giây theo `expiresAtMs` gốc của Core. Không dùng global `notification` vì Android sẽ đưa vào tray và không gọi native FCM service ở background. Job gọi đến đã hết hạn bị bỏ qua cả khi retry.
- `CALL_CANCELLED`, `CALL_ENDED`, `CALL_ANSWERED_ELSEWHERE` là data-only để đóng đúng UI theo `callId`; không hiển thị thêm alert. `recipientId` luôn lấy từ đích job. Không collapse các sự kiện gọi vì có thể làm mất incoming/terminal của phiên khác.
- APNs vẫn có alert cho gọi đến và silent cleanup cho terminal. Payload gọi đến giữ `title`, `message`, canonical JSON `body` cho receiver Expo Android cũ trong lúc cập nhật APK. Thông báo thường giữ transport hiện có, vẫn tôn trọng `pushNotificationsEnabled`.
- Phối hợp triển khai với Core gửi deadline và APK có module native `findkids-incoming-call`. Không có migration hay REST contract mới. Mock/unit tests không xác nhận delivery FCM/APNs hoặc màn hình khóa trên thiết bị.

## Vai trò của Module

Tại ứng dụng `nestjs-worker`, module Notifications đóng vai trò là **Consumer / Processor (Người xử lý)**.
Nó chạy hoàn toàn tách biệt khỏi `nestjs-core` và có nhiệm vụ duy nhất là lắng nghe Hàng đợi (Redis Queue). Khi có một công việc (Job) mới như gửi Email hoặc Push Notification, nó sẽ "bốc" ra và tiến hành gọi API tới bên thứ 3.

## Các Thành phần chính

### 1. `NotificationProcessor`

- Sử dụng `@Processor('notifications')` của BullMQ để lắng nghe.
- Dựa vào tên của Job (`send-email`, `send-push`) để điều hướng gọi Service tương ứng.
- **Xử lý đặc biệt cho OTP:** Nếu tiêu đề email chứa chữ "OTP", Processor sẽ dùng Regex (`/<strong>(\\d+)<\\/strong>/`) bóc tách mã số từ nội dung HTML thô mà API Server (`nestjs-core`) truyền qua. Sau đó gọi `sendOtpEmail` để render lại giao diện bằng `react-email`. Việc này giúp giảm tải quá trình Render HTML phức tạp ở Core Server.

### 2. `EmailService`

- Tích hợp thư viện `resend` để thực sự gửi Email.
- Chứa các hàm hỗ trợ render template React (`@react-email/render`), ví dụ: `sendOtpEmail`.
- **Mock Mode:** Nếu chưa cấu hình `RESEND_API_KEY`, hệ thống sẽ tự động chuyển sang chế độ Mock, in nội dung email và mã OTP trực tiếp lên Terminal của worker để lập trình viên có thể copy test.
- **Domain xác thực:** Địa chỉ gửi (`from`) đã được trỏ tới `FindKids Chore <onboarding@finkidschore.site>` để vượt qua giới hạn Sandbox của gói Resend Free (chỉ gửi được cho email đã verify tài khoản).

### 3. `PushService`

- Tích hợp `firebase-admin` (v12) để gửi thông báo Push tới thiết bị di động của người dùng (App).
- Tương tác với Database (`PrismaService`) để lấy các Token thiết bị (Device Tokens) của User cần gửi.

## Lưu ý quan trọng

- Mọi Data Transfer Object (DTO) nhận từ Queue (như `SendEmailPayload`) phải được import từ gói dùng chung `@findkids/ts-types`.
- Cần chú ý khi thay đổi định dạng HTML ở `auth.service.ts` (`nestjs-core`), nếu cấu trúc `<strong>...</strong>` thay đổi thì Regex bắt OTP trong `notification.processor.ts` cũng phải được cập nhật tương ứng.

## Tiêu chuẩn Code (JSDoc)

- Toàn bộ các Class như Processor (`NotificationProcessor`) và Service (`EmailService`, `PushService`) **bắt buộc** phải có bình luận `JSDoc` giải thích chi tiết mục đích hàm, các tham số (`@param`), ngoại lệ (`@throws`) và giá trị trả về (`@returns`). Điều này giúp team phân định rõ luồng chạy background của Worker so với Core API.
