# KỸ NĂNG BACKEND & MICROSERVICES (NESTJS & FASTAPI SKILLS)

Tài liệu này là System Prompt phụ trợ cho AI khi thao tác với hệ thống Backend phân tán (Distributed Microservices) của dự án FindKids Chore.

## 1. Cấu trúc Microservices

- Tuyệt đối không viết code nguyên khối (Monolithic). Mọi luồng dữ liệu phải được phân tách rõ ràng:
  - **NestJS:** Chuyên xử lý API lõi, Sổ cái sao (Ledger), Quản lý người dùng, Socket.io.
  - **FastAPI (Python):** Chuyên biệt cho AI (YOLO để chấm điểm hình ảnh Việc nhà, NLP để phân tích cảm xúc chat).
- Khi hai Service này cần nói chuyện với nhau, **BẮT BUỘC dùng gRPC (HTTP/2)** để đảm bảo độ trễ < 100ms. Không dùng REST API thông thường cho giao tiếp nội bộ.

## 2. Polyglot Persistence (Đa Cơ Sở Dữ Liệu)

AI phải nhận thức rõ bảng nào nằm ở Database nào để viết Query cho đúng:

- **PostgreSQL:** Nơi lưu trữ dữ liệu cần tính toàn vẹn (ACID). Bắt buộc sử dụng `Prisma ORM` cho mọi truy vấn. Nếu động tới `Users`, `Ledger` (Tiền/Sao), `Tasks` (Nhiệm vụ), bắt buộc phải dùng Transaction SQL.
- **MongoDB:** Nơi chứa dữ liệu rác/mạng xã hội. Nếu tạo API cho `Bảng tin Locket`, `Bình luận`, `Tin nhắn Chat`, bắt buộc dùng Mongoose/MongoDB.
- **Redis:** Bắt buộc dùng làm Session Cache, làm `Redis Adapter` cho Socket.io và làm nền tảng Message Broker cho **BullMQ**. Tuyệt đối dùng `@nestjs/bullmq` để xử lý các tác vụ ngầm (Push Notifications, Email OTP) thay vì Kafka hay RabbitMQ. Giao diện theo dõi (Tracking) tác vụ ngầm bắt buộc sử dụng **Bull-Board** được cấu hình tại đường dẫn `/api/queues`.

## 3. Quy tắc Lập trình (NestJS Conventions)

- Dùng TypeScript 100% cho NestJS.
- Bắt buộc tuân thủ mô hình Dependency Injection (Modules -> Controllers -> Services).
- Mọi API Endpoint phải có Swagger Decorators (`@ApiOkResponse`, `@ApiTags`) để tự động sinh tài liệu.
- Mọi dữ liệu truyền vào (DTO) phải được kiểm tra tính hợp lệ bằng `Zod` Schema (import từ `packages/ts-types`) kết hợp với `nestjs-zod`. Tuyệt đối không dùng `class-validator`.
