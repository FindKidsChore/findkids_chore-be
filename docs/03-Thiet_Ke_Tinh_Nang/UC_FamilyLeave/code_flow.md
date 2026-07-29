# Code Flow: Rời Gia đình (Family Leave Flow)

Tài liệu này giải thích chi tiết luồng xử lý khi Phụ huynh chủ động rời khỏi gia đình hiện tại.

## 1. Rời Gia đình & Chuyển giao dữ liệu (Parent Leave)

- **Tên tính năng / Tên hàm xử lý chính**: Phụ huynh rời khỏi gia đình. Hàm xử lý là `leaveFamily`.
- **Vị trí file**: [family.service.ts: L125-L204](../../../apps/nestjs-core/src/modules/family/family.service.ts#L125-L204)
- **Giải thích thuật toán / Kỹ thuật khó**:
  - **Ủy quyền dữ liệu thay vì Xóa (Data Delegation)**: Nếu còn Phụ huynh khác trong nhà, để bảo toàn lịch sử kiếm sao của Trẻ, hệ thống tự động quét và chuyển đổi `parentId` của các Chore sang cho Phụ huynh còn lại.
  - **Transaction Database**: Quá trình cập nhật hàng loạt Chore và cập nhật Parent được gom vào một `Prisma.$transaction` để đảm bảo tính toàn vẹn (ACID). Nếu có bất kỳ lỗi nào, toàn bộ quá trình sẽ bị rollback.
  - **Xử lý nếu là Phụ huynh duy nhất**: Nếu gia đình chỉ còn 1 phụ huynh, hệ thống sẽ tiến hành xóa toàn bộ gia đình.
  - **Giữ lại tài khoản User**: Sau khi xử lý xong, thay vì xóa hoàn toàn User, hệ thống chỉ cập nhật `familyId = null`, cho phép Phụ huynh có thể tham gia gia đình khác trong tương lai.
- **Luồng gọi (Call Flow)**:
  1. Phụ huynh gọi API `POST /api/v1/family/leave`.
  2. `FamilyController` lấy `parentId` từ JWT, gọi `FamilyService.leaveFamily()`.
  3. Query tìm Phụ huynh còn lại (`otherParent`) trong cùng `familyId`.
  4. Mở Transaction DB:
     - **Nếu không còn phụ huynh nào khác**: Xóa Family khỏi database (`family.delete`). Cập nhật `familyId = null` cho Parent hiện tại.
     - **Nếu còn phụ huynh khác**:
       - Xóa các Chore đang ở trạng thái `PENDING` hoặc `REJECTED` do Phụ huynh này tạo (Chưa có giá trị lịch sử).
       - Đổi chủ (`parentId = otherParent.id`) cho các Chore `WAITING_APPROVAL` (Chờ duyệt).
       - Đổi chủ (`parentId = otherParent.id`) cho các Chore `APPROVED` (Đã duyệt) để bảo vệ lịch sử kiếm sao của trẻ.
       - Đổi chủ (`parentId = otherParent.id`) cho các lịch lặp (Repeat Schedule).
       - Cập nhật `familyId = null` cho Parent hiện tại.
  5. Trả về thông báo thành công.

## Thư viện sử dụng (NPM Packages)

- **`@prisma/client`**: Đóng vai trò là ORM cốt lõi của toàn bộ dự án. Cung cấp API tương tác với CSDL PostgreSQL cực kỳ an toàn về kiểu dữ liệu (Type-Safe). Được thiết kế riêng để tận dụng cơ chế Giao dịch (Transaction - ACID) của DB, giúp rollback toàn bộ quá trình nếu xảy ra lỗi giữa chừng. Tích hợp sẵn Connection Pooling tối ưu kết nối.
