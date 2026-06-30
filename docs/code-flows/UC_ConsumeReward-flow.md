# Luồng Code: Giao phần thưởng thực tế (UC_ConsumeReward)

Tài liệu này giải thích chi tiết luồng xử lý nhận phần thưởng.

## 1. Giao phần thưởng thực tế (Shop Reward Delivery)

- **Tên tính năng / Tên hàm xử lý chính**: Phụ huynh xác nhận đã giao quà cho trẻ. Hàm xử lý là `consumeReward`.
- **Vị trí file**: [shop.service.ts: L214-L259](../../apps/nestjs-core/src/modules/shop/shop.service.ts#L214-L259)
- **Giải thích thuật toán / Kỹ thuật khó**:
  - **Kiểm soát trạng thái**: Vật phẩm chỉ được tiêu thụ khi ở trạng thái `AVAILABLE`. Tránh việc gọi API liên tục (spam) cho một món quà đã được nhận.
- **Luồng gọi (Call Flow)**:
  1. Phụ huynh gọi API PUT `/inventory/:id/deliver` thông qua `ShopController`.
  2. Controller gọi xuống hàm `consumeReward` của `ShopService`.
  3. Đánh dấu `rewardStatus = 'DELIVERED'` trong bảng `Inventory`.
  4. Gửi Push Notification và bắn sự kiện WebSocket để cập nhật UI ngay lập tức.
