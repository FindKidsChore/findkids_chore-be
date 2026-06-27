# FINDKIDS CHORE - Lịch sử cập nhật (Context)

## 1. Triển khai Authentication & Sliding Session

- **JWT & Passport**: Đã cấu hình `AuthModule` thành công với chiến lược JWT.
- **Sliding Session (Kiểu Facebook)**:
  - Cấu hình vòng đời Token là **7 ngày**, ngưỡng cấp mới (Threshold) là **1 ngày (24h)**.
  - API `GET /auth/me` sẽ kiểm tra nếu Token hiện tại còn dưới 24h thì sẽ tự động sinh Token mới và gắn vào header `x-token`.
  - Frontend sẽ có nhiệm vụ bắt lấy `x-token` này và lưu đè lên Token cũ.
- **Tính năng Đăng nhập Code cho trẻ em**:
  - `POST /auth/code/generate/:userId`: Phụ huynh có thể tạo mã login 24h cho các bé.
  - `POST /auth/code/login`: Trẻ em dùng mã code này để đăng nhập thay vì dùng email/password.

## 2. Bảo mật Dữ liệu (Security)

- Cập nhật hàm `validate` trong `jwt.strategy.ts`: Sử dụng `Destructuring` (`const { password, ...result } = user`) để loại bỏ hoàn toàn trường password trước khi trả về `req.user`.
- Cập nhật hàm `loginWithCode` trong `auth.service.ts`: Chặn việc trả password hoặc chuỗi mã hóa băm ra ngoài thông qua response API.
- Bằng cách này, mọi API dùng chung thẻ `@UseGuards(JwtAuthGuard)` đều an toàn và không bao giờ rò rỉ mật khẩu.

## 3. Hạ tầng Docker & Database

- Khắc phục thành công lỗi `npm install` bị khựng ở prepare script (Husky) trên môi trường Production của Docker.
- Khắc phục lỗi tương thích phiên bản Prisma CLI (chốt cố định ở bản `5.21.1`) khi build container.
- Cấu hình file `docker-compose.yml`:
  - Mở cổng kết nối `5432` cho PostgreSQL.
  - Tích hợp `env_file: apps/nestjs-core/.env` để container NestJS nhận diện được biến `JWT_SECRET` và `DATABASE_URL`.
- Đồng bộ hóa Prisma Schema: Đã chạy thành công `npx prisma migrate dev --name auth_schema`.

## 4. Kiểm thử

- Cung cấp file REST Client `auth.http` trên VS Code.
- Cấu trúc sẵn các biến `@baseUrl`, `@authToken` hỗ trợ test API theo chuỗi cực kỳ trực quan và nhanh chóng.

## 5. Tài liệu API (Swagger) & Zod Validation

- Tích hợp thành công `@nestjs/swagger` và `nestjs-zod` để tự động hóa tài liệu API dựa trên Zod Schema.
- Khởi tạo package `@findkids/ts-types` (chia sẻ models):
  - Chứa `auth.schema.ts` khai báo các Schema Validation như `RegisterSchema`, `LoginSchema`, `LoginGoogleSchema`, `LoginWithCodeSchema`.
  - Cấu hình `tsconfig.json` trong Monorepo cho phép tự động biên dịch `ts-types` ra `.js` và `.d.ts`.
- Cập nhật toàn bộ `AuthController`: 
  - Loại bỏ các tham số `@Body() dto: any` thành các class DTO định nghĩa bằng `createZodDto()`.
  - Bổ sung đầy đủ Swagger Decorators: `@ApiTags`, `@ApiOperation`, `@ApiResponse`, `@ApiBearerAuth`, `@ApiBody`.
- Cập nhật `main.ts`: Khởi chạy Swagger UI tại đường dẫn `/api/docs` và bổ sung log thông báo khi khởi động thành công.

## 6. Kiến trúc Microservices Cốt lõi (Core Architecture)

- **MongoDB (Mongoose)**: 
  - Tích hợp `MongooseModule` để kết nối tới MongoDB (chuyên biệt cho Feed, Tin nhắn Chat và AI sau này).
  - Cấu hình port MongoDB trên `docker-compose.dev.yml` sang `27018` để tránh xung đột với DB cục bộ của Windows, và sử dụng password `admin_secret` đồng nhất với `root .env`.
- **Message Broker & Tracking (BullMQ + Bull-Board)**: 
  - Cài đặt `BullModule` và `ioredis` để xử lý các Job chạy ngầm thông qua Redis (như Push Notification, AI Processing).
  - Tích hợp **Bull-Board** UI để theo dõi và quản trị Message Queue trực quan tại URL `/api/queues`.
- **gRPC Client (Inter-service Communication)**:
  - Khởi tạo package riêng biệt `@findkids/grpc-protos` chứa các file định nghĩa `.proto` (VD: `ai.proto`).
  - Nhúng `@nestjs/microservices` vào `app.module.ts` dưới vai trò `AI_SERVICE` Client, kết nối tới `fastapi-ai` qua cổng `50051`.
- Cập nhật quy tắc `.agents/skills/FINDKIDS_BE_SKILL.md` để áp dụng bắt buộc các kiến trúc Microservices này cho mọi luồng code AI tạo ra sau này.

## 7. Cập nhật Google Login & Kid Join

- Tích hợp `google-auth-library` để xác thực token từ Google.
- Tự động tạo Family mới khi phụ huynh (Parent) đăng nhập lần đầu.
- Hỗ trợ tạo mã mời 6 số (Invite Code) cho bé đăng nhập (Kid Join) với thời hạn 24h.
- Cập nhật Auth Guard để phân quyền Role linh hoạt.
  
## 8. Kh?c ph?c Flaky E2E Tests v� Data Isolation  
- **V?n d?**: C�c file E2E Test ch?y tu?n t? (runInBand) tr�n c�ng Database d?n d?n xung d?t d? li?u (Flaky test). API \kidJoin\ tru?c d�y thi?u \orderBy\ n�n l?y sai Token c?a b�.  
- **C�ch kh?c ph?c**:  
  - C?p nh?t h�m \kidJoin\ trong \uth.service.ts\ v?i \orderBy: { createdAt: 'asc' }\ d? d?m b?o lu�n l?y d�ng th? t? d?a b�.  
  - C?p nh?t Mock Token d? t?o ra Email d?c l?p cho m?i file test (VD: \	est-token-shop\ sinh ra \	est-token-shop@example.com\).  
  - C�c file E2E da ho�n to�n d?c l?p v� pass 100%. 
