# CƠ CHẾ: AI MODERATION & INTENT EXTRACTION

## 1. Vấn đề (The Problem)

Trong một ứng dụng dành cho Trẻ em (FindKids), tính an toàn luôn phải đặt lên hàng đầu. Các tin nhắn và hình ảnh được trao đổi trong hệ thống Chat cần phải được kiểm duyệt theo thời gian thực (Real-time).
Tuy nhiên, nếu chèn một mô hình học máy (Machine Learning) nặng nề trực tiếp vào Backend NestJS (Vốn dùng kiến trúc Event-loop đơn luồng của NodeJS) thì sẽ làm chặn (block) toàn bộ hệ thống, khiến các tính năng API khác bị treo.

## 2. Cơ chế Giải quyết (The Mechanism)

Hệ thống áp dụng kiến trúc **Microservices** thông qua giao thức **gRPC** để tách biệt hoàn toàn công việc AI nặng nhọc ra khỏi Backend chính.

### 2.1 Luồng Kiểm duyệt Văn bản (Text Moderation - Bất đồng bộ với BullMQ)

Hệ thống sử dụng chiến lược **Post-Moderation** (Kiểm duyệt sau) kết hợp **Optimistic UI** (Hiển thị lạc quan) để đảm bảo trải nghiệm Chat luôn mượt mà (Zero-latency) ngay cả khi mô hình AI bị chậm hoặc bảo trì.

1. Khi có người gửi tin nhắn, NestJS lưu ngay tin nhắn gốc vào DynamoDB và lập tức Broadcast (Phát sóng) cho mọi người trong phòng đọc. Người gửi không hề cảm thấy độ trễ.
2. Đồng thời, NestJS ném nội dung tin nhắn vào hàng đợi **BullMQ** (`moderation_queue`).
3. Một Worker chạy ngầm sẽ nhặt tin nhắn từ hàng đợi, mở kết nối gRPC đẩy đoạn Text sang Microservice `fastapi-ai` (Python).
4. FastAPI chạy mô hình (có thể là NLP hoặc LLM nặng) để dò tìm từ ngữ thô tục.
5. Nếu phát hiện từ xấu (`isSafe: false`), Worker sẽ thực hiện **Hành động bồi thường (Compensating Action)**:
   - Cập nhật lại bản ghi trong DynamoDB, đổi nội dung thành `***`.
   - Bắn một sự kiện `message_redacted` qua Socket.io & Redis Pub/Sub.
   - Ứng dụng Mobile nhận được sự kiện này sẽ lập tức che mờ/đổi text đoạn tin nhắn đó trên màn hình của tất cả mọi người.

> [!IMPORTANT]
> **Biện luận Kiến trúc: Tại sao chọn Post-Moderation thay vì Pre-Moderation?**
> Mặc dù Pre-Moderation (Chặn trước khi gửi) an toàn hơn, nhưng Post-Moderation mang lại khả năng mở rộng (Scalability) vô hạn. Nếu trong tương lai dự án tích hợp các AI tạo sinh (như Gemini/ChatGPT) mất tới 2-3 giây để xử lý, thì hệ thống Chat vẫn không bị "treo". BullMQ còn giúp hệ thống chịu tải (Rate Limiting) cực tốt khi có hàng ngàn tin nhắn gửi cùng lúc. Trẻ em có thể thấy từ xấu trong 1-2 giây, nhưng hệ thống luôn hoạt động ổn định và sẽ "dọn dẹp" ngay sau đó.

### 2.2 Luồng Trích xuất Ý định Giao việc (Task Intent Extraction)

Để tăng cường Gamification, hệ thống cần hiểu phụ huynh đang muốn giao việc gì:

1. Cũng thông qua kết nối gRPC, mỗi khi phụ huynh chat một câu (VD: "Nay con nhớ rửa bát nhé"), `fastapi-ai` sẽ phân tích cú pháp (Intent Extraction).
2. Nếu AI nhận diện được đây là một câu Mệnh lệnh/Nhờ vả, nó sẽ trích xuất ra 2 tham số: `Action` (Rửa bát) và `SuggestedStars` (Đề xuất tặng 5 sao).
3. Kết quả này được NestJS gửi riêng (Emit event) cho giao diện của Phụ huynh dưới dạng một gợi ý "Tạo nhanh nhiệm vụ: Rửa bát (5 sao)". Phụ huynh chỉ cần 1 chạm là tạo xong.

## 3. Lợi ích Đạt được

- **Bảo vệ luồng chính (Non-blocking)**: Node.js (NestJS) tiếp tục xử lý mượt mà hàng ngàn connection Socket.io khác trong khi chờ Python xử lý AI.
- **Tốc độ gRPC**: Khác với HTTP/REST tốn thời gian bắt tay (handshake) và parse JSON, gRPC mã hóa dữ liệu thành binary (Protobuf), giúp giao tiếp giữa NestJS và FastAPI gần như tức thì, không làm tăng độ trễ của trải nghiệm nhắn tin.
