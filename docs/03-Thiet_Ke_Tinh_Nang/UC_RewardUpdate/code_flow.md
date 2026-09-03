# Luồng Mã nguồn (Code Flow) - UC_RewardUpdate

## 1. Controller Layer
File: `../../../../apps/nestjs-core/src/modules/shop/shop.controller.ts`

- Endpoint `PUT /:id` nhận request từ người dùng.
- Sử dụng `UpdateShopItemDto` để map và validate dữ liệu (thường là kế thừa một phần từ CreateDto với `PartialType`).

## 2. Service Layer
File: `../../../../apps/nestjs-core/src/modules/shop/shop.service.ts`

- Phương thức `updateShopItem` kiểm tra người dùng là phụ huynh.
- Kiểm tra phần thưởng có tồn tại hay không, và có thuộc về gia đình của phụ huynh đó hay không (`where: { id, familyId }`).
- Gọi `prisma.shopItem.update` để áp dụng các thay đổi từ DTO.

## 3. Data Layer
File: `../../../../apps/nestjs-core/prisma/schema.prisma`

- Dữ liệu model `ShopItem` được cập nhật tương ứng trong PostgreSQL.
