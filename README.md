# FindKids Chore - Backend Repository

Chào mừng bạn đến với Repository Backend của dự án **FindKids Chore**. Hệ thống được thiết kế theo kiến trúc Microservices và được quản lý tập trung dưới dạng Monorepo bằng **Turborepo**.

## 🏗 Kiến trúc Hệ thống (Architecture)

Dự án áp dụng mô hình **Polyglot Persistence** (Chia để trị cơ sở dữ liệu) và giao tiếp nội bộ qua **gRPC**. Bao gồm 3 services chính:

1. **`nestjs-core` (Node.js / TypeScript)**:
   - Đóng vai trò là Gateway & Core API giao tiếp với Client (Mobile/Web) thông qua REST API (Swagger).
   - Đảm nhiệm xử lý: Xác thực (Auth), Quản lý người dùng, Ledger (Giao dịch/Phần thưởng), Socket.io (Realtime) và Điều phối Job (BullMQ).
   - Cơ sở dữ liệu: **PostgreSQL** (thông qua Prisma ORM) và **MongoDB** (thông qua Mongoose).

2. **`nestjs-worker` (Node.js / TypeScript)**:
   - Microservice chạy ngầm (Background Worker) độc lập đóng vai trò xử lý các tác vụ nặng (Asynchronous Background Jobs).
   - Chịu trách nhiệm chính: Gửi Email OTP (Resend) và Push Notifications (Firebase FCM).
   - Kiến trúc tách rời hoàn toàn giúp API Core không bị nghẽn (bottleneck) khi gọi các API mạng chậm chạp.

3. **`fastapi-ai` (Python)**:
   - Microservice chuyên biệt xử lý các tác vụ AI / Machine Learning.
   - Phân tích hình ảnh (YOLO), Nhận diện công việc nhà và Xử lý ngôn ngữ tự nhiên (NLP).
   - Cơ sở dữ liệu: Dùng chung **MongoDB** với Core (lưu trữ Dữ liệu phi cấu trúc, Logs, AI Results, Tin nhắn Chat, Feeds).

```mermaid
graph TD
    Client([Client App: Mobile/Web]) -->|REST API / WebSockets| NestJS

    subgraph Microservices
        NestJS[NestJS Core API<br/>Auth, Ledger, Logic]
        FastAPI[FastAPI AI Engine<br/>YOLOv8 Vision]
        Worker[NestJS Worker<br/>Background Jobs]
    end

    NestJS <-->|gRPC Protocol<br/>High Speed Binary| FastAPI
    NestJS -->|Job Enqueue| BullMQ[BullMQ Queue]
    NestJS <-->|Cache, Sessions & Keys| Redis[(Redis Database)]
    BullMQ <-->|Store Jobs| Redis
    BullMQ -->|Process Job| Worker

    subgraph Persistence Layer
        NestJS --> Postgres[(PostgreSQL<br/>Relational Data)]
        NestJS --> Mongo[(MongoDB<br/>Unstructured Data)]
        FastAPI --> Mongo
    end

    subgraph External Services
        Worker -->|Push Notification| FCM[Firebase Cloud Messaging]
        Worker -->|Email OTP| Resend[Resend API]
        Client -->|Direct Upload/Download| AWS[AWS S3 & CloudFront]
    end
```

## 🚀 Tính năng nổi bật đã triển khai

- **Hệ thống Authentication linh hoạt**:
  - Đăng nhập bằng Email/Password cho phụ huynh.
  - Tích hợp **Google Login**.
  - Mã Code 6 số (Code Login) dành cho cả Phụ huynh và Trẻ em (có hiệu lực trong 24h), giúp đăng nhập vào app dễ dàng mà không cần nhớ mật khẩu phức tạp.
  - Cơ chế Sliding Session tự động gia hạn Token (Stateless, loại bỏ Refresh Token).
  - Gửi mã OTP xác thực qua Email bằng dịch vụ **Resend**.
- **Hệ thống Thông báo Trung tâm (Centralized Notifications - Worker Microservice)**:
  - Áp dụng kiến trúc Microservice tách rời (`nestjs-worker`) cùng cơ chế Asynchronous Queue bằng **BullMQ + Redis** để đảm bảo API Server không bị "đứng hình" (Non-blocking) khi gọi các API mạng chậm chạp.
  - Tích hợp **Firebase Admin SDK** (Modular) để gửi Push Notification theo thời gian thực (Real-time).
  - Tích hợp cơ chế **Exponential Backoff** tự động thử lại (Retry) khi Google hoặc Resend bị lỗi mạng, đảm bảo không rớt tin nhắn (Zero Data Loss).
