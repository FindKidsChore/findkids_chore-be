# Cơ Sở Lý Thuyết: Event-Driven Architecture (In-Process vs Out-of-Process)

Trong quá trình xây dựng các ứng dụng lớn theo nguyên tắc Clean Architecture và Modular Monolith, các Module cần được thiết kế độc lập (Decoupled) để không dính líu trực tiếp đến nhau (tránh Circular Dependency). Việc này thường được giải quyết bằng **Event-Driven Architecture (Kiến trúc Hướng Sự kiện)**.

Tuy nhiên, câu hỏi lớn thường được đặt ra là: _"Khi nào dùng Node.js EventEmitter (In-Process), và khi nào dùng Kafka/RabbitMQ (Out-of-Process)?"_

---

## 1. Node.js EventEmitter (In-Process Communication)

Trong dự án này (điển hình là NestJS với thư viện `@nestjs/event-emitter`), chúng ta sử dụng In-Process Event Emitter cho các tác vụ giao tiếp **Nội bộ** trong cùng một khối Backend (Monolith).

### Đặc điểm:

- **Chạy trên bộ nhớ (RAM):** Việc phát (Emit) và nhận (Listen) sự kiện xảy ra trực tiếp trong Event Loop của Node.js.
- **Tốc độ phản hồi cực nhanh (Zero Latency):** Gần như không có độ trễ mạng (Network Latency) hay tốn thời gian phân tích cú pháp (Serialization/Deserialization).
- **Tính đồng bộ về UX (Instant UX):** Phù hợp với các thao tác đòi hỏi kết quả tức thì.

### Usecase áp dụng trong dự án:

- Luồng tạo tài khoản: Khi `AuthService` đăng ký xong, nó phát tín hiệu `family.created`. Ngay lập tức (Instant), `ChatService` hứng sự kiện và gọi DynamoDB tạo Group Chat.
- **Tại sao không dùng Kafka ở đây?** Nếu Bố/Mẹ vừa đăng ký xong, màn hình sẽ lập tức chuyển sang giao diện Chat. Nếu dùng Kafka (độ trễ Eventual Consistency), Group Chat có thể chưa kịp tạo xong lúc giao diện tải lên, dẫn đến lỗi UX nghiêm trọng (màn hình trắng). Hơn nữa, gọi Kafka để giao tiếp nội bộ trong cùng một NestJS Server giống như "gọi điện thoại bàn cho người ngồi ngay bên cạnh" – cực kỳ lãng phí tài nguyên!

---

## 2. Message Brokers như Kafka, RabbitMQ, BullMQ (Out-of-Process Communication)

Message Brokers là các hệ thống chạy trên một Server/Container riêng biệt. Chúng sinh ra để làm "Bưu điện" truyền tải thông điệp.

### Đặc điểm:

- **Tách biệt hoàn toàn (Distributed):** Truyền tin giữa các hệ thống viết bằng các ngôn ngữ khác nhau (VD: Node.js và Python).
- **Đảm bảo không mất tin (Persistence):** Nếu Server nhận bị sập, thông điệp vẫn nằm chờ ở Bưu điện (Kafka/RabbitMQ) cho đến khi Server online trở lại.
- **Tốn kém Tài nguyên (Overhead):** Cần cấu hình cụm máy chủ (Cluster/Zookeeper) tốn nhiều RAM. Sinh ra độ trễ (Network Hop).

### Usecase áp dụng trong dự án (BullMQ & gRPC):

- Dự án không sử dụng Kafka vì tính cồng kềnh, mà thay vào đó sử dụng **BullMQ (dựa trên Redis)** cho các tác vụ nền nặng (Background Jobs) như: Gửi Email hàng loạt, Quét hạn chót (Deadline) của Việc nhà.
- Dự án sử dụng **gRPC (HTTP/2)** để gọi AI Service (Python FastAPI) phân tích nội dung nhạy cảm, nhằm tối ưu tốc độ nhanh nhất có thể.

## 3. Tóm lại (Quy tắc Chọn lựa)

1. **Giao tiếp Nội bộ (Cùng 1 máy chủ NestJS):** BẮT BUỘC dùng `@nestjs/event-emitter` để đạt tốc độ tối đa, tiết kiệm Server.
2. **Giao tiếp Dịch vụ nền (Background Jobs chậm, nặng):** Dùng `BullMQ` (Redis).
3. **Giao tiếp Liên Server tốc độ cao (Microservices):** Dùng `gRPC` (giao tiếp đồng bộ) hoặc `Kafka/RabbitMQ` (giao tiếp bất đồng bộ, nhưng cân nhắc chi phí vận hành).
