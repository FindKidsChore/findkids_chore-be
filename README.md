# FindKids Chore - Backend Repository

Chào mừng bạn đến với Repository Backend của dự án **FindKids Chore**. Hệ thống được thiết kế theo kiến trúc Microservices và được quản lý tập trung dưới dạng Monorepo bằng **Turborepo**.

## 🏗 Kiến trúc Hệ thống (Architecture)

Dự án áp dụng mô hình **Polyglot Persistence** (Chia để trị cơ sở dữ liệu) và giao tiếp nội bộ qua **gRPC**. Bao gồm 2 services chính:

1. **`nestjs-core` (Node.js / TypeScript)**:
   - Đóng vai trò là Gateway & Core API giao tiếp với Client (Mobile/Web) thông qua REST API (Swagger).
   - Đảm nhiệm xử lý: Xác thực (Auth), Quản lý người dùng, Ledger (Giao dịch/Phần thưởng) và Socket.io (Realtime).
   - Cơ sở dữ liệu: **PostgreSQL** (thông qua Prisma ORM).

2. **`fastapi-ai` (Python)**:
   - Microservice chuyên biệt xử lý các tác vụ AI / Machine Learning.
   - Đảm nhiệm xử lý: Phân tích hình ảnh (YOLO), Nhận diện công việc nhà và Xử lý ngôn ngữ tự nhiên (NLP).
   - Cơ sở dữ liệu: **MongoDB** (thông qua Beanie/Mongoose) dùng để lưu trữ dữ liệu phi cấu trúc (Vector, Logs, AI Results).

## 🚀 Tính năng nổi bật đã triển khai

- **Hệ thống Authentication linh hoạt**:
  - Đăng nhập bằng Email/Password cho phụ huynh.
  - Tích hợp **Google Login**.
  - **Mã Code 6 số (Code Login)** dành riêng cho trẻ em (có hiệu lực trong 24h), giúp các bé dễ dàng sử dụng app mà không cần nhớ mật khẩu phức tạp.
  - Cơ chế **Sliding Session** tự động gia hạn Token.
- **Tài liệu API (Swagger) & Validation (Zod)**:
  - Tự động sinh tài liệu API siêu chuẩn xác từ Zod schema (thông qua `nestjs-zod`).
  - Giao diện tài liệu trực quan tại `http://localhost:3000/api/docs`.

## 📂 Cấu trúc thư mục (Monorepo)

```text
.
├── .agents/                 # 🤖 CHÚ Ý: Chứa toàn bộ Quy tắc, Hướng dẫn & Workflows bắt buộc dành cho AI Assistants
├── apps/
│   ├── nestjs-core/         # Core API Service (NestJS)
│   └── fastapi-ai/          # AI Service (FastAPI)
├── packages/
│   ├── ts-types/            # Nơi chia sẻ các Zod Schemas và Types chung cho toàn bộ dự án
│   └── grpc-protos/         # (Dự kiến) Chứa các file .proto định nghĩa giao thức gRPC
├── scripts/                 # Các script hỗ trợ CI/CD và Deploy bằng Docker
├── docker-compose.yml       # Cấu hình Docker chung
└── turbo.json               # Cấu hình Turborepo
```

## 🛠 Hướng dẫn chạy dự án (Development)

### Yêu cầu môi trường
- Node.js (>= 22)
- npm (>= 10)
- Docker & Docker Compose (cho Database)

### 1. Cài đặt các gói phụ thuộc
Tại thư mục gốc của dự án, chạy lệnh:
```bash
npm install
```

### 2. Khởi chạy Database
Sử dụng Docker để chạy PostgreSQL và các services phụ thuộc (như Redis/MongoDB):
```bash
npm run docker:dev
```

### 3. Khởi chạy Services ở chế độ Dev
Sử dụng Turbo để chạy toàn bộ các services cùng lúc:
```bash
npm run dev
```

Hoặc nếu chỉ muốn chạy riêng `nestjs-core`:
```bash
cd apps/nestjs-core
npm run start:dev
```

Sau khi khởi động thành công, bạn có thể truy cập **Swagger UI** tại: 👉 `http://localhost:3000/api/docs`

## 📖 Dành cho AI Assistants
Nếu bạn là một AI Agent đang làm việc trên dự án này, **BẮT BUỘC** bạn phải đọc các tài liệu tiêu chuẩn tại file [AGENTS.md](./AGENTS.md) và thư mục `.agents/` trước khi tiến hành viết code hay sửa đổi bất kỳ thứ gì!
