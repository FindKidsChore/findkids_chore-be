# Báo cáo Tổng kết Tính năng: Module Chore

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

---

## Phần 4: Quy ước Giao tiếp FE-BE & Trải nghiệm Màn hình "Nhiệm vụ" (Parent UX - Task PENDING)

### 1. Phân tích hiện trạng trải nghiệm (UX Observation)

- Bên màn hình **"Nhiệm vụ"** của Phụ huynh (tại tab **"Nhiệm vụ"**), đối với các nhiệm vụ đang ở trạng thái `PENDING` (chờ làm), khi phụ huynh nhấn vào một thẻ nhiệm vụ trên giao diện, hệ thống hiện tại đang chuyển thẳng sang form **Chỉnh sửa nhiệm vụ (Edit Task)**.
- Việc mở trực tiếp form Edit gây bất tiện khi phụ huynh chỉ muốn kiểm tra nhanh thông số nhiệm vụ (ví dụ: mô tả chi tiết, số điểm thưởng, hạn chót, giờ nhắc chuông `alarmTime` hay lịch lặp lại `repeatSchedule`).

### 2. Chuẩn hóa Quy ước Backend - Frontend (Contract & Best Practice)

- **Về phía Backend API:**
  - Cung cấp đầy đủ các endpoint truy xuất chi tiết cho từng nhiệm vụ (`GET /chores/:id` và `GET /tasks/:id`) không phân biệt trạng thái (`PENDING`, `WAITING_APPROVAL`, `APPROVED`, `REJECTED`).
  - DTO trả về chứa toàn bộ thông tin: thông tin trẻ được giao, ảnh mẫu, thời gian tạo, lịch sử tiến độ và thông số chuông báo.
- **Về phía Frontend Flow:**
  - Định hướng trải nghiệm đồng nhất: Khi Phụ huynh nhấp vào bất kỳ nhiệm vụ `PENDING` nào, giao diện cần hiển thị màn hình **Xem chi tiết nhiệm vụ (Task Details Modal/Screen)** trước tiên.
  - Trên màn hình chi tiết, bố trí nút **"Chỉnh sửa" (Edit)** hoặc biểu tượng bút chì để phụ huynh có thể chủ động chuyển sang chế độ cập nhật nhiệm vụ khi có nhu cầu thay đổi.
  - Cách thiết kế này giúp tách biệt rõ hai hành vi **Tra cứu (Read)** và **Chỉnh sửa (Write/Update)**, tránh thao tác nhầm lẫn cho người dùng.

---

## Phần 5: Cải tiến Quy trình Nộp/Duyệt Việc nhà & Phát sự kiện Thời gian thực (Chore Lifecycle & Real-time Dual-Emit)

### 1. Chuẩn hóa Mô hình Trạng thái (Chore Status Simplification)

- **Loại bỏ trạng thái trung gian dư thừa**: Đã loại bỏ hoàn toàn trạng thái `IN_PROGRESS` (đang thực hiện) khỏi quy trình. Chu trình việc nhà được tinh gọn tối đa: `PENDING` (Chờ làm) ➔ `WAITING_APPROVAL` (Chờ duyệt) ➔ `APPROVED` (Đã duyệt) hoặc `REJECTED` (Từ chối).
- **Lý do kiến trúc**: Việc thêm trạng thái trung gian `IN_PROGRESS` gây phức tạp không cần thiết cho trải nghiệm của trẻ em (phải bấm nhận việc rồi mới bấm nộp bài) và làm tăng số lần chuyển đổi trạng thái trong CSDL mà không đem lại giá trị nghiệp vụ thực tế.

### 2. Quy trình Duyệt thủ công Bắt buộc (Mandatory Manual Verification)

- **Vấn đề trước đây**: Khi một công việc được thiết lập không yêu cầu ảnh chứng minh (`requireProof = false`), hệ thống tự động gọi giao dịch duyệt và thưởng điểm (`executeApproveChoreTransaction`) ngay khi Bé nhấn hoàn thành.
- **Cải tiến hiện tại**:
  - Dù công việc có yêu cầu ảnh chứng minh hay không (`requireProof = true` hoặc `false`), hệ thống luôn chuyển sang trạng thái `WAITING_APPROVAL` để Phụ huynh kiểm tra duyệt bài.
  - Phụ huynh giữ quyền kiểm soát tối cao đối với việc nghiệm thu công việc của con, tăng tính gắn kết và trao đổi trong gia đình.
  - Tự động xóa thông tin phản hồi cũ (`parentFeedback = null`) mỗi khi Bé nộp lại việc.

### 3. Giao tiếp Thời gian thực Hai chiều (Real-time Socket.io Dual-Emit)

- **Cơ chế Phát kép (Dual-Emit)**: Mọi sự kiện thay đổi vòng đời việc nhà (`chore_created`, `chore_submitted`, `chore_approved`, `chore_rejected`, `chore_updated`, `chore_deleted`) đều được phát theo phòng gia đình (`familyId`).
- **Tối ưu trải nghiệm Frontend**: DTO sự kiện `chore_submitted` được bổ sung `kidName` và `message` động (ví dụ: _"Bé vừa hoàn thành việc... và cần Phụ huynh kiểm tra duyệt!"_) giúp UI của cả Phụ huynh và Bé lập tức cập nhật trạng thái mới mà không cần thực hiện polling hay tải lại trang.
