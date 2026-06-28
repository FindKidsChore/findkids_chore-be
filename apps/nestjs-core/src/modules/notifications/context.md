# Notifications Module Context

## 1. Mô tả Module

`NotificationsModule` là hệ thống gửi thông báo tập trung (Centralized Notification System) của dự án.
Nhiệm vụ chính của module này là tiếp nhận các yêu cầu gửi tin nhắn từ mọi nơi trong hệ thống, sau đó chuyển giao cho bên thứ 3 (Resend cho Email, Firebase FCM cho Push Notifications) thông qua một Hàng đợi xử lý ngầm (Background Queue).

## 2. Luồng Dữ liệu (Data Flow)

1. **Tiếp nhận (Facade):** Các Feature Modules (VD: `AuthModule`) sẽ gọi hàm `queueEmail` hoặc `queuePush` thông qua `NotificationService`.
2. **Xếp hàng (Queueing):** `NotificationService` không gọi API bên thứ 3 ngay lập tức. Thay vào đó, nó đóng gói payload và đẩy vào Redis Queue thông qua `BullMQ` (queue name: `notifications`). Request của người dùng sẽ ngay lập tức trả về (Non-blocking).
3. **Xử lý ngầm (Processing):** `NotificationProcessor` (Worker) liên tục lắng nghe Queue. Khi có Job mới, Worker sẽ bốc ra và gọi đến `EmailService` hoặc `PushService` để thực hiện tác vụ gọi mạng (Network I/O) tốn thời gian.
4. **Trả kết quả:** Cập nhật trạng thái thành công/thất bại trên bảng theo dõi của BullMQ.

## 3. Những lưu ý kỹ thuật (Gotchas/Security)

- **Tài nguyên Toàn cục (Global):** Module này được thiết kế theo kiến trúc "Shared Resource". Nó được import vào `SharedModule` (mang cờ `@Global()`). Do đó, tuyệt đối không được import thủ công `NotificationsModule` vào mảng `imports: []` của các Feature Modules.
- **Biến môi trường (Environment Variables):**
  - **Email (Resend):** Yêu cầu biến `RESEND_API_KEY`.
  - **Firebase Admin:** Yêu cầu `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, và đặc biệt `FIREBASE_PRIVATE_KEY_B64` (phải mã hóa chuỗi Private Key dạng Base64 để tránh lỗi xuống dòng `\n` kinh điển của file `.env`).
- **Xử lý lỗi (Retry Mechanism):** Nếu mạng chập chờn, Worker sẽ tự động thử lại (retry) tối đa 3 lần với thuật toán `exponential backoff` (thử lại sau 2s, 4s, 8s).

## 4. Tình trạng (TODOs)

- **Firebase Key (Chưa cấu hình):** Hiện tại dự án chưa cấu hình Key Firebase Admin cũng như các biến môi trường cấu hình liên quan đến Firebase vì dự án Firebase chưa được tạo. Do đó, `PushService` tạm thời đang hoạt động ở chế độ [MOCK PUSH] (chỉ in log ra console).
- **Quản lý Token (Token Management):** Cần bắt lỗi các thiết bị có `deviceToken` đã bị vô hiệu hóa (từ phản hồi của Firebase) để xóa chúng khỏi DB, tránh việc spam gọi API vô ích.
- **Email Templates:** Nên xây dựng một engine render HTML xịn xò (như EJS hoặc Handlebars) thay vì nhúng chuỗi HTML thô (raw string) vào code.
