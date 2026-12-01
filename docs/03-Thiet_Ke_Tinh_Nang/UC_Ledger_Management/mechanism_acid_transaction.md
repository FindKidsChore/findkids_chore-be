# CƠ CHẾ: ACID TRANSACTION & PESSIMISTIC LOCKING TRONG SỔ CÁI (LEDGER)

## 1. Vấn đề (The Problem)

Chức năng Quản lý Sổ cái (Ledger Management) là nơi dòng tiền ảo (Star Balance) của Trẻ em được cộng và trừ.
Nếu Phụ huynh sử dụng tính năng "Trừ sao" (Deduct Stars) của Bé, Backend cần thực hiện 2 thao tác ghi vào Database:

1. Cập nhật lại số dư `starBalance` của Bé trong bảng `User`.
2. Tạo ra một bản ghi lịch sử `Transaction` để lưu lại vết (Audit).

Nếu thao tác (1) thành công, nhưng thao tác (2) bị lỗi mạng không lưu được, hệ thống sẽ rơi vào trạng thái Bất đồng bộ dữ liệu (Data Inconsistency). Tiền thì bị trừ nhưng không có lịch sử chứng minh vì sao bị trừ.

Bên cạnh đó, nếu có 2 Phụ huynh cùng bấm nút "Trừ sao" cùng một thời điểm (Race Condition), hệ thống có thể đọc sai số dư hiện tại của bé và trừ tiền sai.

## 2. Cơ chế Giải quyết (The Mechanism)

Để giải quyết bài toán cốt lõi của hệ thống Tài chính - Kế toán, Backend áp dụng 2 cơ chế: **Database Transaction (Chuẩn ACID)** và **Pessimistic Locking**.

### 2.1 Đảm bảo tính Toàn vẹn (ACID Transaction)

Toàn bộ logic trừ sao và lưu lịch sử được gói gọn trong một khối `$transaction` của Prisma.

```typescript
await this.prisma.$transaction(async (tx) => {
  // 1. Cập nhật số dư User
  // 2. Tạo Transaction Log
});
```

- **Atomicity (Tính nguyên tử)**: Nếu việc tạo Transaction Log thất bại, thao tác cập nhật số dư User trước đó cũng sẽ tự động bị hủy bỏ (Rollback). Giữ cho Database không bao giờ bị dính dữ liệu "rác" một nửa.

### 2.2 Đảm bảo tính Nhất quán (Pessimistic Locking)

Để chống lại việc 2 yêu cầu thay đổi số dư xảy ra cùng lúc (Race Condition), hệ thống sử dụng cơ chế Khóa Bi quan (Pessimistic Locking).
Trong PostgreSQL, tính năng này được kích hoạt thông qua câu lệnh SQL thô: `SELECT ... FOR UPDATE`.
Khi Phụ huynh A gọi API trừ sao, dòng dữ liệu của Bé trong bảng `User` sẽ bị "Khóa vật lý". Nếu Phụ huynh B cũng gọi API cùng lúc đó, tiến trình của B sẽ bị "Đóng băng" và phải đứng chờ cho đến khi Phụ huynh A xử lý xong và nhả khóa ra.

## 3. Lợi ích Đạt được

- Triệt tiêu 100% tình trạng sai lệch số dư. Trải nghiệm người dùng được đảm bảo ở mức độ tin cậy tuyệt đối giống như các hệ thống Ngân hàng (Banking) thực thụ.
