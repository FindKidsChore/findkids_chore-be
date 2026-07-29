# Luồng Code: Chat thời gian thực (UC_Chat)

Tài liệu này giải thích chi tiết tính năng Chat thông qua WebSockets.

## 1. Real-time Chat (Socket.io)

- **Tên tính năng / Tên hàm xử lý chính**: Trò chuyện thời gian thực trong gia đình. Hàm xử lý là `handleChatMessage`.
- **Vị trí file**: [events.gateway.ts: L119-L142](../../../apps/nestjs-core/src/modules/events/events.gateway.ts#L119-L142)
- **Giải thích thuật toán / Kỹ thuật khó**:
  - **Phân nhóm (Rooms)**: Dùng tính năng Room của Socket.io. Ngay khi User kết nối, họ được join vào một room tên là `familyId`. Broadcast sẽ được giới hạn trong room này để tránh lọt dữ liệu sang gia đình khác.
- **Luồng gọi (Call Flow)**:
  1. Các sự kiện WebSocket được bắt tại `EventsGateway`.
  2. Client gửi event `send_message`.
  3. Hàm `handleChatMessage` lưu tin nhắn vào CSDL MongoDB.
  4. Server `broadcast` tới mọi người trong Family room.

## Thư viện sử dụng (NPM Packages)

- **`@nestjs/websockets` & `@nestjs/platform-socket.io`**: Bộ Wrapper của NestJS cho phép khai báo các cổng kết nối bằng Decorator (như `@WebSocketGateway`). Cung cấp đường truyền TCP hai chiều liên tục giữa Server và Mobile App.
- **`socket.io`**: Engine cốt lõi quản lý kết nối. Trong dự án, nó được ứng dụng để tạo các "Kênh giao tiếp gia đình" qua lệnh `client.join(familyId)`. Bất cứ khi nào có tin nhắn, Server gọi `server.to(familyId).emit(...)` để phát sóng sự kiện tới tất cả thành viên.
