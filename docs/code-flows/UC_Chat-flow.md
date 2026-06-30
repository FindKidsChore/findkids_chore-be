# Luồng Code: Chat thời gian thực (UC_Chat)

Tài liệu này giải thích chi tiết tính năng Chat thông qua WebSockets.

## 1. Real-time Chat (Socket.io)

- **Tên tính năng / Tên hàm xử lý chính**: Trò chuyện thời gian thực trong gia đình. Hàm xử lý là `handleChatMessage`.
- **Vị trí file**: [events.gateway.ts: L119-L142](../../apps/nestjs-core/src/modules/events/events.gateway.ts#L119-L142)
- **Giải thích thuật toán / Kỹ thuật khó**:
  - **Phân nhóm (Rooms)**: Dùng tính năng Room của Socket.io. Ngay khi User kết nối, họ được join vào một room tên là `familyId`. Broadcast sẽ được giới hạn trong room này để tránh lọt dữ liệu sang gia đình khác.
- **Luồng gọi (Call Flow)**:
  1. Các sự kiện WebSocket được bắt tại `EventsGateway`.
  2. Client gửi event `send_message`.
  3. Hàm `handleChatMessage` lưu tin nhắn vào CSDL MongoDB.
  4. Server `broadcast` tới mọi người trong Family room.
