# CHƯƠNG 01: CƠ SỞ LÝ THUYẾT & CÔNG NGHỆ NỀN TẢNG (THEORETICAL FOUNDATION)

Thư mục này tổng hợp các bài báo cáo, phân tích cơ sở lý thuyết và kiến trúc nền tảng được ứng dụng trong hệ thống **FindKids Chore**. Đây là nguồn tư liệu lý thuyết nền tảng phục vụ cho Chương 1 của Khóa luận/Báo cáo kỹ thuật.

## Danh sách các tài liệu Cơ sở Lý thuyết:

1. **[1-gRPC-Protos-concept.md](./1-gRPC-Protos-concept.md)**
   - **Chủ đề:** Giao thức giao tiếp hiệu năng cao gRPC & Protocol Buffers (HTTP/2).
   - **Ứng dụng:** Kết nối nội bộ độ trễ thấp (<100ms) giữa Core NestJS và AI FastAPI.

2. **[2-firebase-fcm-concept.md](./2-firebase-fcm-concept.md)**
   - **Chủ đề:** Cơ chế đẩy thông báo thời gian thực qua Firebase Cloud Messaging (FCM).
   - **Ứng dụng:** Đồng bộ Push Notification tới ứng dụng di động của Phụ huynh và Trẻ.

3. **[3-bullmq-concept.md](./3-bullmq-concept.md)**
   - **Chủ đề:** Hàng đợi tin nhắn (Message Queue) & lập lịch xử lý tác vụ ngầm với BullMQ và Redis.
   - **Ứng dụng:** Xử lý bất đồng bộ email OTP, thông báo tự động và thống kê báo cáo định kỳ.

4. **[4-grpc-microservices-concept.md](./4-grpc-microservices-concept.md)**
   - **Chủ đề:** Kiến trúc Microservices phân tán (Distributed Microservices Architecture).
   - **Ứng dụng:** Phân tách rõ ràng giữa API Gateway (I/O-Bound) và AI Service (CPU/GPU-Bound).

5. **[5-modular-architecture-concept.md](./5-modular-architecture-concept.md)**
   - **Chủ đề:** Kiến trúc Modular Monolith kết hợp Microservices trên nền tảng Turborepo.
   - **Ứng dụng:** Cấu hình đa ngôn ngữ (TypeScript Node.js & Python) trong cùng một Monorepo.

6. **[6-ai-vision-yolo-concept.md](./6-ai-vision-yolo-concept.md)**
   - **Chủ đề:** Nhận diện thị giác máy tính (Computer Vision) với mô hình YOLOv8 & NLP Sentiment Analysis.
   - **Ứng dụng:** Chấm điểm tự động minh chứng việc nhà và phân tích cảm xúc trò chuyện gia đình.

7. **[7-polyglot-persistence-concept.md](./7-polyglot-persistence-concept.md)**
   - **Chủ đề:** Kiến trúc Đa cơ sở dữ liệu (Polyglot Persistence).
   - **Ứng dụng:** Phân quyền lưu trữ ACID cho PostgreSQL (Prisma), dữ liệu phi cấu trúc cho MongoDB (Mongoose/Beanie) và cache thời gian thực cho Redis.

8. **[8-socket-io-realtime-concept.md](./8-socket-io-realtime-concept.md)**
   - **Chủ đề:** Giao tiếp thời gian thực với WebSockets & Socket.io Adapter.
   - **Ứng dụng:** Phát sự kiện (Dual-Emit) đồng bộ trạng thái việc nhà và chat trực tuyến gia đình.
