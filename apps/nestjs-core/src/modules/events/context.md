# CONTEXT: Events Module (Socket.io)

## 0. Tài liệu Thiết kế (Docs)

- **Thiết kế Chi tiết**: [UC_Chat_SendMessage](../../../../../../docs/03-Thiet_Ke_Tinh_Nang/UC_Chat_SendMessage/) (Chứa Code Flow đồng bộ Redis/Socket).
- **Báo cáo Chuyên sâu**: [Module Realtime Events](../../../../../../docs/04-Bao_Cao_Chuyen_Sau/08-module-realtime-events.md) và [Socket.io Concept](../../../../../../docs/01-Co_So_Ly_Thuyet/8-socket-io-realtime-concept.md).

## 1. Mô tả Module

`EventsModule` đóng vai trò là Trung tâm Thông báo Thời gian thực (Real-time Notification Hub) của toàn bộ hệ thống Backend. Bất cứ khi nào có sự kiện quan trọng xảy ra (như nộp việc nhà, duyệt việc nhà, gửi tin nhắn, v.v.), các Module khác sẽ gọi thông qua `EventsGateway` để đẩy (Push) dữ liệu trực tiếp tới các máy khách (Mobile App / Web) mà không cần chờ máy khách gọi API (Pull-polling).

## 2. Luồng Dữ liệu (Data Flow)

- **Nhận kết nối:** Máy khách kết nối tới giao thức WebSocket (wss://) qua thư viện `socket.io-client`.
- **Ủy quyền (Authorization):** `EventsGateway` kiểm tra token JWT trong thông số lúc kết nối (headers hoặc query `auth`). Nếu hợp lệ, hệ thống sẽ trích xuất thông tin người dùng.
- **Phân luồng (Room Assignment):** Sau khi xác thực, Gateway tự động đẩy kết nối của người dùng vào một **Socket Room** mang tên chính là `familyId` của họ.
- **Phát sự kiện (Emit):** Các Module khác (ví dụ `ChoreService`) sẽ inject `EventsGateway` và gọi hàm `emitToFamily(familyId, eventName, data)`. Lúc này, chỉ những ai đang ở trong Room của gia đình đó mới nhận được thông báo.
- **Lắng nghe sự kiện (Listen):** Gateway cũng mở nhận một số sự kiện trực tiếp từ Client, ví dụ `update_location` (Phase 5). Khi nhận vị trí mới từ một thành viên, Gateway lập tức cập nhật CSDL và phát lại (`broadcast`) tới các thành viên khác trong cùng `familyId`.

## 3. Những lưu ý kỹ thuật (Gotchas/Security)

- **Xác thực phiên (RSA 256 + Redis)**: Token JWT được gửi qua `handshake.auth.token` hoặc `headers`. Gateway sẽ truy xuất Public Key từ Redis (dựa trên sessionId) để giải mã. Nếu hết phiên hoặc giả mạo, ngắt kết nối lập tức.
- **Hỗ trợ Scale ngang (RedisIoAdapter)**: Gateway đã được cấu hình chạy qua Redis Pub/Sub, cho phép nhiều instance NestJS đồng bộ tín hiệu Socket.io với nhau mượt mà.
- **Tracking Online/Offline (Redis Presence)**: Mỗi khi User kết nối, SocketID được lưu vào Redis Map `user:presence`. Khi Disconnect, SocketID bị xóa.
- **Tách bạch Room**: User sẽ được gia nhập vào Room Family (`familyId`), Room cá nhân (`USER#userId`), và Thread Room (`thread:FAMILY_familyId`).

## 4. Tình trạng (TODOs)

- **ĐÃ XONG**: Hỗ trợ Emit thông báo 1 chiều từ Server xuống Client (Push Notification, Chore Events).
- **ĐÃ XONG**: Ứng dụng luồng Client push to Server cho tính năng Theo dõi Vị trí (Live Location Tracking).
- **ĐÃ XONG**: Tích hợp các Event cho Chat (typing, receive_message, message_status_update).
- **ĐÃ XONG**: Chuyển đổi sang `RedisIoAdapter` để scale đa máy chủ.
- **ĐÃ XONG**: Thiết lập hệ thống `RedisService.setPresence` theo dõi online/offline.
- **ĐÃ XONG (Mới nhất) - Call Signaling**: Bổ sung lifecycle `call_initiate`, `call_accept`, `call_reject`, `call_cancel`, `call_end` và các event phản hồi tương ứng. Gateway lấy caller identity từ JWT socket, xác minh target cùng gia đình và chỉ phát vào room cá nhân `USER#<userId>`.
- **ĐÃ XONG (Mới nhất) - Redis Call State**: Lưu `call:session:<callId>` và `call:active:user:<userId>` có TTL để chống gọi trùng, xử lý busy, người nhận đầu tiên trong group call và cleanup sau khi kết thúc.
- **ĐÃ XONG - Atomic Call Locks**: `RedisService.setIfAbsent` dùng lệnh `SET EX NX` để khóa caller/recipient và quyền accept trên toàn cụm server. Các lượt từ chối group call được lưu thành key độc lập theo user, tránh lost update khi nhiều thành viên phản hồi đồng thời.
- **Rào chắn trạng thái**: Chỉ cho phép accept/reject/cancel khi session còn `RINGING`; packet đến trễ không thể làm hỏng phiên `CONNECTED`.

## Call production readiness (2026-10-17)

- Phiên gọi được lưu tại `call:session:<callId>`. Khi `CONNECTED`, client gửi `call_heartbeat`; mỗi heartbeat gia hạn phiên và busy lock 90 giây, nhờ đó tiến trình crash sẽ tự được Redis dọn dẹp.
- Gateway xếp hàng push `INCOMING_CALL`, `CALL_ANSWERED_ELSEWHERE`, `CALL_CANCELLED` và `CALL_ENDED`. Token thiết bị được đăng ký qua `POST /notifications/device-token` và giới hạn 10 token gần nhất mỗi user.
- Push gọi đến mang `createdAt` và `expiresAtMs` do server tính (60 giây từ khi tạo), để Worker bỏ job cũ và Android native không bắt đầu lại đủ 60 giây khi push đến trễ. Worker dùng data-only cho sự kiện gọi để module màn hình khóa của APK mới nhận ngay ở background. Không đổi REST contract hoặc cấp quyền qua payload push.
- `CallLog` lưu trạng thái và thời lượng cuộc gọi trong PostgreSQL. Việc ghi lịch sử là best-effort để lỗi database không chặn signaling; API `GET /chat/call/history` chỉ trả bản ghi thuộc family và có user hiện tại tham gia.
- `GET /chat/call/session/:callId` phục vụ khôi phục notification/deep link và luôn kiểm tra quyền participant.

## Group conference và LiveKit webhook (2026-10-17)

- Phiên gọi phân biệt `DIRECT` và `GROUP`. Direct call tiếp tục dùng atomic accepted lock; group call dùng Redis Set `call:participants:<callId>` để nhiều thành viên join/leave độc lập.
- `POST /webhooks/livekit` xác minh authorization/checksum bằng `WebhookReceiver`. Các event participant join/leave và room finished cập nhật CallLog, duration và cleanup Redis theo hướng idempotent.
- Mapping `call:room:<roomName>` liên kết webhook LiveKit với call session và được gia hạn theo heartbeat.
