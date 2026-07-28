# Bối cảnh Kỹ thuật - Module ChoreCron (`nestjs-worker`)

## 1. Vai trò & Trách nhiệm

`ChoreCronModule` là module background service chạy định kỳ trong tiến trình `nestjs-worker` nhằm quản lý tự động các chu kỳ của việc nhà (Chore):

- **Sinh nhiệm vụ mới (`handleRecurringChores`):** Quét các mẫu công việc (`Chore Template`) mỗi phút để tự động sao chép (`clone`) thành công việc thực tế cho Trẻ thực hiện trong ngày dựa theo lịch lặp (`repeatSchedule`).
- **Nhắc nhở nhiệm vụ khi đến giờ (`handleChoreReminders`):** Quét các việc nhà đang ở trạng thái `PENDING` có cài giờ nhắc nhở `alarmTime` (HH:mm) trùng với giờ hệ thống hiện tại để gửi thông báo Push qua Firebase và phát sự kiện Realtime.

## 2. Kiến trúc & Tích hợp BullMQ Queue

- Sử dụng `@InjectQueue('notifications')` để kết nối vào hàng đợi BullMQ `notifications`.
- Khi đến giờ (`alarmTime === currentTime`), Worker tạo Job `send-push` vào hàng đợi để `NotificationProcessor` xử lý gửi Push Notification qua Firebase Admin SDK (`getMessaging().sendEachForMulticast`).
- Hỗ trợ cơ chế **Dual-Layer Reliability (2 Tầng Bảo Vệ Kép)** phối hợp với ứng dụng Mobile FE:
  - **Tầng 1 (Mobile Client):** Đặt báo thức nội bộ offline (`expo-notifications`).
  - **Tầng 2 (Worker Server):** Gửi Push Notification online cho tất cả thiết bị đã đăng ký của bé.
