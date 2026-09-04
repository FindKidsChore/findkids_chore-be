# Cơ sở Lý thuyết: Truyền tải Video Real-time với WebRTC & LiveKit

## 1. WebRTC cơ bản

WebRTC (Web Real-Time Communication) là một dự án mã nguồn mở cung cấp khả năng giao tiếp thời gian thực qua API đơn giản. Nhờ WebRTC, các ứng dụng Web và Mobile có thể thực hiện gọi thoại, gọi video ngang hàng (P2P - Peer-to-Peer) mà không cần cài đặt plugin rườm rà.

### Vấn đề của WebRTC thuần túy

WebRTC thuần chỉ giải quyết bài toán truyền tải Media giữa 2 máy (P2P). Để 2 máy tính tìm thấy nhau, lập trình viên phải tự xây dựng một máy chủ Trung gian (Signaling Server) để trao đổi thông tin SDP (Session Description Protocol) và ICE Candidates. Việc này cực kỳ phức tạp khi số lượng người trong phòng gọi video tăng lên, dẫn đến tải trọng mạng bị tắc nghẽn (Mesh Topology).

## 2. Kiến trúc SFU (Selective Forwarding Unit)

Để giải quyết bài toán Video Group Call (Gọi nhóm), thay vì mô hình P2P Mesh (mọi người kết nối trực tiếp với nhau), người ta dùng máy chủ SFU.

- Mỗi người chỉ gửi (publish) 1 luồng Video/Audio duy nhất của mình lên Server SFU.
- Server SFU sẽ phân phối (route) luồng đó xuống cho tất cả những người còn lại trong phòng.
- Ưu điểm: Giảm thiểu tiêu thụ băng thông (Bandwidth) và CPU trên thiết bị Client, đặc biệt quan trọng với điện thoại di động của trẻ em.

## 3. LiveKit là gì?

**LiveKit** là một nền tảng mã nguồn mở hiện đại triển khai hoàn hảo kiến trúc SFU cho WebRTC. Nó cung cấp sẵn:

- **LiveKit Server**: Máy chủ SFU viết bằng Go, tối ưu hiệu năng cực cao.
- **Client SDK**: Cho React, React Native, iOS, Android, Unity.
- **Server SDK**: Cho Node.js, Python, Go.

### 3.1 Quy trình xác thực của LiveKit (JWT)

Thay vì tự làm Signaling Server, Backend (NestJS) của dự án chỉ đóng vai trò là Trạm Xác Thực (Auth Server).

1. Khi User muốn gọi điện, Mobile app gọi API lên NestJS: `GET /chat/call/token?roomName=...`.
2. NestJS thực hiện **Xác thực Không Khoan Nhượng (Zero Trust Security)** qua 2 bước:
   - **Tầng DynamoDB**: Kiểm tra User có thực sự là thành viên của luồng Chat (Thread) này không.
   - **Tầng PostgreSQL (Prisma)**: Ngăn chặn cuộc gọi chéo gia đình (Cross-family Attack). Chặn ngay lập tức nếu đối tượng gọi không có chung `familyId` với người gọi.
3. NestJS dùng thư viện `livekit-server-sdk` và Cặp khóa bí mật (API Key & Secret) để ký ra một chuỗi **Access Token (JWT)**, trong đó cấp quyền `canPublish`, `canSubscribe` cho User.
4. NestJS trả Token này về cho Mobile.
5. Mobile dùng Token này kết nối thẳng trực tiếp tới LiveKit Server để truyền Video.

Bằng cách này, luồng truyền dẫn Video (rất nặng) hoàn toàn được tách ly khỏi Backend NestJS, đảm bảo Backend không bị crash khi có quá nhiều cuộc gọi.
