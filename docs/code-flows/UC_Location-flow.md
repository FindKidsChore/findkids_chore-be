# Luồng Code: Live Tracking Vị Trí (UC_Location)

Tài liệu này giải thích chi tiết tính năng theo dõi vị trí GPS thời gian thực.

## 1. Real-time Location (Socket.io)

- **Tên tính năng / Tên hàm xử lý chính**: Cập nhật tọa độ GPS. Hàm xử lý là `handleLocationUpdate`.
- **Vị trí file**: [events.gateway.ts: L127-L150](../../apps/nestjs-core/src/modules/events/events.gateway.ts#L127-L150)
- **Giải thích thuật toán / Kỹ thuật khó**:
  - **Phân nhóm (Rooms)**: Dùng tính năng Room của Socket.io. Ngay khi User kết nối, họ được join vào một room tên là `familyId`. Broadcast sẽ được giới hạn trong room này để tránh lọt dữ liệu sang gia đình khác.
- **Luồng gọi (Call Flow)**:
  1. Các sự kiện WebSocket được bắt tại `EventsGateway`.
  2. Client gửi event `update_location`.
  3. Hàm `handleLocationUpdate` nhận tọa độ, gọi Prisma cập nhật đè thuộc tính `lastLocation`.
  4. Server `broadcast` tọa độ mới về cho Phụ huynh.
