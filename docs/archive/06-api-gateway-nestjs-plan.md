# Kế hoạch Thiết kế: API Gateway (NestJS)

Tài liệu này trình bày kiến trúc và kế hoạch triển khai chi tiết cho **API Gateway** viết bằng **NestJS**. Gateway đóng vai trò là cửa ngõ duy nhất (Single Entry Point) giao tiếp với Mobile App và Web App (Client), đồng thời làm nhiệm vụ định tuyến đến các Microservices nội bộ.

---

## 1. Vai trò của API Gateway

API Gateway sẽ KHÔNG chứa logic nghiệp vụ phức tạp (Business Logic) hay kết nối trực tiếp xuống Database. Nhiệm vụ chính của nó bao gồm:

1. **Protocol Translation (Phiên dịch giao thức):** Nhận HTTP/REST requests (JSON) từ Client và chuyển đổi thành **gRPC** calls gửi đến các Microservices (NestJS hoặc FastAPI).
2. **Authentication & Authorization:** Xác thực JWT Token tập trung. Nếu token hợp lệ, giải mã và truyền `userId`, `role`, `familyId` xuống các microservices qua gRPC metadata.
3. **Rate Limiting & Security:** Giới hạn số lượng request từ một IP/User để chống spam/DDoS. Cấu hình CORS, Helmet bảo vệ API.
4. **Logging & Tracing:** Ghi log toàn bộ Inbound/Outbound request ở một nơi duy nhất.
5. **Asynchronous Routing (BullMQ):** Nhận request cho các tác vụ nặng (ví dụ: Gửi Push Notification hàng loạt) và đẩy vào **BullMQ (Redis)** để worker xử lý ngầm, thay vì bắt Client chờ đợi.

---

## 2. Cấu trúc Thư mục (Directory Structure)

API Gateway sẽ là một project NestJS độc lập hoặc một app trong Monorepo. Cấu trúc thư mục tập trung vào Controllers và gRPC Clients.

```text
api-gateway/
├── src/
│   ├── main.ts                   # Entry point, setup CORS, Filters, ValidationPipe
│   ├── app.module.ts             # Import tất cả các module
│   ├── common/                   # Code dùng chung
│   │   ├── guards/
│   │   │   └── jwt-auth.guard.ts # Xác thực JWT chung cho mọi API
│   │   ├── filters/
│   │   │   └── grpc-exception.filter.ts # Bắt lỗi gRPC và map thành HTTP 400/500
│   │   ├── decorators/
│   │   │   └── current-user.decorator.ts # Lấy thông tin user từ JWT
│   │   └── interceptors/
│   │       └── logging.interceptor.ts
│   ├── modules/
│   │   ├── auth/                 # Định tuyến API Authentication
│   │   │   ├── auth.controller.ts
│   │   │   └── auth-grpc.client.ts # Đóng gói kết nối gRPC tới Auth Service
│   │   ├── chores/               # Định tuyến API Việc nhà
│   │   │   ├── chores.controller.ts
│   │   │   └── chores-grpc.client.ts
│   │   ├── gamification/         # Định tuyến API Game hóa & Phần thưởng
│   │   └── social/               # Định tuyến API Mạng xã hội
│   └── queues/                   # Tích hợp BullMQ
│       └── notification.producer.ts # Gửi Job báo cáo/Push notification
```

---

## 3. Các Thành phần Kỹ thuật Cốt lõi

### 3.1. Xác thực tập trung (JWT Auth Guard)

Gateway sẽ xác thực Access Token. Nếu đúng, nó giải mã JWT payload và gắn vào `req.user`.
Khi Gateway gọi Microservice qua gRPC, nó sẽ trích xuất `req.user.id` và đẩy vào **gRPC Metadata**. Nhờ đó, Microservice không cần phải verify JWT lại lần nữa, tối ưu hóa tốc độ.

### 3.2. Cấu hình gRPC Clients (`@nestjs/microservices`)

