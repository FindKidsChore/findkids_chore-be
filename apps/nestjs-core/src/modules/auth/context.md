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
