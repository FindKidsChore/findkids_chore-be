# Code Flow: Nghiệp vụ Bé Nộp Bài Làm Việc Nhà & Dual-Emit (UC_ChoreSubmit)

Tài liệu này giải thích chi tiết luồng gọi mã nguồn khi Bé (Kid Client) nộp bài làm việc nhà, bao gồm cải tiến quy trình duyệt thủ công bắt buộc (Mandatory Manual Verification) khi không có ảnh minh chứng và hệ thống thông báo thời gian thực Dual-Emit tới phòng gia đình.

## 1. Tiếp nhận Request Nộp bài từ Kid Client

- **Tên tính năng / Tên hàm xử lý chính**: Tiếp nhận request từ client qua phương thức HTTP PUT. Hàm xử lý là `submitChore` trong Controller.
- **Vị trí file**: [chore.controller.ts: L143-L149](../../../apps/nestjs-core/src/modules/chore/chore.controller.ts#L143-L149)
- **Giải thích thuật toán / Kỹ thuật chính**:
  - **Auth Guard & CurrentUser**: API sử dụng `@CurrentUser()` để lấy thông tin `user.id` (kidId) và `user.familyId`, đảm bảo Bé chỉ nộp được nhiệm vụ trong đúng gia đình của mình.
- **Luồng gọi (Call Flow)**:
  1. Kid Client gửi request `PUT /api/v1/chores/:id/submit` kèm payload `SubmitChoreDto` (chứa `proofImageUrl` nếu có).
  2. `ChoreController` xác thực JWT và gọi xuống `ChoreService.submitChore()`.

## 2. Kiểm tra Trạng thái, Yêu cầu Minh chứng & Chấm điểm AI (AI Review Fallback)

- **Tên tính năng / Tên hàm xử lý chính**: Xử lý logic nghiệp vụ nộp bài làm việc nhà và tích hợp AI. Hàm xử lý là `submitChore` trong Service.
- **Vị trí file**: [chore.service.ts: L202-L372](../../../apps/nestjs-core/src/modules/chore/chore.service.ts#L202-L372)
- **Giải thích thuật toán / Kỹ thuật chính**:
  - **Duyệt thủ công bắt buộc (Mandatory Manual Verification)**: Khi nhiệm vụ không yêu cầu ảnh chứng minh (`requireProof = false`), hệ thống **không tự động duyệt (Auto-approve)** mà lập tức chuyển trạng thái sang `WAITING_APPROVAL` để Phụ huynh kiểm tra thủ công. Điều này bảo vệ phụ huynh khỏi việc việc nhà bị duyệt tự động mà không thể giám sát.
  - **Làm sạch thông tin phản hồi (Clean Resubmission)**: Trong mọi trường hợp Bé nộp hoặc nộp lại bài, hệ thống đặt `parentFeedback = null` để xóa bỏ lời nhận xét hoặc từ chối ở lần nộp trước đó.
  - **AI Review & Resilient Fallback**: Nếu `aiReview = true`, NestJS gọi gRPC sang Python AI Service (`fastapi-ai`). Nếu AI trả về điểm tin cậy `confidence < 0.8` hoặc service lỗi/timeout, hệ thống dùng khối `try-catch` chuyển tự động sang trạng thái `WAITING_APPROVAL` và ghi log cảnh báo thay vì làm ngắt quãng trải nghiệm của bé.
  - **Real-time Dual-Emit (Đồng bộ thời gian thực hai chiều)**: Sử dụng `this.eventsGateway.emitToFamily(familyId, 'chore_submitted', payload)` phát sự kiện vào phòng gia đình. Payload chứa đầy đủ thông tin `kidName` và thông điệp động `message` (ví dụ: _"Bé vừa hoàn thành việc... và cần Phụ huynh kiểm tra duyệt!"_) để Frontend tự động hiển thị thông báo tức thì trên cả giao diện Phụ huynh và Bé mà không cần reload trang.
- **Luồng gọi (Call Flow)**:
  1. `ChoreService.submitChore()` truy vấn nhiệm vụ `AssignedChore` theo `id`, `familyId` và `kidId`.
  2. Kiểm tra trạng thái hiện tại: chỉ cho phép nộp khi ở trạng thái `PENDING` hoặc `REJECTED`.
  3. Lấy tên hiển thị của bé (`kidName`) từ cơ sở dữ liệu để tạo thông điệp thông báo.
  4. Nếu `requireProof = true`:
     - Kiểm tra sự tồn tại của `proofImageUrl`.
     - Nếu `aiReview = true`: gọi sang Python AI, xử lý 3 nhánh kết quả (Đạt -> auto approve; Không đạt -> `REJECTED`; Không chắc chắn/Lỗi -> `WAITING_APPROVAL`).
     - Nếu `aiReview = false`: cập nhật trạng thái `WAITING_APPROVAL` và `parentFeedback = null`.
  5. Nếu `requireProof = false`:
     - Cập nhật trực tiếp trạng thái `WAITING_APPROVAL` và `parentFeedback = null`.
  6. Phát sự kiện Socket `chore_submitted` vào phòng `familyId` và đẩy hàng đợi thông báo Push Notification (`CHORE_WAITING_APPROVAL`) cho Phụ huynh.

## Thư viện sử dụng (NPM Packages)

- **`@prisma/client`**: Đóng vai trò là ORM cốt lõi của toàn bộ dự án. Cung cấp API tương tác với CSDL PostgreSQL cực kỳ an toàn về kiểu dữ liệu (Type-Safe). Được thiết kế riêng để tận dụng cơ chế Giao dịch (Transaction - ACID) của DB, giúp rollback toàn bộ quá trình nếu xảy ra lỗi giữa chừng. Tích hợp sẵn Connection Pooling tối ưu kết nối.
