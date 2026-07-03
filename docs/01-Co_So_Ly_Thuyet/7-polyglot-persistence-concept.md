# CONCEPT: ĐA CƠ SỞ DỮ LIỆU (POLYGLOT PERSISTENCE)

## 1. Polyglot Persistence là gì?

Trong quá khứ, các hệ thống thường chỉ sử dụng một loại cơ sở dữ liệu duy nhất (thường là CSDL Quan hệ - RDBMS như MySQL, SQL Server, PostgreSQL) để lưu trữ mọi thứ. Điều này được gọi là kiến trúc "One-size-fits-all" (Một kích cỡ vừa cho mọi người).

Tuy nhiên, với sự bùng nổ của Big Data và Microservices, người ta nhận ra rằng **không có một cơ sở dữ liệu nào là hoàn hảo cho mọi bài toán**.
**Polyglot Persistence** (Lưu trữ Đa ngôn ngữ / Đa CSDL) là tư tưởng thiết kế hệ thống sử dụng nhiều loại Cơ sở dữ liệu khác nhau trong cùng một ứng dụng, tùy thuộc vào đặc tính và cấu trúc của từng loại dữ liệu.

## 2. Tại sao dự án FINDKIDS CHORE áp dụng Polyglot Persistence?

Dự án của chúng ta áp dụng sự kết hợp giữa **PostgreSQL** và **MongoDB**.

### PostgreSQL (Relational Database)

- **Nhiệm vụ:** Quản lý User, Family, Nhiệm vụ (Chore), và Giao dịch tiền tệ (Ledger).
- **Tại sao?** Đây là những dữ liệu cốt lõi, yêu cầu tính toàn vẹn cực cao (ACID). Một đồng tiền (Sao) bị trừ đi phải đảm bảo số dư là chính xác tuyệt đối. Các bảng này có mối quan hệ Khóa ngoại (PK-FK) chặt chẽ với nhau. Nếu một Phụ huynh bị xóa, các nhiệm vụ liên quan cũng phải được kiểm soát nghiêm ngặt. PostgreSQL làm cực kỳ tốt việc này thông qua Transaction và Khóa bi quan (Pessimistic Locking).

### MongoDB (NoSQL Document Database)

- **Nhiệm vụ:** Quản lý Log của AI (Hình ảnh, điểm số bounding box), Tin nhắn Chat (Socket.io), Bảng tin nội bộ (Feed).
- **Tại sao?**
  - _Lượng dữ liệu khổng lồ (High Volume):_ Cứ mỗi bức ảnh trẻ chụp sẽ sinh ra vô vàn Log phân tích của AI. Nếu tống hết vào PostgreSQL, bảng sẽ nhanh chóng bị phình to (Billions of rows), làm chậm các câu query lấy thông tin User.
  - _Cấu trúc không cố định (Schema-less):_ JSON trả về từ YOLOv8 có thể thay đổi tùy thuộc vào model được nâng cấp. MongoDB lưu trữ dưới dạng Document (BSON) nên rất linh hoạt, không cần chạy Migration (`ALTER TABLE`) mỗi khi AI team trả thêm một trường dữ liệu mới (Ví dụ: Trả thêm trường `emotionScore`).

## 3. Lợi ích mang lại

- **Tối ưu hóa hiệu năng (Performance Optimization):** Tách bạch được I/O. Các truy vấn tính toán tiền tệ không bị ảnh hưởng bởi các truy vấn ghi log liên tục của AI.
- **Khả năng mở rộng (Scalability):** MongoDB dễ dàng Scale theo chiều ngang (Sharding) để chứa hàng Terabyte dữ liệu Log, trong khi PostgreSQL có thể được bảo vệ ở một cluster riêng tập trung vào tính an toàn.
