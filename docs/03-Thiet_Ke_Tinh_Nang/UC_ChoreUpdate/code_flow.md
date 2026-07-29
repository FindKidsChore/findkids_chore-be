# Giải thích Luồng Code: Chỉnh Sửa Nhiệm Vụ (UC_ChoreUpdate)

Tài liệu này giải thích chi tiết luồng mã nguồn xử lý tính năng Chỉnh sửa thông tin Nhiệm vụ do Phụ huynh thực hiện.

## 1. Chỉnh Sửa Nhiệm Vụ (Chore Update)

- **Tên tính năng / Tên hàm xử lý chính**: Chỉnh sửa thông tin nhiệm vụ của trẻ. Hàm xử lý chính là `updateChore`.
- **Vị trí file**: [chore.service.ts: L430-L475](../../../apps/nestjs-core/src/modules/chore/chore.service.ts#L430-L475)
- **Giải thích thuật toán / Kỹ thuật**:
  - **Cập nhật linh hoạt (Dynamic Partial Update)**: Cho phép cập nhật từng thuộc tính tùy chọn (`title`, `description`, `kidId`, `starsReward`, `dueDate`, `timeOfDay`, `alarmTime`, `requireProof`, `aiReview`, `imageUrl`, `repeatSchedule`).
  - **Xử lý Null Safety với Prisma**: Sử dụng `Prisma.DbNull` khi `repeatSchedule` bị rỗng.
- **Luồng gọi (Call Flow)**:
  1. Phụ huynh gửi request `PATCH /api/v1/chores/:id` kèm theo JWT Token và `UpdateChoreDto`.
  2. `ChoreController.updateChore()` ([chore.controller.ts: L160-L172](../../../apps/nestjs-core/src/modules/chore/chore.controller.ts#L160-L172)) tiếp nhận request và gọi `ChoreService.updateChore()`.
  3. Kiểm tra quyền Phụ huynh và sự tồn tại của nhiệm vụ thuộc cùng `familyId`.
  4. Cập nhật bản ghi `AssignedChore` trong CSDL PostgreSQL qua Prisma Client và trả về kết quả.

## Thư viện sử dụng (NPM Packages)

- **`@prisma/client`**: Đóng vai trò là ORM cốt lõi của toàn bộ dự án. Cung cấp API tương tác với CSDL PostgreSQL cực kỳ an toàn về kiểu dữ liệu (Type-Safe). Được thiết kế riêng để tận dụng cơ chế Giao dịch (Transaction - ACID) của DB, giúp rollback toàn bộ quá trình nếu xảy ra lỗi giữa chừng. Tích hợp sẵn Connection Pooling tối ưu kết nối.
