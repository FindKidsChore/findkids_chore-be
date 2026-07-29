# Giải thích Luồng Code: Tính năng Chuyển sao (UC_Transfer)

Tài liệu này giúp bạn ôn tập để trả lời Hội đồng Bảo vệ khi bị hỏi về Deadlock trong CSDL.

## 1. Tính năng Chuyển sao (Ledger)

- **Tên tính năng / Tên hàm xử lý chính**: Tính năng chuyển sao giữa các tài khoản. Hàm xử lý chính là `transferStars`.
- **Vị trí file**: [ledger.service.ts: L191-L215](../../../apps/nestjs-core/src/modules/ledger/ledger.service.ts#L191-L215)
- **Giải thích thuật toán / Kỹ thuật khó**:
  - **Tránh Deadlock bằng cách sắp xếp (Sorting ID)**: Nếu A chuyển cho B và B chuyển cho A cùng một phần ngàn giây, dễ sinh ra Deadlock. Việc sắp xếp mảng ID (sort) trước khi gọi lệnh `SELECT ... FOR UPDATE` đảm bảo cả 2 luồng đều khóa theo cùng một thứ tự, triệt tiêu hoàn toàn Deadlock.
- **Luồng gọi (Call Flow)**:
  1. User gọi API `POST /ledger/transfer`. `LedgerController` tiếp nhận và gọi `LedgerService.transferStars()`.
  2. Kiểm tra logic cơ bản: số lượng > 0, không tự chuyển cho mình.
  3. Bắt đầu Transaction.
  4. Sắp xếp 2 ID để chống Deadlock.
  5. Khóa dữ liệu theo thứ tự đã sắp xếp.
  6. Cập nhật số dư (A trừ tiền, B cộng tiền).
  7. Ghi log `Transaction` cho cả A và B.
  8. Hoàn tất Transaction.

## Thư viện sử dụng (NPM Packages)

- **`@prisma/client`**: Đóng vai trò là ORM cốt lõi của toàn bộ dự án. Cung cấp API tương tác với CSDL PostgreSQL cực kỳ an toàn về kiểu dữ liệu (Type-Safe). Được thiết kế riêng để tận dụng cơ chế Giao dịch (Transaction - ACID) của DB, giúp rollback toàn bộ quá trình nếu xảy ra lỗi giữa chừng. Tích hợp sẵn Connection Pooling tối ưu kết nối.
