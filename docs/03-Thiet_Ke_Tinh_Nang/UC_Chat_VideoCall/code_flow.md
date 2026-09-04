# Code Flow: Hệ thống Gọi Video (LiveKit WebRTC)

Tài liệu này giải thích chi tiết luồng xử lý code dựa trên các file đã được thiết kế và cập nhật trong Use Case **Video Call (WebRTC)**.

## 1. Tích hợp Gọi điện Video/Audio (LiveKit)

Cung cấp Token xác thực cho WebRTC SDK ở phía Client.

- File: [call.service.ts](../../../apps/nestjs-core/src/modules/call/call.service.ts) và [call.controller.ts](../../../apps/nestjs-core/src/modules/call/call.controller.ts)
- Hàm: `getToken` (Controller) -> `generateToken` (Service)
- **Chi tiết luồng bảo mật (Zero Trust):**
  1. `CallController` nhận request `GET /chat/call/token?roomName=...` kèm JWT.
  2. Bóc tách `threadId` từ `roomName`.
  3. **Kiểm tra cấp 1 (DynamoDB)**: Gọi `ChatService.verifyUserInThread` để đảm bảo User thực sự nằm trong luồng chat.
  4. **Kiểm tra cấp 2 (PostgreSQL)**: Ngăn chặn cuộc gọi chéo gia đình.
     - Nếu gọi nhóm (`FAMILY#`): Đảm bảo `roomName` khớp với `familyId` của User.
     - Nếu gọi đơn (`USER#`): Dùng `PrismaService` query User đối diện, đảm bảo cả 2 có chung `familyId`.
  5. Trích xuất thành công -> Chuyển sang `CallService`.
  6. Khởi tạo đối tượng `AccessToken` (từ `livekit-server-sdk`) với `LIVEKIT_API_KEY` và `LIVEKIT_API_SECRET`.
  7. Phân quyền (Grant) cho token: `roomJoin: true, room: roomName, canPublish: true, canSubscribe: true`.
  8. Trả về JWT Token và `wsUrl` cho Frontend tự kết nối tới LiveKit.

## Các thư viện NPM sử dụng

- `livekit-server-sdk`: SDK chính thức của LiveKit dùng để tạo Access Token bảo mật cho WebRTC.
