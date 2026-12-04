# Giải thích Luồng Code: Tính năng Quản lý Sổ Cái & Điều chỉnh Số dư Sao (UC_Ledger_Management)

Tài liệu này giải thích cách hệ thống quản lý lịch sử sao (Sổ cái - Ledger), bao gồm xem lịch sử phân trang và phụ huynh điều chỉnh điểm thủ công hoặc làm mới dữ liệu.

## 1. Tính năng Xem Lịch sử Giao dịch (Transaction History)

- **Hàm xử lý chính**: `getHistory`
- **Vị trí file**: [ledger.service.ts](../../../apps/nestjs-core/src/modules/ledger/ledger.service.ts)
- **Giải thích**:
  - API `GET /ledger/history/:childId` lọc theo gia đình, bé và `type` trước khi phân trang. Hai truy vấn danh sách và tổng số bản ghi dùng cùng điều kiện.
  - **Tất cả bản ghi** bỏ tham số `type`. `CHORES` lấy `EARN` có `referenceId`. `REWARDS` lấy `SPEND`. `MANUAL` lấy `EARN` hoặc `PENALTY` có `referenceId` rỗng, gồm cả giao dịch đặt lại số dư.
  - Kết quả gồm `data` và `meta` với `total`, `page`, `limit`, `totalPages`. Sắp xếp giảm dần theo thời gian tạo và ID để ổn định khi các giao dịch có cùng thời điểm.
  - Hệ thống sử dụng `Promise.all` kết hợp `findMany` và `count` của Prisma để lấy cả danh sách dữ liệu lẫn tổng số lượng bản ghi song song, giúp tối ưu thời gian phản hồi.
  - Cần phải ép kiểu (Cast) `Number(page)` và `Number(limit)` trước khi truyền vào Prisma để tránh lỗi `PrismaClientValidationError` khi tham số URL mặc định là String.

## 2. Tính năng Điều chỉnh Số dư Thủ công (Manual Transaction)

- **Hàm xử lý chính**: `createManualTransaction`
- **Vị trí file**: [ledger.service.ts](../../../apps/nestjs-core/src/modules/ledger/ledger.service.ts)
- **Giải thích**:
  - Phụ huynh có thể gọi `POST /ledger/manual-transaction` để cộng (`EARN`) hoặc trừ (`PENALTY`) sao thủ công cho bé.
  - Điều chỉnh thủ công cập nhật `User.starBalance` và ghi bản ghi `Transaction` trong cùng giao dịch Prisma. Khi trừ sao, service đọc và kiểm tra số dư trước khi cập nhật.
  - Nếu là giao dịch thủ công, `referenceId` trong bảng `Transaction` sẽ được để trống (null).

## 3. Tính năng Đặt lại và Xóa Lịch sử (Reset & Clear)

- **Hàm xử lý chính**: `resetBalance` và `clearHistory`
- **Vị trí file**: [ledger.service.ts](../../../apps/nestjs-core/src/modules/ledger/ledger.service.ts)
- **Giải thích**:
  - Phụ huynh có quyền ép số dư sao của bé về 0 thông qua `resetBalance`. Khi đó hệ thống sẽ ghi 1 bản ghi `PENALTY` trừ đi số dư hiện tại của bé.
  - Chức năng `clearHistory` sử dụng `this.prisma.transaction.deleteMany(...)` để xóa toàn bộ bản ghi lịch sử của bé, giúp phụ huynh bắt đầu lại quy trình quản lý.
