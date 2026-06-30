---
name: swagger-documentation
description: Hướng dẫn cốt lõi về việc viết tài liệu Swagger API kết hợp với Zod Validation cho dự án FindKids Chore. Áp dụng cho toàn bộ các Controller trong NestJS.
---

# Kỹ thuật Viết Tài liệu Swagger & Validation

## 1. Cài đặt Cốt lõi

- BẮT BUỘC sử dụng `@nestjs/swagger` kết hợp với `nestjs-zod` để tự động hóa tài liệu API từ Zod schemas.
- Cấu hình `DocumentBuilder` và `SwaggerModule.setup` trong file `main.ts`.

## 2. Định nghĩa Schemas (packages/ts-types)

- Toàn bộ validation schemas phải được viết bằng `zod` và đặt trong `packages/ts-types`.
- Cấu trúc file schema:
  - Nằm trong `packages/ts-types/src/<module>.schema.ts`.
  - Phải export đầy đủ Zod schema và Type tương ứng.
- **Không** sử dụng `class-validator` hay `class-transformer`.

```typescript
// packages/ts-types/src/auth.schema.ts
import { z } from 'zod';

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

export type LoginDtoType = z.infer<typeof LoginSchema>;
```

## 3. Tạo DTOs (apps/nestjs-core)

- Tại NestJS, DTO classes được tạo bằng cách sử dụng `createZodDto` từ `nestjs-zod`.
- Nhập schemas từ `packages/ts-types`.

```typescript
// apps/nestjs-core/src/modules/auth/dto/auth.dto.ts
import { createZodDto } from 'nestjs-zod';
import { LoginSchema } from '@findkids/ts-types'; // Tùy cấu hình đường dẫn

export class LoginDto extends createZodDto(LoginSchema) {}
```

## 4. Trang bị Decorator tại Controller

Mọi Controller đều **BẮT BUỘC** phải có các Decorator của Swagger sau:

- `@ApiTags('Tên_Module')`: Phân loại API theo nhóm.
- `@ApiOperation({ summary: 'Mô tả ngắn gọn chức năng' })`: Đặt trên mỗi endpoint.
- `@ApiResponse({ status: 200, description: '...' })`: Khai báo kết quả trả về, dùng chung với DTO nếu cần.
- `@ApiBearerAuth()`: Đặt trên các API cần xác thực (yêu cầu Token).
- Tuyệt đối không dùng kiểu `any` trong `@Body()`. Phải dùng class DTO đã tạo.

```typescript
import { Controller, Post, Body } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { LoginDto } from './dto/auth.dto';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  
  @Post('login')
  @ApiOperation({ summary: 'Đăng nhập người dùng bằng email và mật khẩu' })
  @ApiResponse({ status: 200, description: 'Đăng nhập thành công trả về Token' })
  async login(@Body() dto: LoginDto) {
    return dto;
  }
}
```
