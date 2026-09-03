# CƠ CHẾ: CHUYỂN HÓA GIÁ TRỊ ẢO THÀNH THỰC BẰNG STATE LIFECYCLE

## 1. Bài toán đặt ra (The Problem)

Gamification (Trò chơi hóa) trong các ứng dụng giáo dục thường sử dụng Điểm hoặc Sao ảo để khích lệ trẻ em. Khi trẻ tích đủ sao, chúng sẽ vào "Cửa hàng" (Shop) để đổi quà.

Sẽ rất dễ dàng nếu quà tặng là **Đồ ảo (Virtual Items)** như: Áo choàng cho Avatar, vinh danh trên Bảng xếp hạng. Khi đó, hệ thống chỉ cần trừ sao và thêm vật phẩm vào kho đồ (Inventory), trẻ lập tức nhận được giá trị tức thời (Instant Gratification).

Nhưng vấn đề sẽ phát sinh khi quà tặng là **Đồ thật (Real Rewards)** do phụ huynh tự thiết lập: _Đi ăn kem, mua Lego, đi xem phim_.

- Nếu trẻ bấm "Mua", sao bị trừ đi ngay lập tức. Nhưng trẻ sẽ không lập tức được đi ăn kem vì lúc đó có thể bố mẹ đang bận đi làm.
- Cảm giác "bị trừ tiền nhưng không nhận được hàng" sẽ tạo ra sự đứt gãy về mặt tâm lý và động lực của trẻ. Thêm vào đó, nếu sau đó bố mẹ quên luôn việc dẫn bé đi ăn kem, trẻ sẽ mất niềm tin vào hệ thống.

## 2. Giải pháp: State Lifecycle Management (Quản lý Vòng đời Trạng thái)

Thay vì xử lý giao dịch đổi quà thực tế như một giao dịch Mua - Bán một chạm, chúng ta cần xử lý nó như một luồng **Voucher / Đặt cọc**.

Cơ chế này được giải quyết thông qua việc tái sử dụng bảng `Inventory` (Túi đồ) kết hợp với một cờ trạng thái `isConsumed` (Đã sử dụng hay chưa).

### Vòng đời của phần thưởng thực tế:

1. **Giai đoạn Mua (Minting a Voucher):**
   - Trẻ vào Shop bấm đổi quà "Đi ăn kem".
   - Hệ thống thực hiện một _ACID Transaction_: Trừ sao của trẻ $\rightarrow$ Tạo ra một bản ghi trong bảng `Inventory` chứa quà này, đánh dấu `isConsumed = false`.
   - Lúc này, món quà nằm chễm chệ trong túi đồ của trẻ như một tấm "Vé Đi Ăn Kem". Trẻ có thể mở túi đồ ra ngắm tấm vé này mỗi ngày.

2. **Giai đoạn Chờ (Pending Delivery):**
   - Tấm vé nằm trong Inventory đóng vai trò là một lời nhắc nhở đối với cả trẻ và phụ huynh.
   - Ứng dụng sẽ sinh ra thông báo (Notification) nhắc phụ huynh: _"Bé đã đổi vé đi ăn kem, cuối tuần bố mẹ sắp xếp thời gian nhé!"_

3. **Giai đoạn Tiêu thụ (Consuming the Voucher):**
   - Đến Chủ Nhật, bố mẹ dẫn trẻ đi ăn kem thật.
   - Bố mẹ truy cập vào app, tìm tấm vé đó và bấm nút **"Đã trao quà"**.
   - API `PATCH /inventory/:id/consume` được gọi. Hệ thống chuyển đổi cờ `isConsumed = true`. Lúc này, tấm vé đóng lại và nằm gọn trong tab "Lịch sử nhận thưởng".

## 3. Điểm nhấn Kiến trúc

### Khả năng chống gian lận (Anti-cheat)

Chỉ có Role = `PARENT` mới có quyền gọi API `consumeReward`. Trẻ em (Role = `KID`) dù có bấm vào tấm vé cũng không thể tự đổi trạng thái. Điều này ngăn chặn việc trẻ vô tình ấn nhầm làm mất vé, hoặc cố tình "tự biên tự diễn" để xóa dấu vết.

### Không cần bảng Ledger dư thừa

Một số thiết kế hệ thống sẽ tạo thêm bảng `RewardLedger` hoặc `Order` để theo dõi các giao dịch này. Tuy nhiên, bằng cách xem món quà như một vật phẩm tồn tại trong Túi đồ (`Inventory`) với trạng thái vòng đời, chúng ta đã tối giản hóa đáng kể sơ đồ cơ sở dữ liệu (Database Schema), giảm thiểu số lượng bảng cần `JOIN` khi truy vấn mà vẫn mô phỏng chính xác nghiệp vụ thực tế ngoài đời.
