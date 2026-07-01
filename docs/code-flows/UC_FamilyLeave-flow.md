# Code Flow: Rời Gia đình (Family Leave Flow)

Tài liệu này giải thích chi tiết luồng xử lý khi Phụ huynh chủ động rời khỏi gia đình hiện tại.

## 1. Rời Gia đình & Chuyển giao dữ liệu (Parent Leave)

- **Tên tính năng / Tên hàm xử lý chính**: Phụ huynh rời khỏi gia đình. Hàm xử lý là `leaveFamily`.
- **Vị trí file**: [family.service.ts: L125-L204](../../apps/nestjs-core/src/modules/family/family.service.ts#L125-L204)
- **Giải thích thuật toán / Kỹ thuật khó**:
  - **Ủy quyền dữ liệu thay vì Xóa (Data Delegation)**: Để bảo toàn lịch sử kiếm sao của Trẻ, thay vì xóa hoàn toàn các công việc (Chores) do người phụ huynh này tạo ra, hệ thống tự động quét và chuyển đổi `parentId` của các Chore đó sang cho Phụ huynh còn lại trong nhà.
  - **Transaction Database**: Quá trình cập nhật hàng loạt Chore và xóa Parent được gom vào một `Prisma.$transaction` để đảm bảo tính toàn vẹn (ACID). Nếu có bất kỳ lỗi nào, toàn bộ quá trình sẽ bị rollback.
  - **Chặn nếu là Phụ huynh duy nhất**: Nếu gia đình chỉ còn 1 phụ huynh, hệ thống sẽ ném lỗi từ chối rời (yêu cầu xóa gia đình thay vì rời).
- **Luồng gọi (Call Flow)**:
  1. Phụ huynh gọi API `POST /api/v1/family/leave`.
  2. `FamilyController` lấy `parentId` từ JWT, gọi `FamilyService.leaveFamily()`.
  3. Query tìm Phụ huynh còn lại (`otherParent`) trong cùng `familyId`. Ném lỗi nếu không có ai.
  4. Mở Transaction DB:
     - Xóa các Chore đang ở trạng thái `PENDING` hoặc `REJECTED` do Phụ huynh này tạo (Chưa có giá trị lịch sử).
     - Đổi chủ (`parentId = otherParent.id`) cho các Chore `WAITING_APPROVAL` (Chờ duyệt).
     - Đổi chủ (`parentId = otherParent.id`) cho các Chore `APPROVED` (Đã duyệt) để bảo vệ lịch sử kiếm sao của trẻ.
     - Đổi chủ (`parentId = otherParent.id`) cho các lịch lặp (Repeat Schedule).
     - Xóa tài khoản của Phụ huynh này (`User.delete`), kích hoạt xóa các dữ liệu liên quan khác qua `onDelete: Cascade`.
  5. Trả về thông báo thành công.
