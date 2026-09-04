# Code Flow: UC_Chat (Module Chat DynamoDB)

Tài liệu này mô tả luồng thực thi mã nguồn của tính năng Chat (Single-Table Design DynamoDB) trong hệ thống FindKids Chore.

## 1. Các thư viện NPM được sử dụng

- **`nestjs-dynamoose`** & **`dynamoose`**: Thư viện ODM (Object-Document Mapper) dành cho DynamoDB. Hỗ trợ định nghĩa Schema Hướng đối tượng và tự động tạo bảng (auto-create) khi ứng dụng NestJS khởi động.
- **`nestjs-zod`** & **`zod`**: Thư viện dùng để xác thực (validate) dữ liệu đầu vào (DTO) một cách chặt chẽ thay cho class-validator truyền thống.
- **`@aws-sdk/client-dynamodb`**: (Nằm trong module Dynamoose hoặc dùng trực tiếp) SDK chính thức của AWS để thao tác với DynamoDB.
- **`uuid`**: Dùng để sinh ra ID độc nhất cho tin nhắn.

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
