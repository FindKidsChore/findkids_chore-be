# Luồng Mã nguồn (Code Flow) - UC_RewardAdd

## 1. Controller Layer
File: `../../../../apps/nestjs-core/src/modules/shop/shop.controller.ts`

- Endpoint `POST /` nhận request từ người dùng.
- Body được validate tự động thông qua Zod validation middleware dựa trên `CreateShopItemDto` (sử dụng thư viện `zod` để định nghĩa schema và `@nestjs/swagger` để hiển thị UI).

## 2. Service Layer
File: `../../../../apps/nestjs-core/src/modules/shop/shop.service.ts`

- Phương thức `createShopItem` xử lý logic.
- Xác thực quyền phụ huynh bằng cách query bảng `User` qua Prisma.
- Gọi hàm `prisma.shopItem.create` để tạo bản ghi trong Database.
- Xác định tập hợp `targetKids` dựa vào tham số `targetKidId` (nếu có).
- Lặp qua danh sách bé để gọi `notificationService.queuePush` nhằm đẩy thông báo (Push Notification) thông qua thư viện `firebase-admin`.

## 3. Data Layer
File: `../../../../apps/nestjs-core/prisma/schema.prisma`

- Model `ShopItem` lưu trữ thông tin về tên, giá (sao), loại, thông tin gia hạn (`renewalType`, `customRenewalDays`), và đối tượng bé thụ hưởng (`targetKidId`).
