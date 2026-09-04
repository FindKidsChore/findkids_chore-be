# CƠ CHẾ: ĐỒNG BỘ REAL-TIME VỚI REDIS PUB/SUB (SOCKET.IO)

## 1. Vấn đề (The Problem)

Khi hệ thống có ít người dùng, một máy chủ (instance) NestJS có thể gánh được toàn bộ kết nối WebSocket (Socket.io).
Nhưng khi lượng người dùng tăng cao, ứng dụng phải mở rộng chạy trên nhiều máy chủ khác nhau (Horizontal Scaling) qua Docker Swarm hoặc Kubernetes.
**Lỗi xảy ra**: Nếu `Bé (User A)` kết nối vào `Server 1`, còn `Mẹ (User B)` kết nối vào `Server 2`. Khi A gửi tin nhắn, `Server 1` chỉ có thể phát (broadcast) cho những người đang cắm vào `Server 1`, dẫn đến `Mẹ (User B)` không bao giờ nhận được tin nhắn báo mới.

## 2. Cơ chế Giải quyết (The Mechanism)

Để các máy chủ NestJS có thể "nói chuyện" được với nhau, hệ thống bắt buộc phải tích hợp **Redis Pub/Sub** (thông qua `@nestjs/platform-socket.io` và `redis-adapter`).

### Luồng hoạt động (The Flow)

1. **Subscribe (Lắng nghe)**: Khi khởi động, mọi máy chủ NestJS đều kết nối tới cụm Redis và lắng nghe (Subscribe) trên các kênh (Channels) tương ứng với các phòng chat.
2. **Publish (Phát sóng)**: Khi `Bé (User A)` gửi tin nhắn lên `Server 1`, `Server 1` sẽ gọi lệnh Publish đẩy tin nhắn đó vào Redis.
3. **Phân phối (Distribute)**: Redis ngay lập tức chuyển tiếp (Pub/Sub) tin nhắn đó cho `Server 2`.
4. **Broadcast**: `Server 2` nhận được lệnh từ Redis, nó sẽ tự động tìm trong bộ nhớ cục bộ xem có ai thuộc phòng đó không (phát hiện ra `Mẹ (User B)`) và bắn tin nhắn qua WebSocket cho B.

## 3. Lợi ích Đạt được

- **Khả năng mở rộng vô hạn (Infinite Scalability)**: Có thể nhân bản (Scale out) Backend NestJS lên 10, 20 hay 100 máy chủ tùy ý mà hệ thống Chat vẫn hoạt động đồng nhất.
- **Độ trễ cực thấp**: Redis Pub/Sub chạy hoàn toàn trên RAM (In-memory), độ trễ chuyển tiếp giữa các máy chủ gần như bằng 0 (dưới 1ms).