Gateway cần tải các file `.proto` từ thư mục chung (`packages/grpc-protos`).

```typescript
// Ví dụ cấu hình gRPC Client trong module
ClientsModule.register([
  {
    name: "CHORES_PACKAGE",
    transport: Transport.GRPC,
    options: {
      package: "chores",
      protoPath: join(__dirname, "../../../packages/grpc-protos/chores.proto"),
      url: process.env.CHORES_SERVICE_URL, // e.g., 'localhost:50051'
    },
  },
]);
```

### 3.3. Xử lý Ngoại lệ (gRPC Exception Filter)

Microservice trả về lỗi dưới dạng mã trạng thái gRPC (ví dụ: `NOT_FOUND` = 5, `ALREADY_EXISTS` = 6).
Gateway bắt buộc phải có một `ExceptionFilter` toàn cục để dịch các mã gRPC này thành HTTP Status Code chuẩn (404 Not Found, 409 Conflict, 400 Bad Request) trước khi trả về cho Mobile App.

### 3.4. Giao tiếp Bất đồng bộ với BullMQ

Đối với các endpoint như _Thưởng sao hàng loạt_ hoặc _Gửi lời nhắc việc nhà (Push Notification)_:

```typescript
@Post('remind')
async remindChore(@Body() data: RemindDto) {
  // Thay vì gọi gRPC đồng bộ, Gateway đẩy Job vào Queue
  await this.notificationQueue.add('send-push', data);
  // Trả về ngay lập tức cho Client
  return { success: true, message: 'Đã đưa vào hàng đợi gửi thông báo' };
}
```

---

## 4. Luồng xử lý Mẫu (Example Flow)

**Ví dụ: Trẻ em nhấn nút "Hoàn thành nhiệm vụ" (`POST /api/v1/chores/:id/complete`)**

1. **Client (Mobile):** Gửi HTTP POST request kèm theo file ảnh (Multipart/form-data) và Access Token (JWT).
2. **Gateway - Middleware/Guard:**
   - Verify JWT hợp lệ. Nhận diện Role = `KID`.
   - Rate limit check.
3. **Gateway - Controller:**
   - Xử lý nhận file ảnh, upload tạm lên S3/Cloud Storage, lấy được `evidenceUrl`.
   - Đóng gói dữ liệu: `{ choreId, childId, evidenceUrl }`.
4. **Gateway - gRPC Client:**
   - Chuyển JSON payload thành gRPC Protobuf message.
   - Gọi hàm `CompleteChore(request)` thông qua giao thức TCP băng thông cao gửi tới **Chores Microservice**.
5. **Microservice xử lý:**
   - Chores service lưu database, thay đổi trạng thái chore thành `WAITING_APPROVAL`.
   - Trả kết quả thành công về Gateway qua gRPC.
6. **Gateway - Trả lời:**
   - Biến kết quả gRPC thành HTTP 200 OK (JSON) trả về cho App.
   - (Đồng thời bắn 1 Job vào BullMQ để báo worker gửi Push Notification cho bố mẹ: "Bé đã làm xong việc!").

---

## 5. Danh sách các Gateways Controller cần thiết lập

Dựa trên 5 bản thiết kế API trước đó, Gateway cần khai báo các REST Controller sau:

1. `AuthController`: Định tuyến tới _Auth Service_ (gRPC).
2. `FamilyController`: Định tuyến tới _User/Family Service_ (gRPC).
3. `ChoresController`: Định tuyến tới _Chores Service_ (gRPC) & BullMQ (nhắc nhở).
4. `GamificationController`: Định tuyến tới _Gamification Engine_ (gRPC).
5. `RewardsController`: Định tuyến tới _Gamification Engine_ (gRPC).
6. `SocialController`: Định tuyến tới _Social Service_ (gRPC).
7. `AnalyticsController`: Định tuyến tới _Analytics Service_ (gRPC).
