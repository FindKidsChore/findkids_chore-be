# Luồng Code: Tối ưu hóa Phase 3 (Chore Optimization, Gamification & Real-time)

Tài liệu này giải thích chi tiết luồng gọi mã nguồn cho các tính năng được bổ sung trong Phase 3.

## 1. Duyệt việc nhà & Hàng đợi phê duyệt

Phụ huynh có thể xem danh sách các công việc nhà đang chờ duyệt (`WAITING_APPROVAL`).

1. Client gọi GET `/api/v1/chores/approvals` thông qua [ChoreController](file://../../apps/nestjs-core/src/modules/chore/chore.controller.ts#L69-L79).
2. Controller gọi hàm [getApprovalQueue](file://../../apps/nestjs-core/src/modules/chore/chore.service.ts#L121-L131) trong `ChoreService`.
3. Hàm này truy vấn Prisma `AssignedChore` với điều kiện `status: WAITING_APPROVAL`.

## 2. Gamification (Badges & Streak)

Khi một công việc được duyệt, hệ thống tự động kiểm tra xem trẻ có đủ điều kiện nhận huy hiệu chuỗi (Streak) hay không.

1. Sự kiện `chore.approved` được kích hoạt.
2. [GamificationService](file://../../apps/nestjs-core/src/modules/gamification/gamification.service.ts#L93-L137) bắt sự kiện này thông qua `@OnEvent('chore.approved')`.
3. Kiểm tra mốc `currentStreak` (7, 14, 30 ngày) và lưu thông tin vào bảng `Achievement`.
4. Gọi `NotificationService` để bắn thông báo.

## 3. Real-time Location & Chat (Socket.io + MongoDB)

Live Tracking và Chat được thực hiện qua WebSockets để tối ưu tài nguyên mạng.

1. Các sự kiện WebSocket được bắt tại [EventsGateway](file://../../apps/nestjs-core/src/modules/events/events.gateway.ts).
2. **Chat**: Hàm [handleChatMessage](file://../../apps/nestjs-core/src/modules/events/events.gateway.ts#L85-L102) lưu tin nhắn vào [ChatMessage Model](file://../../apps/nestjs-core/src/modules/events/schemas/chat-message.schema.ts) của MongoDB, sau đó `broadcast` tới mọi người trong Family.
3. **Location**: Hàm [handleLocationUpdate](file://../../apps/nestjs-core/src/modules/events/events.gateway.ts#L104-L121) cập nhật đè thuộc tính `lastLocation` của User thông qua Prisma (PostgreSQL), sau đó `broadcast` tọa độ mới.

## 4. Giao phần thưởng thực tế (Shop Reward Delivery)

Phụ huynh xác nhận đã mua món quà thực tế cho trẻ (ví dụ: Đồ chơi, Đi xem phim).

1. Phụ huynh gọi API PUT `/inventory/:id/deliver` thông qua [ShopController](file://../../apps/nestjs-core/src/modules/shop/shop.controller.ts#L116-L130).
2. Controller chuyển tiếp logic xuống hàm [consumeReward](file://../../apps/nestjs-core/src/modules/shop/shop.service.ts#L205-L250) của `ShopService`.
3. Đánh dấu `rewardStatus = 'DELIVERED'`, gửi Push Notification và bắn sự kiện WebSocket qua `EventsGateway`.
