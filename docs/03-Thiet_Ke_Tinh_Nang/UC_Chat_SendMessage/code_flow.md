# Code Flow: UC_Chat (Module Chat DynamoDB)

Tài liệu này mô tả luồng thực thi mã nguồn của tính năng Chat (Single-Table Design DynamoDB) trong hệ thống FindKids Chore.

## 1. Các thư viện NPM được sử dụng

- **`nestjs-dynamoose`** & **`dynamoose`**: Thư viện ODM (Object-Document Mapper) dành cho DynamoDB. Hỗ trợ định nghĩa Schema Hướng đối tượng và tự động tạo bảng (auto-create) khi ứng dụng NestJS khởi động.
- **`nestjs-zod`** & **`zod`**: Thư viện dùng để xác thực (validate) dữ liệu đầu vào (DTO) một cách chặt chẽ thay cho class-validator truyền thống.
- **`@aws-sdk/client-dynamodb`**: (Nằm trong module Dynamoose hoặc dùng trực tiếp) SDK chính thức của AWS để thao tác với DynamoDB.
- **`uuid`**: Dùng để sinh ra ID độc nhất cho tin nhắn.
- **`@socket.io/redis-adapter`**: Bộ chuyển đổi giúp đồng bộ sự kiện Socket.io giữa các tiến trình/máy chủ khác nhau bằng Redis Pub/Sub.
- **`ioredis`**: Thư viện kết nối Redis mạnh mẽ, hỗ trợ Cluster, Sentinel.

## 2. Luồng thực thi Code (Code Flow)

### A. Khởi tạo và Cấu hình Môi trường

Hệ thống tải biến môi trường AWS/Cloud từ file `.env` qua Zod Schema.

- File: [env.config.ts](../../../apps/nestjs-core/src/config/env.config.ts#L18-L21)

Dynamoose được khởi tạo ở root module và kết nối thẳng đến AWS Cloud:

- File: [app.module.ts](../../../apps/nestjs-core/src/app.module.ts#L89-L101)

### B. Định nghĩa Schema (Single-Table Design)

Toàn bộ dữ liệu của Chat được gom vào chung bảng `FindKids_Chat` với `pk` và `sk`:

- File: [chat.schema.ts](../../../apps/nestjs-core/src/modules/chat/schemas/chat.schema.ts#L8-L77)

### C. Luồng gửi tin nhắn (Send Message)

1. User gọi API POST truyền dữ liệu vào Controller. Dữ liệu được ép kiểu qua DTO.
   - File: [chat.controller.ts](../../../apps/nestjs-core/src/modules/chat/chat.controller.ts#L32-L40)
2. Controller gọi xuống Service, Service tiến hành:
   - Sinh ID cho tin nhắn.
   - Lưu tin nhắn vào DynamoDB.
   - File: [chat.service.ts](../../../apps/nestjs-core/src/modules/chat/chat.service.ts#L64-L83)
3. Cập nhật Meta Data (tin nhắn cuối cùng) của Thread:
   - File: [chat.service.ts](../../../apps/nestjs-core/src/modules/chat/chat.service.ts#L85-L93)

### D. Luồng lấy danh sách tin nhắn (Get Messages)

1. User gọi API GET với `threadId` và `lastKey` (nếu phân trang).
   - File: [chat.controller.ts](../../../apps/nestjs-core/src/modules/chat/chat.controller.ts#L22-L30)
2. Service Query DynamoDB bằng PK=`THREAD#<threadId>` và SK bắt đầu bằng `MSG#`:
   - File: [chat.service.ts](../../../apps/nestjs-core/src/modules/chat/chat.service.ts#L36-L54)

### E. Quản lý Socket.io Presence (Kết nối & Online)

Khi Client mở ứng dụng, nó sẽ thực hiện kết nối tới Socket.io server thông qua `EventsGateway`.

- File: [events.gateway.ts](../../../apps/nestjs-core/src/modules/events/events.gateway.ts)
- Hàm: `handleConnection(client: Socket)`
- **Chi tiết luồng:**
  1. Trích xuất JWT Token từ `client.handshake`.
  2. Xác thực bằng Public Key lấy từ Redis (thông qua hàm `this.redisService.get`).
  3. Ghi nhận trạng thái Online của User (Socket Presence):
     - Gọi hàm [this.redisService.setPresence](../../../apps/nestjs-core/src/shared/redis/redis.service.ts) để ghi Socket ID vào tập hợp (Set) của User trong Redis.
  4. Chia Room cho Socket:
     - Tự động Join client vào Room cá nhân: `USER#<userId>`
     - Tự động Join client vào Room gia đình: `thread:FAMILY#<familyId>` để lắng nghe các event chung và tin nhắn nhóm gia đình.

### F. Đồng bộ Real-time đa tiến trình (Redis Adapter)

Để hệ thống hỗ trợ Scale ngang (nhiều instances server), chúng ta sử dụng `RedisIoAdapter`.

- File: [redis-io.adapter.ts](../../../apps/nestjs-core/src/shared/redis/redis-io.adapter.ts)
- **Chi tiết luồng:**
  1. Khởi tạo `pubClient` và `subClient` (là 2 object `Redis` từ thư viện `ioredis`).
  2. Gọi `createAdapter` của `@socket.io/redis-adapter` để Socket.io có thể giao tiếp qua Redis Pub/Sub.
  3. Adapter được gắn vào app ở file [main.ts](../../../apps/nestjs-core/src/main.ts) qua lệnh `app.useWebSocketAdapter(redisIoAdapter)`.

### G. Broadcast Sự kiện Tin nhắn (Real-time)

Khác với kiến trúc cũ (gửi tin nhắn qua Socket -> Lưu MongoDB), kiến trúc mới tuân thủ nguyên tắc: Gửi API RESTful -> Lưu DB -> Bắn Socket báo cho các người khác.

- File: [chat.service.ts](../../../apps/nestjs-core/src/modules/chat/chat.service.ts)
- Hàm: `sendMessage`
- **Chi tiết luồng:**
  1. `sendMessage` lưu tin nhắn mới vào DynamoDB.
  2. Sau khi lưu thành công, nó gọi `this.eventsGateway.broadcastNewMessage(...)`.
  3. Tại [events.gateway.ts](../../../apps/nestjs-core/src/modules/events/events.gateway.ts), hàm `broadcastNewMessage` sẽ emit sự kiện `receive_message` tới room `thread:<threadId>`. Nhờ Redis Adapter, mọi user đang mở socket (dù ở instance nào) cũng sẽ nhận được sự kiện này.