- **Hệ thống Lưu trữ & Phân phối File Tốc độ cao (AWS S3 + CloudFront)**:
  - Áp dụng kiến trúc Direct Upload qua **Presigned URLs**, giúp Client đẩy thẳng file binary lên AWS S3 mà không đi qua Server NestJS, giúp tiết kiệm triệt để băng thông và CPU.
  - Phân phối hình ảnh, video với tốc độ siêu tốc thông qua mạng lưới CDN toàn cầu của **AWS CloudFront**.
- **Hệ thống Cửa Hàng & Sổ cái Đổi thưởng (Shop & Ledger System)**:
  - Module `Shop`: API quản lý kho phần thưởng (Reward) với các mẫu Blueprint và quy trình kiểm duyệt chặt chẽ (State Machine).
  - Module `Ledger`: Áp dụng cơ chế **Pessimistic Locking** (`SELECT ... FOR UPDATE`) và DB Transactions xử lý luồng cộng/trừ điểm (Sao) an toàn tuyệt đối theo chuẩn kế toán (ACID).
- **Hệ thống Nhắn tin Gia đình & Gọi điện (Chat/Call Module - Đang triển khai)**:
  - Xây dựng luồng nhắn tin Real-time tốc độ cao bằng **DynamoDB (Single-Table Design)** kết hợp Socket.io và Redis.
  - Tích hợp SFU mã nguồn mở **LiveKit** để gọi điện Audio/Video P2P giữa các thành viên.
  - Đưa hàng loạt Trí tuệ Nhân tạo (AI) vào ứng dụng: Lọc ảnh/từ ngữ nhạy cảm (NSFW), AI Chatbot (Trợ lý Cú mèo), Tính năng Auto-Extract nhiệm vụ từ tin nhắn và Nút SOS Khẩn cấp.
- **Kiến trúc Microservices Vận hành (Core Architecture)**:
  - Tích hợp **BullMQ + Redis** để xử lý hàng đợi (Background Jobs).
  - Giám sát tiến trình trực quan với **Bull-Board** UI tại `http://localhost:3000/api/queues`.
  - Tích hợp **Mongoose (MongoDB)** phân chia dữ liệu phi cấu trúc song song cùng Postgres.
  - Sẵn sàng module kết nối **gRPC Client** (`@findkids/grpc-protos`).
- **Tài liệu API (Swagger) & Validation (Zod)**:
  - Tự động sinh tài liệu API siêu chuẩn xác từ Zod schema (thông qua `nestjs-zod`).
  - Giao diện tài liệu trực quan tại `http://localhost:3000/api/docs`.

## 📂 Cấu trúc thư mục (Monorepo)

```text
.
├── apps/
│   ├── nestjs-core/         # Core API Service (NestJS)
│   ├── nestjs-worker/       # Background Task Worker (NestJS)
│   └── fastapi-ai/          # AI Service (FastAPI)
├── packages/
│   ├── ts-types/            # Nơi chia sẻ các Zod Schemas và Types chung cho toàn bộ dự án
│   └── grpc-protos/         # Chứa các file .proto định nghĩa giao thức gRPC nội bộ
├── scripts/                 # Các script hỗ trợ CI/CD và Deploy bằng Docker
├── docker-compose.yml       # Cấu hình Docker chung
└── turbo.json               # Cấu hình Turborepo
```

## 🛠 Hướng dẫn chạy dự án (Development)

### Yêu cầu môi trường

- Node.js (>= 22)
- npm (>= 10)
- Python (>= 3.10)
- Docker & Docker Compose (cho Database)

### 1. Cài đặt các gói phụ thuộc

Tại thư mục gốc của dự án, chạy lệnh cài đặt thư viện cho Node.js:

```bash
npm install
```

Tiếp theo, chạy lệnh setup để tự động tạo môi trường ảo (Virtual Environment) và cài đặt thư viện cho các service Python (FastAPI/AI):

```bash
npx turbo run setup
```

### 2. Khởi chạy Database

Sử dụng Docker để chạy PostgreSQL và các services phụ thuộc (như Redis/MongoDB):

```bash
npm run docker:dev
```

### 3. Khởi chạy Services ở chế độ Dev

Sử dụng Turbo để chạy toàn bộ các services cùng lúc:

```bash
npx turbo run dev
```

Hoặc nếu chỉ muốn chạy riêng `nestjs-core`:

```bash
cd apps/nestjs-core
npm run start:dev
```

Sau khi khởi động thành công, bạn có thể truy cập **Swagger UI** tại: 👉 `http://localhost:3000/api/docs`
