# CALL MODULE CONTEXT (WebRTC)

## Từ chối cuộc gọi qua HTTP trên màn hình khóa

- `POST /chat/call/:callId/reject` dùng JWT, params/response Zod dùng chung trong `packages/ts-types/src/call.schema.ts`. Response `{ rejected: boolean }`; cuộc gọi đã kết thúc trả `false`, không tạo lại phiên. Người ngoài danh sách được mời, người gọi hoặc sai gia đình bị từ chối quyền.
- Controller lấy `sub/id` và `familyId` từ phiên server rồi gọi `EventsGateway.rejectCallForUser`, dùng chung với Socket `call_reject`. Giữ việc phát `call_rejected` cho caller, cập nhật CallLog và dọn busy state. Participant đã join không thể dùng reject thay cho leave/end; retry lời mời nhóm đã từ chối không dọn lock của cuộc gọi mới.
- Mobile gửi HTTP ngay khi có auth, kể cả Socket mất kết nối ở màn hình khóa; chỉ xóa pending action sau khi HTTP xác nhận. Lỗi mạng giữ pending và thử lại trong hạn chuông, không lưu thêm credentials native.
- Export contract bằng `node apps/nestjs-core/scripts/export-call-actions-openapi.cjs` sau build Core. Sinh client qua `npm run generate:api:call-actions` ở Mobile. Triển khai Core có endpoint trước khi cài APK mới; không cần migration.
- Direct accept/reject dùng chung Redis `SET NX` decision; sau reject giữ marker theo `callId` đến hết TTL để accept đã đọc snapshot cũ không hồi sinh phiên. `npm run test:call-actions:redis --workspace=apps/nestjs-core` chạy các ca này với Redis local `127.0.0.1:6379`, mock PostgreSQL/notification transports và dọn đúng các key fixture.

## 0. Tài liệu Thiết kế (Docs)

- **Xử lý cuộc gọi trên màn hình khóa Android**: [Nguyên nhân, giải pháp FE/BE, phát hành và kiểm thử](../../../../../docs/04-Bao_Cao_Chuyen_Sau/13-android-lock-screen-calls.md). Phân biệt kết quả đã kiểm chứng trên A51 với các tình huống còn cần kiểm tra.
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
