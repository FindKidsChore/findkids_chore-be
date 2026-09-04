# Cơ sở Lý thuyết: DynamoDB Single-Table Design

## 1. Giới thiệu DynamoDB

Amazon DynamoDB là một dịch vụ cơ sở dữ liệu NoSQL dạng Key-Value (Khóa-Giá trị) và Document được quản lý hoàn toàn (Fully managed) bởi AWS. Khác với PostgreSQL (RDBMS) hay MongoDB (Document), DynamoDB được thiết kế để mang lại hiệu suất siêu thấp (luôn ở mức mili-giây với một chữ số) ở mọi quy mô (O(1) Time Complexity).

## 2. Khái niệm Single-Table Design (STD)

Trong thiết kế cơ sở dữ liệu quan hệ (Relational DB), chúng ta thường tạo nhiều bảng (Tables) cho mỗi thực thể (VD: bảng `Users`, `Threads`, `Messages`) và kết nối chúng bằng Khóa ngoại (Foreign Keys). Khi truy vấn, ta dùng lệnh `JOIN` để gộp dữ liệu.

Tuy nhiên, với DynamoDB, **Single-Table Design** là best-practice do chính các kỹ sư AWS đề xuất. STD đưa tất cả các thực thể có liên quan vào duy nhất MỘT bảng (Single Table).

### 2.1 Cấu trúc cơ bản

- **Partition Key (PK)**: Khóa phân vùng. Quyết định dữ liệu sẽ được lưu trên Server vật lý nào của AWS (thông qua hàm Hash).
- **Sort Key (SK)**: Khóa sắp xếp. Dùng để phân loại và sắp xếp các dữ liệu có chung một PK.
- **Attributes**: Các trường dữ liệu linh hoạt (vì NoSQL không có Schema cố định).

### 2.2 Cách hoạt động của Zero Joins (Pre-joined Data)

Thay vì dùng lệnh `JOIN` khi đọc dữ liệu, STD "ép" chúng ta phải gộp dữ liệu ngay từ lúc ghi (Write).
Ví dụ trong hệ thống Chat:

- Để lấy danh sách tin nhắn và cấu hình của đoạn chat, ta gom chúng vào chung một `PK`.
- `PK = THREAD#123`, `SK = META#` (Chứa tên phòng, số tin chưa đọc).
- `PK = THREAD#123`, `SK = MSG#2026-09-04` (Chứa nội dung tin nhắn).

Khi Client cần hiển thị phòng chat, Backend chỉ cần một câu lệnh Query cực kỳ rẻ: Lấy toàn bộ items có `PK = THREAD#123`. DynamoDB sẽ trả về cả thông tin phòng và tất cả tin nhắn trong đúng 1 lần quét mạng (Network trip) mà không cần JOIN.

## 3. Tại sao chọn Single-Table Design cho Ứng dụng Nhắn tin?

1. **Tốc độ vĩnh viễn không đổi**: DynamoDB tìm kiếm dựa trên Hashing của PK, nên việc bảng có 1 nghìn tin nhắn hay 10 tỷ tin nhắn không làm thay đổi tốc độ truy vấn (luôn dưới 10ms). PostgreSQL với hàng tỷ dòng sẽ gặp vấn đề suy giảm hiệu năng do B-Tree Index quá lớn.
2. **Loại bỏ Bottleneck Connection Pool**: Ứng dụng nhắn tin Real-time đòi hỏi ghi (Write) dữ liệu liên tục từ hàng nghìn kết nối Socket. DynamoDB giao tiếp qua HTTP/API phi trạng thái, tránh được tình trạng cạn kiệt Connection Pool của Database quan hệ.
3. **Tiết kiệm chi phí**: Nhờ lấy toàn bộ dữ liệu trong 1 lệnh (Zero Joins), lượng RCU (Read Capacity Units) tiêu thụ trên AWS giảm thiểu tối đa.
