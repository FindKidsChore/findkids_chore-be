# Luồng Mã nguồn (Code Flow) - UC_RewardDelete

## 1. Controller Layer
File: `../../../../apps/nestjs-core/src/modules/shop/shop.controller.ts`

- Endpoint `DELETE /:id` nhận request từ người dùng.

## 2. Service Layer
File: `../../../../apps/nestjs-core/src/modules/shop/shop.service.ts`

- Phương thức `deleteShopItem` kiểm tra người dùng là phụ huynh.
- Kiểm tra phần thưởng có tồn tại hay không, và có thuộc về gia đình của phụ huynh đó hay không (`where: { id, familyId }`).
- Gọi `prisma.shopItem.delete` để xóa vĩnh viễn bản ghi khỏi CSDL (Lưu ý: Nếu có cơ chế Soft Delete sẽ gọi `update` trạng thái isDeleted=true thay vì xóa thật).

## 3. Data Layer
File: `../../../../apps/nestjs-core/prisma/schema.prisma`

- Dữ liệu model `ShopItem` bị xóa hoặc cập nhật.
