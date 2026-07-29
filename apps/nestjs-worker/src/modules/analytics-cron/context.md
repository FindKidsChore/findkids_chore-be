# Bối cảnh Kỹ thuật - Module AnalyticsCron (`nestjs-worker`)

## 1. Vai trò & Trách nhiệm

`AnalyticsCronModule` là module background service chạy định kỳ trong tiến trình `nestjs-worker` nhằm quản lý tự động việc tính toán số liệu thống kê nặng (Data Warehouse/Analytics):

- **Lên lịch tính toán (`handleCron`):** Chạy vào lúc nửa đêm (`00:00`) mỗi ngày, quét tất cả các gia đình (`Family`) trong hệ thống và đẩy một Job (chứa `familyId`) vào hàng đợi BullMQ `analytics`.
- **Xử lý tính toán (`AnalyticsProcessor`):** Đóng vai trò Consumer, lấy từng Job `familyId` ra và truy vấn cơ sở dữ liệu để tổng hợp số liệu (tổng số việc nhà đã duyệt `APPROVED`, tổng số sao đạt được). Giúp chia nhỏ tải xử lý (Asynchronous) tránh gây quá tải Database chính.

## 2. Chuẩn mực Tài liệu (JSDoc)

- Các hàm Cron (`@Cron`) và hàm xử lý Queue (`process`) đều phải được chú thích JSDoc đầy đủ.
- Giải thích rõ ràng nhiệm vụ của Cron, payload truyền vào Job, cũng như mục đích cuối cùng (như giảm tải, tránh lặp việc).
