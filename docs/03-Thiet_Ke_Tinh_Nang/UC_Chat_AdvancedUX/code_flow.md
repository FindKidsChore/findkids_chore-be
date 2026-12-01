# Code Flow: Tính năng Reply và Pin tin nhắn (Advanced UX)

Tài liệu này mô tả luồng thực thi của hai tính năng nâng cao trong module Chat: Phản hồi tin nhắn (Reply) và Ghim tin nhắn (Pin).

## 1. Tính năng Reply Tin nhắn

### A. Định dạng Dữ liệu (Schema & DTO)

Để hỗ trợ việc trả lời một tin nhắn cụ thể, chúng ta thêm trường `replyToMessageId` vào Schema và DTO.

- **Zod Schema (DTO)**: Cập nhật `SendMessageSchema` để nhận thêm `replyToMessageId`.
  - File: [`chat.dto.ts`](../../../apps/nestjs-core/src/modules/chat/dto/chat.dto.ts#L48-L51)
- **DynamoDB Schema**: Bổ sung `replyToMessageId` vào `FindKids_Chat` (Record Message).
  - File: [`chat.schema.ts`](../../../apps/nestjs-core/src/modules/chat/schemas/chat.schema.ts#L55-L58)

### B. Luồng thực thi

1. **Controller nhận Request**: API `POST /api/v1/chat/threads/:threadId/messages` nhận dữ liệu gửi lên từ FE, bao gồm `replyToMessageId`.
   - File: [`chat.controller.ts`](../../../apps/nestjs-core/src/modules/chat/chat.controller.ts#L102-L115)
2. **Service xử lý & Lưu DB**: Hàm `sendMessage` bóc tách `replyToMessageId` và chèn vào bản ghi mới lúc gọi `this.chatModel.create()`.
   - File: [`chat.service.ts`](../../../apps/nestjs-core/src/modules/chat/chat.service.ts#L113-L135)
3. **Phát sự kiện (Broadcast)**: Message kèm `replyToMessageId` được gửi qua Socket tới các thành viên khác bằng `broadcastNewMessage`.
   - File: [`chat.service.ts`](../../../apps/nestjs-core/src/modules/chat/chat.service.ts#L162-L172)

---

## 2. Tính năng Pin (Ghim) Tin nhắn

### A. Định dạng Dữ liệu (Schema & DTO)

Tin nhắn được ghim sẽ hiển thị ở đầu khung chat của **mọi thành viên**. Do đó, danh sách ID tin nhắn ghim được lưu trong **Thread Meta**.

- **Zod Schema (DTO)**: Trả về danh sách `pinnedMessageIds` trong `ChatThreadSchema`.
  - File: [`chat.dto.ts`](../../../apps/nestjs-core/src/modules/chat/dto/chat.dto.ts#L74-L77)
- **DynamoDB Schema**: Bổ sung kiểu dữ liệu `Set` chứa các String vào trường `pinnedMessageIds` của Thread Meta.
  - File: [`chat.schema.ts`](../../../apps/nestjs-core/src/modules/chat/schemas/chat.schema.ts#L79-L83)

### B. Luồng thực thi (Toggle Pin)

1. **Controller nhận Request**: API `PUT /api/v1/chat/threads/:threadId/messages/:messageId/pin` nhận tín hiệu yêu cầu ghim hoặc tháo ghim.
   - File: [`chat.controller.ts`](../../../apps/nestjs-core/src/modules/chat/chat.controller.ts#L164-L182)
2. **Service xử lý (Toggle Logic)**:
   - File: [`chat.service.ts`](../../../apps/nestjs-core/src/modules/chat/chat.service.ts#L438) (Hàm `togglePinMessage`)
   - **B1**: Lấy bản ghi Meta của Thread hiện tại.
   - **B2**: Kiểm tra xem `messageId` đã tồn tại trong Set `pinnedMessageIds` chưa. Nếu có thì xóa (Tháo ghim), nếu chưa thì thêm (Ghim mới).
   - **B3**: Cập nhật bản ghi Meta vào DynamoDB qua `this.chatModel.update()`.
3. **Đồng bộ Real-time (Socket)**:
   - Sau khi DB lưu thành công, Service gọi `this.eventsGateway.broadcastMessagePinned(threadId, pinnedSet)` để thông báo tới tất cả thiết bị đang mở luồng chat.
   - File Gateway: [`events.gateway.ts`](../../../apps/nestjs-core/src/modules/events/events.gateway.ts#L188-L197)

---

## 3. Các Thư viện liên quan (NPM Packages)

Các tính năng này hoàn toàn dựa vào hệ sinh thái hiện tại của module Chat:

- **`dynamoose`**: Lưu mảng bằng kiểu `Set` (`schema: [String]`) để tận dụng tính năng Set của DynamoDB.
- **`nestjs-zod`**: Ràng buộc validation cho `replyToMessageId` (`.optional().describe(...)`).
- **`socket.io`**: Phóng sự kiện đồng bộ `message_pinned_update` theo thời gian thực tới Room tương ứng.
