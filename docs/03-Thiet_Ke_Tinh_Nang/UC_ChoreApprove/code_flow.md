# Luồng Code: Duyệt việc nhà & Hàng đợi phê duyệt (UC_ApproveChore)

Tài liệu này giải thích chi tiết luồng gọi mã nguồn duyệt công việc.

## Xác nhận trực tiếp và duyệt minh chứng

| Trạng thái                | Thao tác                                                | Dữ liệu gửi tới `PUT /api/v1/chores/:id/review`                                |
| ------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `PENDING` hoặc `REJECTED` | Phụ huynh xác nhận đã hoàn thành                        | `status: APPROVED`, `confirmCompletion: true`, `targetDate` theo ngày đang xem |
| `WAITING_APPROVAL`        | Phụ huynh xem minh chứng rồi duyệt hoặc yêu cầu làm lại | `status: APPROVED` hoặc `REJECTED`, kèm `parentFeedback` khi cần               |

API yêu cầu vai trò phụ huynh và kiểm tra nhiệm vụ theo gia đình và người giao. Luồng xác nhận trực tiếp dùng `reviewSource: PARENT`, giữ số lượt AI và cho phép xác nhận khi bé chưa nộp ảnh. Với mẫu lặp, Core lấy hoặc tạo đúng lượt của `targetDate` dưới khóa PostgreSQL dùng chung với worker. Xác nhận trực tiếp áp dụng đến ngày hiện tại.

Khi duyệt thành công, cập nhật nhiệm vụ, số dư sao và bản ghi Ledger `EARN` trong cùng giao dịch. Yêu cầu xác nhận trực tiếp gửi lại sau khi lượt đã duyệt trả kết quả hiện có. Nếu trạng thái đổi đồng thời, API có thể trả `409` để ứng dụng tải lại. Minh chứng của bé được xem trong luồng duyệt bài đã nộp. [ChoreService](../../../apps/nestjs-core/src/modules/chore/chore.service.ts)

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
