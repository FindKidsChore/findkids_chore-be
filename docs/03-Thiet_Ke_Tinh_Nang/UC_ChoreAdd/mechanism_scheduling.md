# Giải thuật & Cơ chế: Hệ thống Lịch trình ngầm (Cronjobs)

Tài liệu này giải thích cách FINDKIDS CHORE vận hành các tác vụ ngầm (Background Tasks) để tự động hóa các luồng nghiệp vụ lặp đi lặp lại.

## 1. Bài toán đặt ra

Trong dự án, có những tác vụ không do người dùng trực tiếp kích hoạt (nhấn nút), mà phải diễn ra theo lịch trình cố định:

- **Tự động sinh nhận xét (AI Insights):** Cần tổng hợp dữ liệu cả tuần của từng gia đình để sinh báo cáo. Gọi AI mỗi khi người dùng mở app sẽ làm chậm hệ thống và tốn chi phí.
- **Tự động sinh việc nhà (Repeating Chores):** Phụ huynh cài đặt "Dọn phòng vào thứ 7 hàng tuần", hệ thống phải tự động sinh chore mới vào đúng ngày đó mà phụ huynh không cần tạo lại.

## 2. Công nghệ sử dụng: `@nestjs/schedule`

NestJS cung cấp module `@nestjs/schedule` tích hợp thư viện `cron` của Node.js, cho phép khai báo các Job chạy ngầm thông qua Decorator cực kỳ dễ dàng.

## 3. Cơ chế: Sinh Nhận xét Tự động (Daily AI Insights)

### Khai báo Cronjob

Trong `AnalyticsService` ([analytics.service.ts](../../apps/nestjs-core/src/modules/analytics/analytics.service.ts#L252-L272)), hàm `generateDailyInsights` được gắn decorator `@Cron(CronExpression.EVERY_DAY_AT_2AM)`.

- Chạy vào đúng **2:00 sáng** mỗi ngày, thời điểm ít người dùng sử dụng app nhất (Low traffic) để tránh gây áp lực lên Database.

### Giải thuật xử lý

1. **Lấy danh sách Family:** Truy vấn toàn bộ ID của các gia đình (Trong quy mô lớn, có thể phải chia lô - Batch Processing).
2. **Quét và Gọi AI:** Với mỗi gia đình, gom danh sách `AssignedChore` trong 7 ngày qua.
3. **Loại bỏ dữ liệu rác:** Nếu gia đình không có Chore nào hoàn thành, hệ thống sẽ bỏ qua (Return early) để tiết kiệm băng thông và tiền gọi API (gRPC) cho mô hình AI.
4. **Lưu DB:** Các chuỗi JSON nhận xét được lưu thành từng dòng vào bảng `Insight`. Khi Parent mở app vào buổi sáng, họ chỉ việc Get từ DB ra cực nhanh (Latency < 50ms) thay vì phải đợi AI phân tích.

## 4. Tương lai mở rộng (Phase 3)

Hiện tại, dự án đang dùng In-memory Cron của NestJS. Khi dự án scale lên chạy trên nhiều Server (Cluster / Kubernetes), Cronjob này sẽ chạy nhiều lần (trùng lặp dữ liệu).
_Hướng giải quyết:_ Luồng xử lý này sẽ được thiết kế để chuyển sang dùng **Redis BullMQ** (Message Queue) để điều phối Job, đảm bảo tính duy nhất và khả năng retry nếu tác vụ thất bại. (Tham khảo [analytics-bullmq-flow.md](../code-flows/analytics-bullmq-flow.md)).
