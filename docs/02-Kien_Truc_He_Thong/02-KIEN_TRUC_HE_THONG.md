# 02. Kiến trúc Hệ thống Microservices 🏗️

Hệ thống FindKids Chore không phải là một khối Code khổng lồ (Monolith), mà được chia nhỏ ra thành các dịch vụ siêu nhỏ (Microservices).

## 1. Sơ đồ Kiến trúc

```mermaid
graph TD
    Client[Mobile App / Web]

    subgraph "Core Backend (Node.js)"
        NestJS[NestJS Gateway]
        Auth[Auth & Ledger]
        BullMQ[BullMQ Job Scheduler]
    end

    subgraph "AI Microservice (Python)"
        FastAPI[FastAPI AI]
        YOLO[YOLO Vision Model]
        NLP[NLP Text Model]
    end

    subgraph "Databases & Brokers"
        PG[(PostgreSQL)]
        Mongo[(MongoDB)]
        Redis[(Redis)]
    end

    %% Giao tiếp Client -> Server
    Client -- "REST API (JSON)" --> NestJS

    %% NestJS nội bộ
    NestJS --> Auth
    NestJS --> BullMQ

    %% Kết nối Databases
    Auth -- "Prisma ORM" --> PG
    FastAPI -- "Beanie/Motor" --> Mongo
    NestJS -- "Mongoose" --> Mongo
    BullMQ -- "Message Queue" --> Redis

    %% Giao tiếp Microservices
    NestJS -- "gRPC (Protobuf)" --> FastAPI
    FastAPI -- "Xử lý AI" --> YOLO
    FastAPI --> NLP
```

## 2. Vai trò của từng cụm

### A. NestJS Gateway (`apps/nestjs-core`)

- Là điểm vào duy nhất (Single Entry Point) của hệ thống. Mobile App và Web App chỉ kết nối đến NestJS qua REST API.
- **Nhiệm vụ chính:** Đóng vai trò làm API Gateway, xử lý Xác thực tập trung (Dynamic Asymmetric JWT Auth Guard, Sliding Session kết hợp Redis lưu Public Key), Rate Limiting, và chuyển đổi từ HTTP (JSON) sang giao thức **gRPC** để giao tiếp với các Microservices nội bộ.
- Đóng gói các tác vụ nặng (như bắn thông báo) thành Job ném vào **BullMQ (Redis)** để xử lý ngầm, giúp phản hồi nhanh cho người dùng.
- **Hệ thống Thông báo Thời gian thực (Real-time Hub):** Tích hợp `EventsGateway` sử dụng WebSocket (Socket.io) theo cơ chế Phát kép (Dual-Emit: gửi vào Room gia đình `familyId` đồng thời phát fallback broadcast) và kết hợp hàng đợi Push Notification từ BullMQ (`NotificationService.queuePush`) để đảm bảo thiết bị di động (Mobile App) luôn nhận thông báo tức thì 100%.
- **Chuẩn hóa Giao tiếp API & Trải nghiệm Nhiệm vụ (Chore/Task UX Contract):** Cung cấp các REST endpoint chuẩn hóa (`GET /chores/:id`, `GET /tasks/:id`) cho phép truy xuất chi tiết nhiệm vụ ở mọi trạng thái (`PENDING`, `WAITING_APPROVAL`, `APPROVED`, `REJECTED`). Đặc biệt với Phụ huynh bên màn hình "Nhiệm vụ" (tab "Nhiệm vụ"), luồng UX/UI được định hướng ưu tiên hiển thị màn hình Xem chi tiết nhiệm vụ trước khi cho phép chuyển sang chỉnh sửa (Edit), tránh việc mở trực tiếp form Edit gây gián đoạn trải nghiệm tra cứu.

### B. FastAPI AI (`apps/fastapi-ai`)

- "Núp" hoàn toàn sau lưng NestJS, không tiếp xúc với bên ngoài.
- Nhiệm vụ duy nhất: Phân tích ảnh, phân tích văn bản (Model AI) tốn nhiều tài nguyên CPU/GPU.
- Được viết bằng Python vì Python là "vua" trong mảng AI.

### C. Khối Lưu trữ (Databases & Brokers)

- Thay vì dùng chung 1 cục Database, chúng ta chia ra nhiều loại Database phù hợp với từng mục đích cụ thể (sẽ được giải thích kỹ ở Bài 03).

👉 Chuyển sang đọc tiếp: `03-CO_SO_DU_LIEU.md`
