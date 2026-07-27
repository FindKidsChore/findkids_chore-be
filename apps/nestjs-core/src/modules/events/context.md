# CONTEXT: Events Module (Socket.io)

## 1. Mô tả Module

`EventsModule` đóng vai trò là Trung tâm Thông báo Thời gian thực (Real-time Notification Hub) của toàn bộ hệ thống Backend. Bất cứ khi nào có sự kiện quan trọng xảy ra (như nộp việc nhà, duyệt việc nhà, gửi tin nhắn, v.v.), các Module khác sẽ gọi thông qua `EventsGateway` để đẩy (Push) dữ liệu trực tiếp tới các máy khách (Mobile App / Web) mà không cần chờ máy khách gọi API (Pull-polling).

## 2. Luồng Dữ liệu (Data Flow)

- **Nhận kết nối:** Máy khách kết nối tới giao thức WebSocket (wss://) qua thư viện `socket.io-client`.
- **Ủy quyền (Authorization):** `EventsGateway` kiểm tra token JWT trong thông số lúc kết nối (headers hoặc query `auth`). Nếu hợp lệ, hệ thống sẽ trích xuất thông tin người dùng.
- **Phân luồng (Room Assignment):** Sau khi xác thực, Gateway tự động đẩy kết nối của người dùng vào một **Socket Room** mang tên chính là `familyId` của họ.
- **Phát sự kiện (Emit):** Các Module khác (ví dụ `ChoreService`) sẽ inject `EventsGateway` và gọi hàm `emitToFamily(familyId, eventName, data)`. Lúc này, chỉ những ai đang ở trong Room của gia đình đó mới nhận được thông báo.
- **Lắng nghe sự kiện (Listen):** Gateway cũng mở nhận một số sự kiện trực tiếp từ Client, ví dụ `update_location` (Phase 5). Khi nhận vị trí mới từ một thành viên, Gateway lập tức cập nhật CSDL và phát lại (`broadcast`) tới các thành viên khác trong cùng `familyId`.

## 3. Những lưu ý kỹ thuật (Gotchas/Security)

- **JWT Auth & Exception:** Cơ chế WebSocket không có Guard HTTP như REST API. Do đó, logic kiểm tra Token được tích hợp thủ công bên trong hàm `handleConnection`. Bất kỳ token nào hết hạn hoặc không hợp lệ sẽ bị ngắt kết nối (`disconnect()`) ngay lập tức.
- **Hạn chế truy vấn CSDL:** Module này được thiết kế theo hướng phi trạng thái (Stateless) nhất có thể. Tránh thực hiện các truy vấn DB (như `findUnique`) bên trong Gateway để giữ độ trễ (latency) < 10ms. Riêng đối với sự kiện `update_location`, do tính chất real-time cần update tần suất cao nên hiện đang tạm thời gọi trực tiếp `prisma.user.update()`.
- **CORS:** Socket.io hiện tại cho phép mọi origin (`cors: { origin: '*' }`), cần thiết lập chặt chẽ hơn khi lên môi trường Production.

## 4. Tình trạng (TODOs)

- **ĐÃ XONG**: Hỗ trợ Emit thông báo 1 chiều từ Server xuống Client.
- **ĐÃ XONG**: Ứng dụng luồng Client push to Server cho tính năng Theo dõi Vị trí (Live Location Tracking).
- **ĐÃ XONG (Mới nhất)**: Cải tiến cơ chế Phát Kép (Dual-Emit) trong `EventsGateway.emitToFamily(familyId, eventName, payload)`: Vừa phát sự kiện vào Room gia đình (`server.to(familyId).emit(...)`) vừa phát fallback broadcast toàn cục (`server.emit(...)` đính kèm `familyId` trong payload), đảm bảo thiết bị di động (Mobile App) luôn nhận được sự kiện real-time kể cả khi socket tạm thời chưa gia nhập lại vào Room.
- Tương lai sẽ bổ sung luồng Client push to Server cho tính năng Chat gia đình (Family Chat).
