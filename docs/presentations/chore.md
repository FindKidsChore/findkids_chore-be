# Báo cáo Tổng kết Tính năng: Module Chore (Phase 1)

## Phần 1: Danh sách các File đã tạo/chỉnh sửa
- `[MODIFY]` `packages/ts-types/src/chore.schema.ts`: Cập nhật schema thêm `repeatSchedule` và `alarmTime`.
- `[MODIFY]` `apps/nestjs-core/src/modules/chore/chore.service.ts`: Xử lý lưu `repeatSchedule` khi tạo chore, lọc các chore template khỏi danh sách hằng ngày.
- `[MODIFY]` `apps/nestjs-core/prisma/schema.prisma`: Thêm cột `baseChoreId` vào bảng `AssignedChore` để liên kết các chore được sinh tự động với template gốc.
- `[NEW]` `apps/nestjs-worker/src/modules/chore-cron/chore-cron.module.ts`: Khai báo module lập lịch sinh tự động Chore trên worker.
- `[NEW]` `apps/nestjs-worker/src/modules/chore-cron/chore-cron.service.ts`: Logic Cronjob chạy định kỳ, quét các chore có `repeatSchedule`, kiểm tra `alarmTime` và tự động clone ra bản ghi `AssignedChore` mới cho ngày hôm đó.

## Phần 2: Luồng tương tác (Flow & Architecture)
Cronjob chạy độc lập trên `nestjs-worker` để giảm tải cho Core API (`nestjs-core`). Khi phụ huynh tạo một AssignedChore lặp lại, nó đóng vai trò là một template. Cronjob mỗi phút sẽ quét DB và tự động clone ra các instance cho trẻ thực hiện đúng giờ (alarmTime).

```mermaid
sequenceDiagram
    actor P as Phụ huynh (Client)
    participant Core as NestJS Core (API)
    participant DB as Database (Prisma)
    participant Worker as NestJS Worker (Cron)

    P->>Core: POST /chore (kèm repeatSchedule & alarmTime)
    Core->>DB: Lưu AssignedChore (Template)
    Note over Worker: Chạy ngầm định kỳ (EVERY_MINUTE)
    Worker->>DB: Quét các Template cần lặp hôm nay & đúng giờ
    DB-->>Worker: Trả về danh sách Templates
    Worker->>DB: Clone ra AssignedChore (PENDING) cho trẻ
```

## Phần 3: Kịch bản Thuyết trình trước Hội đồng (Presentation Pitch)

**Vấn đề đặt ra (Problem):**
Phụ huynh mong muốn giao việc nhà lặp lại hằng ngày hoặc theo lịch cố định (T2, T4, T6). Tuy nhiên, nếu bắt phụ huynh phải tạo thủ công (One-off Chore) mỗi ngày thì sẽ rất phiền toái. 
Thách thức kiến trúc đặt ra ở đây là: Nếu áp dụng phương pháp lưu trữ thông thường của các ứng dụng quản lý lịch trình (chỉ lưu 1 sự kiện gốc và dùng thuật toán để tính toán/hiển thị ảo các sự kiện lặp lại khi truy vấn - Compute on Read), thì hệ thống sẽ không có chỗ (bản ghi vật lý) để lưu trữ trạng thái của từng nhiệm vụ. Mỗi lần bé làm việc nhà là một giao dịch độc lập (Ví dụ: Hôm nay bé đã hoàn thành chưa? Hình ảnh minh chứng hôm nay nộp là gì? Phụ huynh duyệt hay từ chối?), do đó không thể chỉ dùng cách "hiển thị ảo".

**Cách giải quyết (Solution):**
Hệ thống cho phép phụ huynh tạo việc lặp lại ĐÚNG 1 LẦN. Bản ghi này sẽ được lưu lại làm **Bản mẫu (Template)** với cấu hình `repeatSchedule`.
Để giải quyết bài toán lưu trữ trạng thái cá biệt, thay vì sinh trước hàng loạt bản ghi cho 365 ngày (làm phình to cơ sở dữ liệu), chúng tôi thiết lập ứng dụng Worker chuyên biệt chạy Cronjob sinh dữ liệu "Just-in-time" (Đúng lúc). Cứ đúng khung giờ, Worker sẽ tự động nhân bản (clone) Bản mẫu thành một nhiệm vụ vật lý độc lập cho ngày hôm đó, cấp cho nó một `ID` riêng để lưu vết tiến độ của trẻ.

**Điểm nhấn Công nghệ (Technical Highlights):**
- **Physicalization vs Virtual Projection:** Lựa chọn phương pháp Physicalization (Vật lý hóa) bản ghi thay vì Virtual Projection (Chiếu ảo) vì bản chất ứng dụng giao việc mang tính chất giao dịch trạng thái (Stateful) chứ không chỉ là sự kiện hiển thị (Stateless).
- **Kiến trúc phân tán Microservices/Worker:** Tách bạch hoàn toàn khối lượng công việc quét Cronjob định kỳ sang `nestjs-worker`. Nếu số lượng gia đình tăng vọt (hàng ngàn cronjob cần chạy), worker có thể được scale độc lập mà không làm nghẽn băng thông xử lý API của người dùng trên `nestjs-core`.
- **Sinh dữ liệu Just-in-time:** Ngăn chặn việc Database bị bùng nổ kích thước (DB Bloat) nếu dùng cách thức sinh trước dữ liệu (Pre-generation).

**Kết quả & Tương lai (Outcome & Future work):**
Bố mẹ được hoàn toàn giải phóng khỏi việc giao việc thủ công. Database được giữ tinh gọn tối đa. Trong tương lai, có thể kết hợp AI để tự động điều chỉnh lịch lặp lại (VD: dời lịch dọn phòng vào cuối tuần nếu bé hay quên vào ngày thường).
