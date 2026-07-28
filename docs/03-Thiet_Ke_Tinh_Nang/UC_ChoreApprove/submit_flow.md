# Code Flow: Quản lý và Nộp Việc nhà (Chore Management Flow)

Tài liệu này giải thích chi tiết luồng xử lý việc tạo, nộp và duyệt Việc nhà (Chore) của hệ thống FINDKIDS CHORE, bao gồm cả cơ chế Database Transaction và phân giải tự động bằng AI (YOLOv8).

## 1. ACID Database Transaction Duyệt Việc

- **Tên tính năng / Tên hàm xử lý chính**: Cập nhật dữ liệu khi Duyệt việc nhà. Hàm xử lý chính là `executeApproveChoreTransaction`.
- **Vị trí file**: [chore.service.ts: L136-L174](../../apps/nestjs-core/src/modules/chore/chore.service.ts#L136-L174)
- **Giải thích thuật toán / Kỹ thuật khó**:
  - **ACID Database Transaction**: Quá trình duyệt một Chore bao gồm 3 bước: (1) Đổi trạng thái Chore thành `APPROVED`, (2) Cộng sao vào `starBalance` của Kid, (3) Ghi nhận log lịch sử vào bảng `Transaction`. Để đảm bảo tính toàn vẹn dữ liệu (nếu lỗi ở bước nào thì toàn bộ bị Rollback), hệ thống bọc cả 3 bước này trong hàm `prisma.$transaction()`.
- **Luồng gọi (Call Flow)**:
  1. `executeApproveChoreTransaction` được gọi.
  2. Bắt đầu phiên `$transaction`.
  3. Cập nhật `AssignedChore` thành `APPROVED`.
  4. Cập nhật `User` tăng `starBalance` và `totalStarsEarned`.
  5. Phát ra sự kiện hệ thống `chore.approved` để module khác cấp Badge.
  6. Hoàn tất (Commit).

## 2. Nộp Việc Nhà và Duyệt bằng AI (AI Review)

- **Tên tính năng / Tên hàm xử lý chính**: Bé nộp bài làm việc nhà. Hàm xử lý là `submitChore`.
- **Vị trí file**: [chore.service.ts: L202-L372](../../../apps/nestjs-core/src/modules/chore/chore.service.ts#L202-L372)
- **Tham chiếu chi tiết**: Xem đầy đủ tại Usecase **[UC_ChoreSubmit](../UC_ChoreSubmit/)**.
- **Giải thích thuật toán / Kỹ thuật khó**:
  - **Mandatory Manual Verification (Bắt buộc kiểm tra thủ công)**: Ngay cả khi nhiệm vụ không yêu cầu ảnh chứng minh (`requireProof = false`), hệ thống **không tự động duyệt (No auto-approve)** mà chuyển sang trạng thái `WAITING_APPROVAL` để Phụ huynh kiểm tra, giúp phụ huynh hoàn toàn kiểm soát chất lượng việc nhà của bé.
  - **Fallback Handling (Xử lý lỗi rủi ro AI)**: Khi gửi ảnh qua gRPC đến FastAPI (AI), nếu AI đánh giá đạt (`isApproved = true` và `confidence >= 0.8`) thì Chore được duyệt tự động. Ngược lại, nếu AI không chắc chắn hoặc service lỗi/timeout, hệ thống dùng khối `try-catch` chuyển về trạng thái `WAITING_APPROVAL`, xóa `parentFeedback` cũ và ghi chú lời nhắc để Phụ huynh duyệt thủ công.
  - **Real-time Dual-Emit**: Đẩy sự kiện `chore_submitted` vào phòng gia đình (`familyId`) với payload bổ sung `kidName` và `message` để cả giao diện Phụ huynh và Bé được đồng bộ ngay tức thì.
- **Luồng gọi (Call Flow)**:
  1. Client gọi API `PUT /api/v1/chores/:id/submit`.
  2. `ChoreController` gọi xuống `ChoreService.submitChore()`.
  3. Nếu chore cấu hình `aiReview = true`, gọi gRPC sang Python AI.
  4. Xử lý kết quả AI: Nếu đạt điểm tin cậy cao -> tự động gọi `executeApproveChoreTransaction()`.
  5. Nếu `requireProof = false`, AI không đạt, hoặc AI lỗi/không chắc chắn -> cập nhật trạng thái `WAITING_APPROVAL` (hoặc `REJECTED` nếu AI từ chối chắc chắn), phát sự kiện Socket và Push Notification.
