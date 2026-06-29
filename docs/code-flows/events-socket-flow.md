# Giải thích Luồng Code: Websocket (Realtime) & Sự kiện (Event-Driven)

Tài liệu này giúp bạn trả lời khi bị hội đồng hỏi: *"Làm sao hệ thống gửi thông báo realtime? Các module có bị phụ thuộc vào nhau không?"*

## 1. Kiến trúc Event-Driven (Tách rời Logic)
- **Công nghệ sử dụng:** `@nestjs/event-emitter`
- **Tại sao dùng?** 
  Khi bé nộp việc nhà (Chore Submitted) và được Bố duyệt (Approved), hệ thống cần phải làm rất nhiều việc: Cộng điểm, Tính Streak, Thăng cấp, Push Notification. Nếu nhét hết code vào hàm `ApproveChore` thì hàm sẽ mất tới 2-3 giây để phản hồi, gây nghẽn API.
- **Cách hoạt động:**
  Hàm `Approve` ở `ChoreService` chỉ cập nhật Database sang `APPROVED`, sau đó phát ra một sự kiện:
  ```ts
  this.eventEmitter.emit('chore.approved', { kidId, amount, familyId });
  ```
  Sau đó API lập tức trả về HTTP 200 OK cho người dùng (rất nhanh).
  Tại module `Gamification`, một Listener sẽ lắng nghe sự kiện này và chạy ngầm phía sau (Xem [gamification.service.ts](../../apps/nestjs-core/src/modules/gamification/gamification.service.ts#L97)):
  ```ts
  @OnEvent('chore.approved')
  handleChoreApproved(payload) { ... }
  ```

## 2. Luồng Socket.io (Realtime Notifications)
- **Vị trí file:** `apps/nestjs-core/src/modules/events/events.gateway.ts` (Xem [events.gateway.ts](../../apps/nestjs-core/src/modules/events/events.gateway.ts#L34))

### Các bước hoạt động (Call Flow):
1. Khi App khởi động, Client kết nối qua Websocket (kèm theo token JWT).
2. Gateway sẽ chặn kết nối ở `handleConnection()`, giải mã JWT (Decode) để xác thực.
3. Lấy `familyId` từ JWT, sau đó ép kết nối của người dùng vào một **Room** riêng biệt theo gia đình:
   ```ts
   client.join(familyId);
   ```
   *Giải thích cho hội đồng:* Việc dùng `Room` của Socket.io rất tối ưu. Gia đình A nói chuyện hoặc thao tác thì chỉ có máy của các thành viên trong Room gia đình A nhận được Broadcast, dữ liệu không bị lọt sang gia đình B.
4. Khi có sự kiện (VD: Bé mua hàng thành công, Bé được nhận huy hiệu), Service sẽ gọi:
   ```ts
   this.eventsGateway.server.to(familyId).emit('gamification.badge_earned', data);
   ```
   Tất cả màn hình điện thoại của Bố và Bé đều sẽ tự động nảy thông báo (Snackbar/Toast) ngay lập tức mà không cần F5.

## 3. Luồng Client Push to Server (Live Location Tracking)
- Không chỉ đẩy dữ liệu xuống, Socket còn mở kênh nhận dữ liệu từ App đẩy lên liên tục (Tọa độ GPS) thông qua `@SubscribeMessage('update_location')` tại [events.gateway.ts](../../apps/nestjs-core/src/modules/events/events.gateway.ts#L127).
- **Quy trình:**
  1. Client gửi toạ độ GPS.
  2. Server lấy thông tin user từ `client.data.user`, lập tức gọi `prisma.user.update` để lưu vị trí mới nhất vào DB.
  3. Server tự động `client.broadcast.to(user.familyId)` đẩy toạ độ mới cho mọi người khác trong gia đình (trừ người gửi) để vẽ lên bản đồ thời gian thực.
