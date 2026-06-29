# Giải thích Luồng Code: Background Jobs & Phân tích (BullMQ)

Tài liệu này giúp bạn trả lời khi bị hội đồng hỏi: *"Nếu dữ liệu log quá lớn, hệ thống phân tích thế nào mà không làm sập Server API?"*

## 1. Kiến trúc Background Jobs (Microservices)
- **Công nghệ sử dụng:** Redis + BullMQ
- **Vị trí file:** Nằm ở thư mục `apps/nestjs-worker/` (Consumer) và `apps/nestjs-core/` (Producer).

### Mô hình Producer - Consumer:
- Server `nestjs-core` (REST API) là **Producer**. Nó đóng vai trò "Tiếp tân", nhận yêu cầu tính toán từ người dùng nhưng không tự tính mà ném một tờ giấy yêu cầu vào Hàng đợi (Queue) nằm trên Redis.
- Server `nestjs-worker` là **Consumer**. Nó như một cỗ máy ngầm chạy độc lập, liên tục "bốc" giấy yêu cầu từ Redis ra và tính toán. Nếu tính lỗi, nó tự động thử lại (Retry). Nếu sập, API chính vẫn sống bình thường.

## 2. Luồng Phân Tích (Analytics)
- **Hàm xử lý:** `analytics.processor.ts` (Xem [analytics.processor.ts](../../apps/nestjs-worker/src/modules/analytics-cron/analytics.processor.ts#L6-L12))

### Các bước hoạt động (Call Flow):
1. Parent ấn nút "Xem Báo cáo Tổng hợp Cuối tuần".
2. API Controller tạo Job:
   ```ts
   await this.analyticsQueue.add('generate-report', { familyId, dateRange });
   ```
   Trả về HTTP 202 Accepted (Yêu cầu đang được xử lý).
3. `nestjs-worker` bốc Job `generate-report`.
4. Worker sẽ:
   - Truy vấn toàn bộ `AiProcessLog` từ MongoDB.
   - Truy vấn `Transaction` từ PostgreSQL.
   - Thống kê tỷ lệ AI nhận diện đúng/sai (Accuracy).
5. Sau khi tính xong, Worker dùng Event Emitter (qua Redis Pub/Sub) hoặc Socket.io bắn kết quả về máy của Bố.

*Câu trả lời ghi điểm với Hội đồng:* "Thưa thầy cô, việc thống kê dữ liệu lớn tiêu tốn CPU. Nếu em tính toán trực tiếp trên REST API thì toàn bộ người dùng khác gọi API sẽ bị nghẽn (Blocking Event Loop của NodeJS). Nhờ tách ra Worker riêng bằng BullMQ, server API của em luôn đạt tốc độ phản hồi cực nhanh dưới 50ms."
