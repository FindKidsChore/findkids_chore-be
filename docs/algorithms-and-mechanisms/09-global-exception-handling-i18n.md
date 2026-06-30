# Code Flow: Exception Handling & i18n

## 1. Controller / Service Throws Exception

Trong toàn bộ hệ thống, khi xảy ra lỗi logic nghiệp vụ, ứng dụng không ném ra các câu thông báo cứng mà sẽ ném ra (throw) các Hằng số (Constants) định nghĩa mã lỗi.

Ví dụ tại file [shop.service.ts](file:///e:/1_IUH-Documents/FINDKIDS-CHORE/FINDKIDS_CHORE-BE/apps/nestjs-core/src/modules/shop/shop.service.ts):

```typescript
throw new NotFoundException("NOT_FOUND_KID_IN_FAMILY");
```

## 2. Global HttpExceptionFilter Bắt Lỗi

Lỗi này sẽ sục sạo lên tầng Controller và cuối cùng bị tóm gọn bởi Global Filter được cấu hình tại [app.module.ts](file:///e:/1_IUH-Documents/FINDKIDS-CHORE/FINDKIDS_CHORE-BE/apps/nestjs-core/src/app.module.ts) thông qua token `APP_FILTER`.

Filter xử lý việc này nằm tại: [http-exception.filter.ts](file:///e:/1_IUH-Documents/FINDKIDS-CHORE/FINDKIDS_CHORE-BE/apps/nestjs-core/src/shared/filters/http-exception.filter.ts).

## 3. Dịch thông báo (Translation / i18n)

Trong Filter, hệ thống sẽ sử dụng `ConfigService` để lấy môi trường hiện tại (`NODE_ENV`):

```typescript
const env = this.configService.get<string>("NODE_ENV", "development");
const isDev = env === "development" || env === "dev";
```

Sau đó, Filter sẽ dò tìm câu thông báo từ từ điển tương ứng trong [error-messages.constant.ts](file:///e:/1_IUH-Documents/FINDKIDS-CHORE/FINDKIDS_CHORE-BE/apps/nestjs-core/src/shared/constants/error-messages.constant.ts).

Nếu là `dev`, thông báo có thể là: `[DEV] Kid not found in this family`.
Nếu là `production/staging`, thông báo có thể là: `Kid not found in this family`.

## 4. Trả về cho Client

Cuối cùng, Filter đóng gói lại Response và trả về cho Frontend dưới dạng chuẩn JSON:

```json
{
  "statusCode": 404,
  "timestamp": "2026-06-30T...",
  "path": "/api/v1/shop",
  "message": "[DEV] Kid not found in this family",
  "error": "Not Found"
}
```
