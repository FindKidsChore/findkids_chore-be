# Báo cáo Chuyên sâu: Hệ thống Chat Gia đình (DynamoDB & LiveKit)

## 1. Mở đầu

Tính năng Nhắn tin (Chat) và Gọi Video (Call) là trung tâm kết nối của ứng dụng FindKids Chore, giúp cha mẹ và con cái có không gian riêng tư, an toàn để trò chuyện, giao việc nhà và chia sẻ hình ảnh minh chứng. Khác với các hệ thống CRUD thông thường, module Chat đối mặt với ba thách thức lớn:

- Tốc độ đọc/ghi phải đạt chuẩn Real-time (dưới 10ms).
- Khả năng mở rộng vô tận do tin nhắn gia đình là kỷ niệm, không bao giờ bị xóa.
- Băng thông khổng lồ nếu tự xử lý truyền tải Video Call.

## 2. Giải quyết bài toán Dữ liệu bằng DynamoDB Single-Table Design

Thay vì sử dụng PostgreSQL hay MongoDB theo cấu trúc nhiều bảng (Multi-Table), dự án áp dụng **DynamoDB Single-Table Design**.

- Toàn bộ tin nhắn (Messages) và dữ liệu cấu hình phòng chat (Thread Metadata) được gom vào chung 1 bảng duy nhất `FindKids_Chat`.
- Định danh thông qua `PK` (Partition Key) như `THREAD#123` và `SK` (Sort Key) như `MSG#timestamp` hoặc `META#`.
- Việc này giúp hệ thống truy xuất toàn bộ dữ liệu của một cuộc hội thoại chỉ trong ĐÚNG 1 câu lệnh (Zero-Join Query). Nhờ cơ chế băm khóa của DynamoDB, thời gian phản hồi (Time Complexity) luôn là O(1), không bị suy giảm dù dữ liệu phình to lên đến hàng tỷ tin nhắn.

## 3. Quản lý Real-time qua Socket.io & Redis

Toàn bộ logic gửi và nhận tin nhắn được bọc trong `EventsGateway` (Sử dụng WebSockets qua thư viện Socket.io của NestJS).

- Khi người dùng gửi tin nhắn, Server ghi vào DynamoDB rồi Broadcast kết quả cho những thành viên khác trong Room (`FAMILY#id`).
- Để hệ thống có thể mở rộng chạy nhiều bản sao (Horizontal Scaling), Redis Pub/Sub (thông qua Redis Adapter) được sử dụng để đồng bộ hóa tin nhắn giữa các container NestJS khác nhau.

## 4. Giải quyết bài toán Gọi Video bằng LiveKit SFU

WebRTC là công nghệ tuyệt vời cho P2P, nhưng nó thất bại khi số lượng người trong phòng tăng lên (hiệu ứng n-squared bandwidth).
Dự án áp dụng mô hình kiến trúc **SFU (Selective Forwarding Unit)** thông qua mã nguồn mở **LiveKit**.

- Backend NestJS đóng vai trò là Trạm Cấp Phép (Auth Server). Khi có người muốn gọi, Backend sẽ gọi `livekit-server-sdk` tạo ra Access Token (JWT).
- Mobile App cầm Token này kết nối trực tiếp đến Server LiveKit SFU (Có thể host riêng biệt trên AWS EC2 hoặc LiveKit Cloud).
- Phương pháp này giúp tách biệt hoàn toàn tải trọng Media rườm rà ra khỏi Backend REST API, bảo vệ NestJS khỏi tình trạng quá tải CPU.

## 5. Tích hợp AI (FastAPI-AI) bảo vệ Trẻ em

Module Chat không đứng độc lập mà giao tiếp liên tục với `fastapi-ai` qua giao thức gRPC siêu tốc:

- **Kiểm duyệt nội dung (Moderation)**: Bất kỳ tin nhắn nào được gửi đều qua AI check từ ngữ thô tục hoặc ảnh khiêu dâm (NSFW) trước khi hiển thị cho bé.
- **Tự động nhận diện ý định giao việc**: AI đọc tin nhắn của Phụ huynh, nếu phát hiện câu lệnh như "Lau nhà đi con", nó sẽ đề xuất tạo một Chore ngay trong khung chat (Suggest Task Bubble).
- **Nút Khẩn Cấp (SOS Panic Button)**: Tính năng bypass mọi chế độ "Giờ giới nghiêm" để gửi cảnh báo và vị trí Live Location của bé cho cha mẹ.
