# TỔNG KẾT TÍNH NĂNG: ANALYTICS DASHBOARD (PHASE 6)

## Phần 1: Danh sách các File đã tạo/chỉnh sửa

- **[NEW] `apps/nestjs-core/src/modules/analytics/analytics.module.ts`**: Khai báo Analytics Module, import PrismaModule và AiModule.
- **[NEW] `apps/nestjs-core/src/modules/analytics/analytics.controller.ts`**: Controller cung cấp các API endpoints cho thống kê Năng suất, Thu/chi Sao, và xem Nhận xét.
- **[NEW] `apps/nestjs-core/src/modules/analytics/analytics.service.ts`**: Xử lý logic tính toán tỷ lệ hoàn thành công việc, phân tích dòng tiền và chứa Cronjob `@Cron` tự động sinh nhận xét (AI Insights).
- **[NEW] `apps/nestjs-core/src/modules/analytics/dto/analytics.dto.ts`**: Định nghĩa Payload và Query params (như `timeframe`).
- **[MODIFY] `apps/nestjs-core/src/modules/ai/ai.service.ts`**: Bổ sung hàm `generateDashboardInsights` để gọi gRPC sang Python AI Microservice phục vụ cho việc sinh nhận xét.
- **[MODIFY] `apps/nestjs-core/prisma/schema.prisma`**: Thêm model `Insight` để lưu trữ lịch sử các nhận xét được sinh ra.
- **[MODIFY] `apps/nestjs-core/src/app.module.ts`**: Import `ScheduleModule` để kích hoạt tính năng Cronjob chạy ngầm hằng đêm.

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
    participant Cron as Cronjob (ScheduleModule)
    participant AS as AnalyticsService
    participant DB as Prisma (PostgreSQL)
    participant AI as AiService (gRPC Client)
    participant FastAPI as AI Server (Python)

    Note over Cron: Kích hoạt lúc 2:00 AM hằng ngày
    Cron->>AS: generateDailyInsights()
    AS->>DB: Lấy danh sách Family
    loop Mỗi Family
        AS->>DB: Query các việc nhà trong 7 ngày qua
        DB-->>AS: Danh sách AssignedChore
        AS->>AI: generateDashboardInsights(JSON Data)
        AI->>FastAPI: gRPC Call (Dữ liệu thống kê)
        FastAPI-->>AI: Trả về nhận xét (PRAISE, WARNING...)
        AI-->>AS: Mảng Insights
        AS->>DB: Lưu các Insight mới vào Database
    end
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
- **Xử lý Batch processing bằng Cronjob:** Tính năng AI Insights được chạy ngầm lúc 2:00 sáng thông qua module `@nestjs/schedule`. Việc chạy ngầm (Cron) và lưu nhận xét vào Database (bảng `Insight`) giúp các API Dashboard truy xuất dữ liệu một cách cực kỳ nhanh chóng thay vì phải gọi mô hình AI tốn kém On-the-fly (tính toán ngay lúc user truy cập).
- **gRPC Protocol:** Khả năng phân tích thói quen được NestJS gửi sang một AI Microservice (viết bằng FastAPI/Python) thông qua giao thức gRPC siêu tốc, đảm bảo Node.js không bị nghẽn (block) khi xử lý các phép toán nặng của AI.
- **Tính toán Trend bằng SQL:** Sử dụng sức mạnh truy vấn của Prisma để so sánh đối chiếu số liệu của các mốc thời gian một cách chuẩn xác mà không cần load toàn bộ data vào RAM.

**4. Kết quả & Tương lai (Outcome & Future work):**
Kết quả mang lại là một trải nghiệm "Gamification" thông minh. Không chỉ dừng lại ở việc giao việc, FindKids Chore giờ đây đóng vai trò như một chuyên gia tư vấn giáo dục dựa trên dữ liệu thật (Data-driven). Trong tương lai, chúng em sẽ mở rộng AI Insights để phân tích dữ liệu qua hàng quý (Quarter) và xây dựng hệ thống Predictive (Dự đoán rủi ro bỏ cuộc của trẻ).
