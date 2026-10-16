# Code Flow: Gọi thoại/video gia đình bằng LiveKit

## Thành phần chính

- [`EventsGateway.handleCallInitiate`](../../../apps/nestjs-core/src/modules/events/events.gateway.ts#L175): xác thực payload bằng danh tính JWT, tìm người nhận cùng gia đình và phát `call_incoming` vào room cá nhân.
- [`EventsGateway.handleCallAccept`](../../../apps/nestjs-core/src/modules/events/events.gateway.ts#L257): áp dụng nguyên tắc “người nhận đầu tiên thắng”, giải phóng busy state của các thiết bị chưa nhận và đồng bộ `call_accepted`.
- [`EventsGateway.handleCallReject`](../../../apps/nestjs-core/src/modules/events/events.gateway.ts#L301): ghi nhận từ chối; cuộc gọi nhóm chỉ kết thúc khi mọi người nhận đều từ chối.
- [`EventsGateway.handleCallEnd`](../../../apps/nestjs-core/src/modules/events/events.gateway.ts#L344): phát `call_ended` và xóa session/busy keys khỏi Redis.
- [`CallController.getToken`](../../../apps/nestjs-core/src/modules/call/call.controller.ts#L65): kiểm tra membership DynamoDB và `familyId` trước khi cấp token.
- [`CallService.generateToken`](../../../apps/nestjs-core/src/modules/call/call.service.ts#L31): ký LiveKit JWT với quyền join, publish và subscribe.

## Luồng xử lý

1. Mobile xin quyền microphone/camera và gọi REST API lấy token.
2. `CallController` xác minh người dùng thuộc thread và không gọi chéo gia đình.
3. Mobile sinh `callId`, giữ token trong Zustand thay vì route URL, rồi emit `call_initiate`.
4. `EventsGateway` không tin thông tin caller từ client; danh tính được lấy từ JWT đã gắn trên socket.
5. Redis lưu `call:session:<callId>` và `call:active:user:<userId>` với TTL để chống gọi trùng và tự phục hồi khi client mất kết nối.
6. Người nhận accept/reject; Gateway xác thực participant trước khi forward trạng thái.
7. Media đi trực tiếp giữa Mobile và LiveKit SFU. NestJS chỉ làm signaling và cấp quyền nên không gánh băng thông media.
8. Khi cancel/end/timeout, hai phía disconnect và giải phóng native audio session cùng Redis keys.

## Thư viện NPM

- `socket.io`: signaling realtime và room cá nhân `USER#<userId>`.
- `ioredis`: lưu session cuộc gọi, TTL và busy state dùng chung giữa nhiều NestJS instance.
- `livekit-server-sdk`: ký access token theo mô hình Zero Trust.
- `@nestjs/websockets`: khai báo các handler `@SubscribeMessage`.
- `@prisma/client`: xác minh thành viên cùng `familyId`.

## Các nhánh lỗi

- Không thuộc thread/gia đình: REST API trả `403` hoặc signaling trả `call_error`.
- Người nhận đang bận: trả `call_busy`.
- Không phản hồi trong 30 giây: Mobile phát `call_cancel` và chuyển `MISSED`.
- Mất kết nối LiveKit hoặc lỗi media device: FE chuyển `FAILED`, cleanup và hiển thị thông báo thân thiện.

## Bảo vệ cạnh tranh

- Caller, recipient và quyền accept được khóa bằng Redis `SET EX NX`, nên nhiều NestJS instance vẫn chỉ cho một phiên chiếm trạng thái busy và một người thắng group call.
- Mỗi lượt từ chối dùng key riêng theo `callId/userId`, tránh lost update khi nhiều thành viên từ chối đồng thời.
- Accept, reject và cancel chỉ hợp lệ khi session còn `RINGING`; packet đến trễ không thể ghi đè phiên đã `CONNECTED`.
