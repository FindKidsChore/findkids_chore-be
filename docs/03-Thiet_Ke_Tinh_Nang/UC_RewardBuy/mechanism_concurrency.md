# CƠ CHẾ: ĐỒNG BỘ HÓA TRANH CHẤP (RACE CONDITION) TRONG GIAO DỊCH SAO

## 1. Bài toán đặt ra (The Problem: Double-Spending)

Hệ thống Điểm thưởng/Sao (Star Balance) hoạt động hệt như một tài khoản ngân hàng ảo.

Giả sử bé A Tâm có đúng **500 Sao** trong tài khoản. Bé vào Cửa hàng, thấy mô hình Đồ chơi Lego giá **500 Sao**.
Vì mạng lag hoặc do bé tò mò, bé lấy 2 ngón tay ấn liên tục (spam) 2 lần vào nút "Mua" trong cùng 1 phần nghìn giây.

Điều gì sẽ xảy ra ở phía Backend nếu code được viết một cách ngây thơ (Naive Approach)?

1. **Thread 1 (Cú bấm thứ nhất):** Đọc DB thấy số dư = 500. Kiểm tra (500 >= 500) -> Hợp lệ.
2. **Thread 2 (Cú bấm thứ hai):** Cũng đọc DB tại cùng một thời điểm đó (tích tắc), thấy số dư vẫn = 500 (vì Thread 1 chưa kịp trừ tiền). Kiểm tra (500 >= 500) -> Hợp lệ.
3. **Thread 1 tiến hành trừ tiền:** 500 - 500 = 0 Sao. Thêm 1 Lego vào Túi đồ.
4. **Thread 2 tiến hành trừ tiền:** 0 - 500 = -500 Sao. Thêm món Lego thứ 2 vào Túi đồ.

**Kết quả:** Tài khoản của bé bị âm tiền (-500), và bé nhận được tận 2 món đồ chơi dù chỉ có đủ tiền mua 1 món. Đây là lỗi **Race Condition (Tranh chấp dữ liệu)** kinh điển, hay còn gọi là **Double-Spending (Chi tiêu kép)**.

## 2. Giải pháp: Pessimistic Locking với ACID Transaction

Để giải quyết bài toán này, chúng ta không thể chỉ dựa vào logic code của Node.js (vì Node.js chạy bất đồng bộ). Chúng ta phải đẩy trách nhiệm khóa dữ liệu xuống tận lõi của Cơ sở dữ liệu (Database-level Locking).

Cơ chế được sử dụng ở đây là **Pessimistic Locking (Khóa bi quan)**. Ý tưởng là: _"Tôi bi quan cho rằng chắc chắn sẽ có thằng khác tranh giành dữ liệu này với tôi, nên tôi sẽ khóa cửa phòng lại cho đến khi tôi làm xong"._

### Cách Prisma xử lý (Mã giả SQL đằng sau):

Khi Thread 1 bắt đầu giao dịch Mua:

```sql
BEGIN TRANSACTION;

-- Lệnh này nói với PostgreSQL: "Lấy số dư ra, và KHÓA CỨNG dòng dữ liệu của bé A Tâm lại"
SELECT starBalance FROM User WHERE id = 'A_TAM' FOR UPDATE;
```

Lúc này, nếu Thread 2 lao tới đòi lấy số dư của bé A Tâm, PostgreSQL sẽ chặn Thread 2 lại bắt đứng ngoài cửa chờ (Block). Thread 2 chỉ được phép đọc số dư khi Thread 1 đã thực hiện xong toàn bộ các bước tiếp theo:

```sql
-- Thread 1 tiếp tục...
UPDATE User SET starBalance = starBalance - 500 WHERE id = 'A_TAM';
INSERT INTO Inventory (itemId, userId) VALUES ('Lego_ID', 'A_TAM');
COMMIT; -- Mở khóa!
```

Ngay khi Thread 1 `COMMIT` và mở khóa, Thread 2 mới được bế vào. Nhưng lúc này, khi Thread 2 đọc số dư, nó sẽ thấy số dư = 0. Do đó, logic kiểm tra (0 >= 500) của Thread 2 sẽ thất bại, và Thread 2 bị văng ra báo lỗi _"Không đủ sao"_. Bé A Tâm không thể mua được món thứ 2.

## 3. Điểm nhấn Kiến trúc (Architecture Highlights)

- **Toàn vẹn dữ liệu (Data Integrity):** Với kiến trúc Cửa hàng (Shop), đây là thuật toán BẮT BUỘC phải có để ngăn chặn rủi ro thâm hụt tài sản ảo của ứng dụng, tránh làm lũng đoạn nền kinh tế (Economy) của Game.
- **Trade-off (Sự đánh đổi):** Pessimistic Locking đảm bảo an toàn tuyệt đối, nhưng sẽ làm chậm hệ thống đi một chút vì các Request phải xếp hàng chờ nhau (Lock contention). Tuy nhiên, vì việc "Mua đồ" không xảy ra với tần suất hàng nghìn lần mỗi giây như việc "Xem Cửa hàng", nên sự đánh đổi này là hoàn toàn xứng đáng.
