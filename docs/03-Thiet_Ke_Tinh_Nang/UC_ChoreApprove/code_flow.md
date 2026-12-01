# Luồng Code: Duyệt việc nhà & Hàng đợi phê duyệt (UC_ApproveChore)

Tài liệu này giải thích chi tiết luồng gọi mã nguồn duyệt công việc.

## 1. Duyệt việc nhà & Hàng đợi phê duyệt

- **Tên tính năng / Tên hàm xử lý chính**: Lấy danh sách việc nhà chờ duyệt của gia đình. Hàm xử lý chính là `getFamilyChores`.
- **Vị trí file**: [chore.service.ts: L83-L106](../../../apps/nestjs-core/src/modules/chore/chore.service.ts#L83-L106)
- **Giải thích thuật toán / Kỹ thuật khó**:
  - **Lọc động (Dynamic Filtering)**: API cho phép truyền biến `date` để lọc công việc theo ngày bằng cách tính toán `startOfDay` và `endOfDay`, sau đó query Prisma `gte` và `lte`.
- **Luồng gọi (Call Flow)**:
  1. Client gọi GET `/api/v1/chores/family` thông qua `ChoreController`.
  2. Controller gọi hàm `getFamilyChores` trong `ChoreService`.
  3. Xây dựng mệnh đề `whereClause` dựa trên `familyId` và tham số `date`.
  4. Hàm truy vấn Prisma `AssignedChore` và trả về danh sách.

## Thư viện sử dụng (NPM Packages)

- **`@prisma/client`**: Đóng vai trò là ORM cốt lõi của toàn bộ dự án. Cung cấp API tương tác với CSDL PostgreSQL cực kỳ an toàn về kiểu dữ liệu (Type-Safe). Được thiết kế riêng để tận dụng cơ chế Giao dịch (Transaction - ACID) của DB, giúp rollback toàn bộ quá trình nếu xảy ra lỗi giữa chừng. Tích hợp sẵn Connection Pooling tối ưu kết nối.
