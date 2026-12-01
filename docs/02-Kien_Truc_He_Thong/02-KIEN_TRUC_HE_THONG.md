# 02. Kiến trúc Hệ thống Microservices 🏗️

Hệ thống FindKids Chore không phải là một khối Code khổng lồ (Monolith), mà được chia nhỏ ra thành các dịch vụ siêu nhỏ (Microservices).

## 1. Sơ đồ Kiến trúc

```mermaid
graph TD
    Client[Mobile App / Web]

    subgraph "Core Backend (Node.js)"
        NestJS[NestJS Gateway API]
        Auth[Auth & Ledger]
    end

    subgraph "Background Worker (Node.js)"
        Worker[NestJS Worker App]
    end

    subgraph "AI Microservice (Python)"
        FastAPI[FastAPI AI]
        YOLO[YOLO Vision Model]
        NLP[NLP Text Model]
    end

    subgraph "Databases & Brokers"
        PG[(PostgreSQL)]
        Mongo[(MongoDB)]
        Redis[(Redis Queue)]
        S3[(AWS S3 Storage)]
    end

    %% Giao tiếp Client -> Server
    Client -- "REST API (JSON)" --> NestJS
    Client -- "Direct Upload (Binary)" --> S3

    %% NestJS nội bộ
    NestJS --> Auth
    NestJS -- "Push Job" --> Redis
    Redis -- "Consume Job" --> Worker

    %% Kết nối Databases
    Auth -- "Prisma ORM" --> PG
    Worker -- "Prisma ORM" --> PG
    FastAPI -- "Beanie/Motor" --> Mongo
    NestJS -- "Mongoose" --> Mongo

    %% Giao tiếp Microservices
    NestJS -- "gRPC (Protobuf)" --> FastAPI
    FastAPI -- "Xử lý AI" --> YOLO
    FastAPI --> NLP
```

## 2. Vai trò của từng cụm

### A. NestJS Gateway (`apps/nestjs-core`)

- Là điểm vào duy nhất (Single Entry Point) của hệ thống. Mobile App và Web App chỉ kết nối đến NestJS qua REST API.
- **Nhiệm vụ chính:** Đóng vai trò làm API Gateway, xử lý Xác thực tập trung (Dynamic Asymmetric JWT Auth Guard), Rate Limiting, và chuyển đổi từ HTTP (JSON) sang giao thức **gRPC** để giao tiếp với các Microservices nội bộ.
- Đóng gói các tác vụ nặng (như bắn thông báo, gửi email) thành Job ném vào **BullMQ (Redis)** để giải phóng HTTP Request ngay lập tức.
- **Hệ thống Thông báo Thời gian thực (Real-time Hub):** Tích hợp `EventsGateway` sử dụng WebSocket (Socket.io) theo cơ chế Phát kép (Dual-Emit: gửi vào Room gia đình `familyId` đồng thời phát fallback broadcast).
- **Trải nghiệm Nhiệm vụ (Chore UX Contract):** Cung cấp các REST endpoint chuẩn hóa cho phép truy xuất chi tiết nhiệm vụ ở mọi trạng thái (`PENDING`, `WAITING_APPROVAL`, `APPROVED`, `REJECTED`).

### B. NestJS Background Worker (`apps/nestjs-worker`)

- Ứng dụng chạy hoàn toàn độc lập với API Gateway. Không mở bất kỳ cổng HTTP nào ra Internet.
- **Nhiệm vụ chính:** Hoạt động như một "Công nhân cần mẫn" (Consumer), liên tục đứng chờ ở Redis để lấy các gói hàng (Job) do `nestjs-core` đẩy vào và xử lý ngầm.
- Xử lý các tác vụ tốn thời gian: Gửi Email qua AWS SES, đẩy Push Notification qua Firebase, hoặc tính toán tổng hợp dữ liệu nặng (Analytics).
- Việc tách riêng Worker giúp hệ thống đạt chuẩn Horizontal Scaling: Khi số lượng người dùng tăng đột biến, ta chỉ cần nhân bản (Scale out) Worker lên nhiều máy chủ khác nhau mà không làm ảnh hưởng đến tốc độ phản hồi của API chính.

### C. FastAPI AI (`apps/fastapi-ai`)

- "Núp" hoàn toàn sau lưng NestJS, không tiếp xúc với bên ngoài.
- Nhiệm vụ duy nhất: Phân tích ảnh, phân tích văn bản (Model AI) tốn nhiều tài nguyên CPU/GPU.
- Được viết bằng Python vì Python là "vua" trong mảng AI.

### C. Khối Lưu trữ (Databases & Brokers)

- Thay vì dùng chung 1 cục Database, chúng ta chia ra nhiều loại Database phù hợp với từng mục đích cụ thể (sẽ được giải thích kỹ ở Bài 03).

👉 Chuyển sang đọc tiếp: `03-CO_SO_DU_LIEU.md`
