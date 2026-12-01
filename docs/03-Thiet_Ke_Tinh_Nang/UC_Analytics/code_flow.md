# Giải thích Luồng Code: Background Jobs & Phân tích (BullMQ)

Tài liệu này giúp bạn trả lời khi bị hội đồng hỏi: _"Nếu dữ liệu log quá lớn, hệ thống phân tích thế nào mà không làm sập Server API?"_

## 1. Luồng Phân Tích (Analytics)

- **Tên tính năng / Tên hàm xử lý chính**: Xử lý Background Job tạo báo cáo thống kê. Hàm xử lý chính là `process` (trong Processor).
- **Vị trí file**: [analytics.processor.ts: L19-L42](../../../apps/nestjs-worker/src/modules/analytics-cron/analytics.processor.ts#L19-L42)
- **Giải thích thuật toán / Kỹ thuật khó**:
  - **Background Jobs (Redis + BullMQ)**: Việc thống kê lượng dữ liệu lớn rất tốn CPU và có thể gây nghẽn Event Loop của NodeJS. Server `nestjs-core` (REST API) đóng vai trò Producer đẩy Job vào Queue trên Redis. Sau đó, Server độc lập `nestjs-worker` đóng vai trò Consumer sẽ kéo Job từ Queue ra và tính toán ngầm, giữ API chính luôn có tốc độ phản hồi cực nhanh.
- **Luồng gọi (Call Flow)**:
  1. Parent ấn nút "Xem Báo cáo Tổng hợp Cuối tuần".
  2. API Controller tạo Job: `this.analyticsQueue.add('generate-report', { familyId, dateRange })`.
  3. Server API trả về `HTTP 202 Accepted` ngay lập tức.
  4. Consumer (`nestjs-worker`) bốc Job `generate-report` lên chạy.
  5. Worker truy vấn MongoDB (`AiProcessLog`) và PostgreSQL (`Transaction`) để tính toán tỷ lệ AI nhận diện đúng (Accuracy).
  6. Khi chạy xong, bắn kết quả về máy Client qua Socket.io.

## Thư viện sử dụng (NPM Packages)

- **`@nestjs/schedule`**: Quản lý các tác vụ định kỳ phân tán (Cronjob). Sử dụng chạy vào nửa đêm để tổng hợp báo cáo phân tích tuần tự động.
- **`bullmq` & `@nestjs/bullmq`**: Đẩy các tác vụ nặng (như tính toán bảng xếp hạng nhiều dữ liệu) vào hàng đợi để Worker xử lý nền nhằm giảm tải luồng chính.
