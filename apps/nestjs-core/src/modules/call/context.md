# CALL MODULE CONTEXT (WebRTC)

## 0. Tài liệu Thiết kế (Docs)

- **Thiết kế Chi tiết**: [UC_Chat_VideoCall](../../../../../../docs/03-Thiet_Ke_Tinh_Nang/UC_Chat_VideoCall/) (Code Flow, Sequence Diagram, Zero Trust Logic).
- **Cơ sở Lý thuyết**: [LiveKit WebRTC Concept](../../../../../../docs/01-Co_So_Ly_Thuyet/12-livekit-webrtc-concept.md).

## 1. Mô tả Module

`CallModule` là trung tâm xử lý các cuộc gọi Video/Audio (WebRTC) của hệ thống. Thay vì tự quản lý đường truyền Peer-to-Peer phức tạp và tốn tài nguyên, dự án sử dụng nền tảng **LiveKit** (Mã nguồn mở) làm SFU (Selective Forwarding Unit) Server.

Vai trò của `CallModule` là **Cấp phép (Gác cổng)**. Module này sẽ xác thực danh tính, kiểm tra quyền hạn, và sinh ra một chuỗi JWT Access Token (bằng SDK `livekit-server-sdk`) để Frontend có thể trực tiếp kết nối tới LiveKit Server.

## 2. Luồng Dữ liệu (Data Flow)

- **Gọi API Lấy Token (`GET /api/v1/chat/call/token?roomName=...`)**:
  - Máy khách gửi yêu cầu lấy token tham gia phòng, kèm JWT chứng thực.
  - `CallController` bóc tách `threadId` từ `roomName` (VD: `thread:FAMILY#123` -> `FAMILY#123`).
  - Hệ thống kiểm tra trong DynamoDB (thông qua `ChatService`) xem người dùng có thực sự là thành viên của Thread này không.
  - Áp dụng **Zero Trust Security**: Chặn các nỗ lực truy cập gọi chéo gia đình (Cross-family):
    - Nếu gọi nhóm: Kiểm tra `roomName` có khớp với `familyId` của User không.
    - Nếu gọi 1-1: Kiểm tra User đối diện (trong `roomName`) có cùng chung `familyId` không bằng Prisma.
  - `CallService` sinh Token với các quyền (Grant): `roomJoin`, `canPublish`, `canSubscribe`.
  - Trả về Token kèm theo `wsUrl` của LiveKit Server cho Frontend tự kết nối.

## 3. Những lưu ý kỹ thuật (Gotchas/Security)

- **Độc Lập Kéo Khéo (Clean Architecture)**: `CallModule` được tách ra hoàn toàn khỏi `ChatModule` để tránh vi phạm Single Responsibility Principle và Circular Dependency.
- **Zero Trust Security**: Việc phân quyền truy cập phòng được kiểm tra rất nghiêm ngặt ở 2 tầng: CSDL Chat (DynamoDB) và CSDL Người dùng (PostgreSQL).
- **Môi trường (Env)**: Phải cấu hình đủ 3 biến môi trường để LiveKit SDK hoạt động:
  - `LIVEKIT_API_KEY`
  - `LIVEKIT_API_SECRET`
  - `LIVEKIT_URL`

## 4. Tình trạng (TODOs)

- **ĐÃ XONG**: Tích hợp SDK LiveKit.
- **ĐÃ XONG**: API cấp phát Token với luồng Security Zero Trust chặt chẽ.
- **ĐÃ XONG**: JSDoc và Swagger Documentation.
- **ĐÃ XONG (Mới nhất)**: Sửa định dạng thread gia đình thành `FAMILY_<familyId>` đồng nhất với `ChatService`; token chỉ được cấp sau khi vượt qua kiểm tra membership DynamoDB và cô lập `familyId`.
- **ĐÃ XONG (Mới nhất)**: Mobile không còn truyền LiveKit token trong query URL; token chỉ tồn tại tạm thời trong Zustand trong suốt phiên gọi.
