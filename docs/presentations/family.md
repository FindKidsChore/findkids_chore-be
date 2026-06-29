# Báo cáo Tổng kết Tính năng: Module Family (Phase 1)

## Phần 1: Danh sách các File đã tạo/chỉnh sửa
- `[MODIFY]` `packages/ts-types/src/family.schema.ts`: Khai báo validation Zod `UpdateFamilySchema` cho tính năng đổi tên Family.
- `[MODIFY]` `apps/nestjs-core/src/modules/family/dto/family.dto.ts`: Bổ sung class DTO `UpdateFamilyDto` export dùng cho Swagger/Validation.
- `[MODIFY]` `apps/nestjs-core/src/modules/family/family.service.ts`: Cài đặt logic cho `updateFamilyDetails` và đặc biệt là `leaveFamily` (xử lý bàn giao, xóa Chore và xóa tài khoản Parent).
- `[MODIFY]` `apps/nestjs-core/src/modules/family/family.controller.ts`: Mở API endpoint `PATCH /api/v1/family` và `POST /api/v1/family/leave`.

## Phần 2: Luồng tương tác (Flow & Architecture)
Xử lý tác vụ rời gia đình (Leave Family) là một luồng phức tạp yêu cầu tính toàn vẹn dữ liệu cao (ACID) để không làm mất lịch sử điểm số của trẻ em. 

```mermaid
sequenceDiagram
    actor P as Phụ huynh (Parent 2)
    participant Core as NestJS Core (API)
    participant DB as Database (Prisma TX)

    P->>Core: POST /api/v1/family/leave
    Core->>DB: Kiểm tra quyền & Tìm Parent 1 còn lại
    Note over Core,DB: Bắt đầu Database Transaction
    Core->>DB: 1. DELETE Chore (PENDING, REJECTED, OVERDUE)
    Core->>DB: 2. Bàn giao Chore (PENDING_APPROVAL) sang Parent 1
    Core->>DB: 3. Đổi chủ sở hữu (COMPLETED, Templates) sang Parent 1
    Core->>DB: 4. DELETE Tài khoản Parent 2 (Cascade)
    Note over Core,DB: Commit Transaction
    DB-->>Core: Success
    Core-->>P: Return message
```

## Phần 3: Kịch bản Thuyết trình trước Hội đồng (Presentation Pitch)

**Vấn đề đặt ra (Problem):**
Khi một phụ huynh muốn rời khỏi Family (có thể do ly hôn, chia tay hoặc đơn giản là tạo nhầm), toàn bộ dữ liệu công việc (Chore) mà họ đã giao hoặc duyệt trước đó có nguy cơ bị biến mất hoặc lỗi liên kết trong cơ sở dữ liệu. Làm sao để giải quyết điều này mà không ảnh hưởng đến thành tích (Star Balance / Lịch sử) của bé?

**Cách giải quyết (Solution):**
Chúng tôi thiết kế luồng "Leave Family" với tư duy phân loại rủi ro:
1. Những công việc vô thưởng vô phạt chưa làm (PENDING): Hủy bỏ trực tiếp.
2. Những công việc bé đang nộp chờ duyệt (PENDING_APPROVAL): Bàn giao sang cho phụ huynh còn lại (Parent 1) để đảm bảo bé vẫn có cơ hội nhận điểm.
3. Những công việc đã hoàn thành (COMPLETED): Cập nhật thông tin Parent sang Parent 1 để bảo toàn toàn vẹn lịch sử.

**Điểm nhấn Công nghệ (Technical Highlights):**
- **Sử dụng Prisma Interactive Transactions (`$transaction`):** Đảm bảo tính ACID tuyệt đối (Atomicity). Tất cả 4 bước xóa/cập nhật dữ liệu phải diễn ra thành công đồng thời. Nếu có bất kỳ lỗi nào xảy ra ở bước xóa User cuối cùng, toàn bộ quá trình cập nhật Chore sẽ được Rollback, loại bỏ rủi ro dữ liệu bị hỏng (Data Corruption).
- **Phòng chống xóa nhầm:** Kiểm tra nghiêm ngặt xem trong gia đình có còn ít nhất một Parent khác hay không trước khi cho phép rời, tránh trường hợp trẻ mồ côi (Orphan Records).

**Kết quả & Tương lai (Outcome & Future work):**
Hệ thống vận hành an toàn tuyệt đối với dữ liệu người dùng. Trong tương lai, chúng ta có thể làm thêm quy trình bàn giao quyền quản lý (Transfer Ownership) nếu cần.
