# TỔNG KẾT TÍNH NĂNG: ANALYTICS DASHBOARD

## Phần 1: Danh sách các File đã tạo/chỉnh sửa

- **[NEW] `apps/nestjs-core/src/modules/analytics/analytics.module.ts`**: Khai báo Analytics Module, import PrismaModule và AiModule.
- **[NEW] `apps/nestjs-core/src/modules/analytics/analytics.controller.ts`**: Controller cung cấp các API endpoints cho thống kê Năng suất, Thu/chi Sao, và xem Nhận xét.
- **[NEW] `apps/nestjs-core/src/modules/analytics/analytics.service.ts`**: Xử lý logic tính toán tỷ lệ hoàn thành công việc, phân tích dòng tiền và chứa Cronjob `@Cron` tự động sinh nhận xét (AI Insights).
- **[NEW] `apps/nestjs-core/src/modules/analytics/dto/analytics.dto.ts`**: Định nghĩa Payload và Query params (như `timeframe`).
- **[MODIFY] `apps/nestjs-core/src/modules/ai/ai.service.ts`**: Bổ sung hàm `generateDashboardInsights` để gọi gRPC sang Python AI Microservice phục vụ cho việc sinh nhận xét.
- **[MODIFY] `apps/nestjs-core/prisma/schema.prisma`**: Thêm model `Insight` để lưu trữ lịch sử các nhận xét được sinh ra.
- **[NEW] `apps/nestjs-worker/src/modules/analytics-cron/analytics-cron.module.ts`**: Module worker chạy độc lập.
- **[NEW] `apps/nestjs-worker/src/modules/analytics-cron/analytics-cron.service.ts`**: Đóng vai trò **Producer** đẩy Job vào BullMQ.
- **[NEW] `apps/nestjs-worker/src/modules/analytics-cron/analytics.processor.ts`**: Đóng vai trò **Consumer** xử lý Job từ Queue.
- **[MODIFY] `apps/nestjs-worker/src/app.module.ts`**: Đăng ký Module chạy ngầm vào Worker App.

## Phần 2: Luồng tương tác (Flow & Architecture)

### 1. Luồng xem thống kê Năng suất & Dòng tiền
Khi người dùng truy cập Dashboard:
1. Client gọi API `GET /analytics/productivity` hoặc `/analytics/cashflow`.
2. `AnalyticsController` tiếp nhận, xác thực quyền (Parent).
3. `AnalyticsService` tính toán ngày tháng dựa trên `timeframe` (WEEK/MONTH), truy vấn DB (`AssignedChore` / `Transaction`), và tính trend so sánh với kỳ trước.
4. Trả về JSON cho Client vẽ biểu đồ.

### 2. Luồng Cronjob sinh Nhận xét Tự động (AI Insights)

```mermaid
sequenceDiagram
    box "Producer Layer"
        participant Cron as Cronjob (Producer)
    end
    
    box "Message Broker Layer"
        participant Redis as BullMQ (Queue)
    end
    
    box "Consumer Layer"
        participant Worker as Analytics Processor (Consumer)
    end
    
    box "Data Layer"
        participant DB as Prisma (PostgreSQL)
    end

    Note over Cron: Kích hoạt lúc 0:00 hằng ngày
    Cron->>DB: Lấy danh sách Family
    loop Mỗi Family
        Cron->>Redis: Job 'calculate_family_stats' (Payload: familyId)
    end
    
    Note over Worker: Chạy ngầm độc lập (nestjs-worker)
    Redis->>Worker: Consume Job
    Worker->>DB: Tính toán tổng Chores & Stars
    Worker->>DB: (Tương lai) Ghi kết quả vào MongoDB
```

## Phần 3: Kịch bản Thuyết trình trước Hội đồng (Presentation Pitch)

**1. Vấn đề đặt ra (Problem):**
Thưa Hội đồng, hệ thống FindKids Chore giúp phụ huynh giao việc nhà và cấp phát sao. Tuy nhiên, nếu thiếu đi một cái nhìn tổng quan, phụ huynh sẽ khó nhận biết được bé đang tiến bộ hay lười đi, cũng như không biết lượng "Sao" trong ứng dụng đang bị lạm phát hay cạn kiệt. Làm thế nào để cha mẹ bận rộn nắm bắt nhanh nhất tình hình của con cái mà không cần dò từng công việc?

**2. Cách giải quyết (Solution):**
Đó là lý do chúng em phát triển hệ thống **Analytics Dashboard**. Tính năng này cung cấp:
- **Biểu đồ Năng suất:** Cho biết tỷ lệ hoàn thành việc nhà của từng trẻ trong Tuần/Tháng, kèm theo chỉ số "Xu hướng" (Trend) so với kỳ trước để báo hiệu bé đang cố gắng hay xao nhãng.
- **Dòng tiền Sao (Cashflow):** Bảng cân đối kế toán thu - chi lượng Sao trong gia đình, kèm danh sách "Top Spenders" giúp phụ huynh hiểu rõ dòng tiền.
- **Đặc biệt, AI Insights:** Một "trợ lý AI" tự động đánh giá thói quen làm việc nhà của trẻ để đưa ra lời khen ngợi (Praise), cảnh báo (Warning), hoặc gợi ý (Suggestion) phù hợp. Phụ huynh cũng có thể chủ động bấm nút "Cập nhật nhanh" khi muốn AI phân tích tức thời.

**3. Điểm nhấn Công nghệ (Technical Highlights):**
Về mặt kiến trúc, hệ thống được thiết kế tối ưu và tách biệt:
- **Xử lý Message Queue bằng BullMQ:** Để tối ưu hóa hệ thống, chúng em đã bóc tách logic tính toán thống kê nặng nề ra khỏi luồng chính (Main API) và chuyển vào một Worker hoàn toàn độc lập (`nestjs-worker`). Producer sẽ đẩy hàng ngàn Job tính toán vào hàng đợi (Redis Queue).
- **Kiến trúc Producer-Consumer:** Consumer sẽ rút Job ra khỏi hàng đợi một cách tuần tự để tính toán, giúp hệ thống không bao giờ bị sụp đổ (Crash) do Out Of Memory ngay cả khi số lượng Gia đình lên tới hàng trăm ngàn. Dữ liệu tính toán xong sẽ được lưu trữ song song mà không ảnh hưởng tới trải nghiệm người dùng thực.
- **Tính toán Trend bằng SQL:** Sử dụng sức mạnh truy vấn của Prisma để so sánh đối chiếu số liệu của các mốc thời gian một cách chuẩn xác mà không cần load toàn bộ data vào RAM.

**4. Kết quả & Tương lai (Outcome & Future work):**
Kết quả mang lại là một trải nghiệm "Gamification" thông minh. Không chỉ dừng lại ở việc giao việc, FindKids Chore giờ đây đóng vai trò như một chuyên gia tư vấn giáo dục dựa trên dữ liệu thật (Data-driven). Trong tương lai, chúng em sẽ mở rộng AI Insights để phân tích dữ liệu qua hàng quý (Quarter) và xây dựng hệ thống Predictive (Dự đoán rủi ro bỏ cuộc của trẻ).
