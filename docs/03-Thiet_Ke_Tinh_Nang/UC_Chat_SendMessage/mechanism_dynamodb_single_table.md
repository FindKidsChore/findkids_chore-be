# CƠ CHẾ: SINGLE-TABLE DESIGN (DYNAMODB)

## 1. Vấn đề (The Problem)

Trong ứng dụng chat thông thường sử dụng RDBMS (như PostgreSQL), ta phải thiết kế 2 bảng riêng biệt:

- Bảng `Threads` (Phòng chat): Chứa ID phòng, tên phòng, người tham gia.
- Bảng `Messages` (Tin nhắn): Chứa nội dung, khóa ngoại (Foreign Key) trỏ về bảng Threads.

Mỗi khi load ứng dụng, để hiển thị danh sách phòng chat kèm theo nội dung tin nhắn mới nhất, Backend phải thực hiện phép **JOIN** hai bảng này lại. Khi bảng Messages phình to lên hàng triệu dòng, phép JOIN kết hợp với việc sắp xếp (ORDER BY time DESC) sẽ làm hệ thống cực kỳ chậm chạp.

## 2. Cơ chế Giải quyết (The Mechanism)

Ứng dụng FindKids áp dụng cơ chế **Single-Table Design** của DynamoDB để gom 2 bảng này thành 1 khối vật lý duy nhất.

### 2.1 Cấu trúc Dữ liệu Gom cụm (Item Collections)

DynamoDB sử dụng `Partition Key (PK)` và `Sort Key (SK)` để định vị dữ liệu.

Ví dụ đoạn chat của Gia đình có ID `123`:

| PK (Partition Key) | SK (Sort Key)       | content             | lastMessage    | senderId  |
| ------------------ | ------------------- | ------------------- | -------------- | --------- |
| THREAD#123         | META#               | _(Trống)_           | "Ăn cơm chưa?" | _(Trống)_ |
| THREAD#123         | MSG#1700000000#msg1 | "Con dọn phòng rồi" | _(Trống)_      | userA     |
| THREAD#123         | MSG#1700000100#msg2 | "Ăn cơm chưa?"      | _(Trống)_      | userB     |

Nhờ thiết kế này, **Thông tin phòng (META)** và **Tin nhắn (MSG)** được lưu chung trên một phân vùng ổ cứng vật lý của AWS (cùng `PK`).

### 2.2 Câu lệnh Truy vấn (Zero-Join Query)

Khi người dùng bấm vào phòng chat, Backend gọi 1 câu Query duy nhất lên DynamoDB:

```javascript
Query(
  KeyConditionExpression: "PK = :pk AND begins_with(SK, :skPrefix)",
  ExpressionAttributeValues: {
    ":pk": "THREAD#123",
    ":skPrefix": "MSG#"
  },
  ScanIndexForward: false, // Sắp xếp giảm dần theo thời gian (Sort Key)
  Limit: 20 // Lấy 20 tin nhắn mới nhất
)
```

## 3. Lợi ích Đạt được

- **Độ trễ O(1)**: Việc tìm kiếm theo PK là cơ chế Hash (Băm). Tốc độ query luôn ở mức 5-10 mili-giây, độc lập hoàn toàn với tổng số dòng trong bảng. Dù ứng dụng có lưu trữ tin nhắn 10 năm không xóa (No TTL), tốc độ không bao giờ bị giảm.
- **Tiết kiệm RCU (Read Capacity Unit)**: AWS tính tiền dựa trên số lần đọc dữ liệu. Việc "nhét" dữ liệu chung một PK giúp hệ thống chỉ tốn 1 lần RCU thay vì đọc từ 2 bảng khác nhau.
