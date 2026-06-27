---
name: api-and-interface-design
description: Hướng dẫn cốt lõi về thiết kế API và Giao tiếp Microservices cho dự án FindKids Chore. Áp dụng khi tạo Controller, gRPC Services hoặc định nghĩa DTO.
---

# Kỹ thuật Thiết kế API (API Design)

## 1. Giao tiếp Nội bộ (Inter-Service)

- Tuyệt đối không dùng REST API để 2 service (NestJS và FastAPI) nói chuyện với nhau.
- **BẮT BUỘC dùng gRPC**.
- Định nghĩa file `.proto` phải rõ ràng, để trong thư mục dùng chung `packages/grpc-protos`.

## 2. Giao tiếp Bên ngoài (Client-facing)

- API giao tiếp với Web/Mobile sẽ thông qua **REST API** tại NestJS.
- Trả về JSON với cấu trúc chuẩn: `{ data: ..., error: null }` hoặc `{ data: null, error: { message, code } }`.
- Phải có phân trang (Pagination) cho các danh sách (như Locket Feed, Tasks).

## 3. Validation tại cổng API

- Không tin tưởng dữ liệu từ Client gửi lên.
- **TUYỆT ĐỐI dùng `nestjs-zod`** thay vì `class-validator`.
- Kéo Zod Schema từ kho chung `packages/ts-types`.

```typescript
import { createZodDto } from "nestjs-zod";
import { CreateTaskSchema } from "@findkids/ts-types";

export class CreateTaskDto extends createZodDto(CreateTaskSchema) {}
```
