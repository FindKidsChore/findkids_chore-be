# Kiến trúc Hệ thống Thông báo (Notifications) - API Gateway (nestjs-core)

## Vai trò của Module

Tại ứng dụng `nestjs-core`, module Notifications đóng vai trò là **Publisher (Người gửi yêu cầu)**.
Nó **không trực tiếp** thực hiện việc gửi Email hay Push Notification (bởi vì các tác vụ mạng đó tốn thời gian và gây nghẽn luồng xử lý API). Thay vào đó, nó đóng gói các yêu cầu và gửi vào Hàng đợi (Queue) của hệ thống.

## Các Thành phần chính

### 1. `NotificationService`

- Đây là Facade / Service duy nhất mà các module khác (như AuthModule, ChoreModule) sẽ gọi đến.
- Nó chỉ có nhiệm vụ nhận `Payload` (như `SendEmailPayload`) và đẩy vào hàng đợi (Redis) thông qua `@nestjs/bullmq`.
- Dữ liệu `Payload` được định nghĩa dùng chung tại thư viện `@findkids/ts-types` để đảm bảo đồng nhất với Worker.

## Lưu ý quan trọng

- `POST /notifications/device-token` chuyển quyền sở hữu push token sang tài khoản đang đăng nhập trong một transaction; gỡ token đó khỏi các user cũ trước khi thêm vào user mới. Một thiết bị dùng luân phiên Parent/Kid không được nhận push dành cho vai trò trước. Lock theo token tránh hai request đăng ký đồng thời tạo hai chủ sở hữu. Không log giá trị token.
- **Tuyệt đối không** import các thư viện nặng như `firebase-admin` hay `resend` vào đây.
- Nhiệm vụ nặng nề đã được chuyển giao cho ứng dụng `nestjs-worker`.

## Tiêu chuẩn Code (JSDoc)

- Bắt buộc phải có bình luận JSDoc cho tất cả các Controller và Service.
- Chú thích rõ ràng tham số (@param), kết quả trả về (@returns) và ngoại lệ (@throws) để đảm bảo chất lượng tài liệu nội bộ và quá trình sinh Swagger tự động.
