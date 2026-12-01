# CONCEPT: GIAO TIẾP THỜI GIAN THỰC (WEBSOCKET & SOCKET.IO)

## 1. Hạn chế của HTTP thông thường

Giao thức HTTP/1.1 (REST API) hoạt động theo mô hình **Request-Response (Hỏi - Đáp)**. Tức là Client (Mobile App) phải chủ động hỏi "Có tin nhắn mới không?", thì Server mới trả lời "Có" hoặc "Không".

Nếu ứng dụng Chat dùng HTTP, điện thoại sẽ phải liên tục gửi request lên Server mỗi giây (Kỹ thuật Long-Polling / Short-Polling). Điều này gây ra 2 thảm họa:

- Tốn pin điện thoại khủng khiếp.
- Server bị quá tải (DDoS chính mình) vì phải nhận hàng triệu request rác (request không có dữ liệu mới).

## 2. WebSocket là gì?

WebSocket (WS) ra đời để giải quyết vấn đề trên. Nó thiết lập một kết nối **TCP 2 chiều (Bi-directional, Full-duplex)** giữ trạng thái mở liên tục giữa Client và Server.

- Client có thể gửi dữ liệu lên Server bất cứ lúc nào.
- Server cũng có thể **CHỦ ĐỘNG** đẩy (Push) dữ liệu xuống Client mà không cần Client phải hỏi.

## 3. Luồng Giao Tiếp (FE Emit - BE Emit)

Kiến trúc Full-Duplex này được thể hiện rõ rệt qua 2 luồng hoạt động chính:

### A. Frontend Bắn (Emit) & Backend Bắt (Subscribe)

- Dùng để báo cáo những sự kiện siêu tốc (VD: đang gõ phím).
- **Quy trình:**
  - FE gọi `socket.emit('typing', { threadId: '123' })`.
  - BE sử dụng Decorator `@SubscribeMessage('typing')` để hứng sự kiện.
  - Sau đó BE xử lý và có thể phát lại (Broadcast) cho những người khác trong phòng chat bằng lệnh `client.to(threadId).emit('typing', ...)`.

### B. Backend Chủ Động Bắn (Backend Emission)

- Dùng để thông báo có dữ liệu mới (Push Notification, tin nhắn mới, cập nhật điểm số) sau khi xử lý xong một tác vụ nghiệp vụ.
- **Quy trình (Ví dụ gửi tin nhắn):**
  - FE gọi REST API truyền thống (`POST /api/v1/chat/messages`) để gửi tin nhắn.
  - BE (`ChatService`) lưu tin nhắn vào CSDL (DynamoDB).
  - Ngay sau đó, BE gọi nhờ `EventsGateway` phát tín hiệu: `this.server.to(threadId).emit('receive_message', payload)`.
  - Trình duyệt/Mobile app của FE chỉ việc lắng nghe `socket.on('receive_message')` để nhận dữ liệu mới mà không cần kéo lại toàn bộ danh sách tin nhắn.

## 4. Vai trò của Socket.io trong dự án

Dự án FINDKIDS CHORE sử dụng thư viện **Socket.io** (chạy trên Node.js Gateway) để quản lý kết nối WebSocket.

### Các tính năng áp dụng:

1. **Phòng Chat Gia đình (Chat Rooms):**
   - Khi các thành viên trong gia đình mở App, Socket.io sẽ tự động đưa họ vào chung một "Phòng" (Room) có mã là `familyId`.
   - Khi bé gửi tin nhắn: `"Mẹ ơi con dọn nhà xong rồi!"`, tin nhắn đi lên Server qua Socket.io. Server lập tức gọi hàm `socket.to(familyId).emit(...)` để phát sóng (Broadcast) tin nhắn đó xuống thẳng điện thoại của Bố và Mẹ theo thời gian thực (Real-time).

2. **Cập nhật Vị trí (Real-time GPS Location):**
   - Tương tự như Chat, nếu phụ huynh muốn biết bé đang ở đâu, điện thoại bé có thể liên tục gửi tọa độ GPS (Ping) lên Socket.io, và Server sẽ push trực tiếp tọa độ đó sang bản đồ trên điện thoại của phụ huynh.

### Tại sao lại chọn Socket.io thay vì Native WebSocket?

- **Khả năng Fallback:** Ở một số mạng WiFi bị chặn cổng WebSocket, Socket.io sẽ tự động "hạ cấp" (fallback) xuống dùng HTTP Long-Polling để đảm bảo tin nhắn vẫn đến nơi.
- **Auto-reconnect:** Nếu trẻ em đi vào thang máy (mất mạng 4G), kết nối Socket bị đứt. Khi ra khỏi thang máy, Socket.io tự động kết nối lại và khôi phục các phòng Chat.
- **Room/Namespace Management:** Hỗ trợ sẵn API để chia phòng (Room), cực kỳ phù hợp với cấu trúc phân nhóm theo Gia đình (Family) của dự án.
- **Khả năng Scale-out cực mạnh nhờ RedisIoAdapter:** Cho phép chạy hàng chục máy chủ (instances) NestJS cùng lúc. Tin nhắn bắn vào instance này tự động đồng bộ (Pub/Sub) sang các instances khác.
- **Redis Presence:** Dễ dàng theo dõi trạng thái Online/Offline của hàng ngàn User mà không cần ghi liên tục vào CSDL chính.

## 5. Kiến trúc Đồng bộ Cache Hiện đại (Event-driven Cache Invalidation / Signal-to-Invalidate)

Trong hệ sinh thái ứng dụng di động ngày nay (React Native / Expo kết hợp **TanStack Query / React Query**), FINDKIDS CHORE áp dụng mô hình kiến trúc **Event-driven Cache Invalidation (hoặc Signal-to-Invalidate)** giữa WebSocket và Client State thay vì tự mutate cache trực tiếp:

### Cách hoạt động:

- **Socket.io đóng vai trò "Kênh Tín hiệu" (Signal Trigger):** Khi có thay đổi trên Server (ví dụ Bố/Mẹ duyệt việc xong, hoặc Bé nộp minh chứng mới), Server phát sự kiện (`chore_reviewed`, `chore_created`, `chore_updated`...) xuống Mobile App.
- **Client Invalidation & Canonical Refetch:** Khi nhận sự kiện từ Socket, App không tự cộng/trừ điểm hay chỉnh sửa state cục bộ một cách phỏng đoán. Thay vào đó, App lập tức thực hiện `queryClient.invalidateQueries()` để làm mới cache từ **Canonical API** (`GetFamilyChores`, `GetFamilyDetails`).

### Tại sao đây là chuẩn mực Best Practice cho FINDKIDS?

1. **Single Source of Truth (Nguồn chân lý duy nhất):** Server Database luôn là nơi quyết định chính xác trạng thái và số sao cuối cùng của bé, loại bỏ hoàn toàn hiện tượng **Client-Server State Drift** (lệch trạng thái giữa máy Bé và máy Bố Mẹ).
2. **Zero Memory/Cache Bug:** Tránh được các lỗi đồng bộ phức tạp khi có nhiều người dùng thao tác đồng thời hoặc kết nối mạng chập chờn.
3. **Tối ưu Network-efficiency:** Với đặc thù ứng dụng Quản lý việc nhà gia đình (tần suất sự kiện vài lần đến vài chục lần trong ngày), một request HTTP GET nhẹ để cập nhật toàn bộ dữ liệu chuẩn xác đem lại sự an toàn và ổn định tuyệt đối mà không hề gây tải mạng.
