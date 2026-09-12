# CHAT MODULE CONTEXT

## 0. Tài liệu Thiết kế (Docs)

- **Thiết kế Chi tiết**: [UC_Chat_SendMessage](../../../../../../docs/03-Thiet_Ke_Tinh_Nang/UC_Chat_SendMessage/) (Code Flow, Sequence Diagram, DynamoDB Mechanism).
- **Báo cáo Chuyên sâu**: [Chat DynamoDB & LiveKit](../../../../../../docs/04-Bao_Cao_Chuyen_Sau/12-module-chat-dynamodb-livekit.md).

## 1. Mô tả Module

Module `ChatService` quản lý toàn bộ nghiệp vụ nhắn tin (Chat) của các thành viên trong gia đình (Direct Message & Group Chat).
Điểm đặc biệt của module này là **sử dụng DynamoDB** với mô hình **Single-Table Design** thay vì PostgreSQL để lưu trữ dữ liệu. Điều này giúp hệ thống đạt hiệu năng đọc/ghi tin nhắn theo thời gian thực (Real-time) cực nhanh với chi phí tối ưu nhất, phục vụ tốt cho tính năng Socket.io sau này.

## 2. Luồng Dữ liệu (Data Flow)

- **Lấy danh sách các luồng chat (`GET /api/v1/chat/threads`)**:
  - Truy vấn vào DynamoDB với Partition Key (PK) là `USER#<userId>`.
  - API trả về danh sách các ThreadID mà user đang tham gia, kèm theo số lượng tin nhắn chưa đọc (`unreadCount`).
- **Phân trang danh sách tin nhắn (`GET /api/v1/chat/threads/:threadId/messages`)**:
  - Truy vấn danh sách tin nhắn bằng PK: `THREAD#<threadId>` và Sort Key (SK) bắt đầu bằng `MSG#`. Hỗ trợ phân trang qua `lastKey`.
- **Gửi tin nhắn (`POST /api/v1/chat/threads/:threadId/messages`)**:
  - Client có thể gửi `TEXT`, `IMAGE`, `AUDIO`, `VIDEO` hoặc hệ thống tự động sinh `SYSTEM`, `PROMISE` messages.
  - Lưu tin nhắn mới vào PK: `THREAD#<threadId>` và SK: `MSG#<timestamp>#<messageId>`.
  - Cập nhật thông tin Meta (Tin nhắn mới nhất, `lastMessageSenderId`) vào SK: `META#`.
  - (Đối với tin nhắn Ảnh, Client tự gọi API `upload` để lấy presigned URL đẩy lên S3, sau đó gửi URL đó vào `content`).
- **Đánh dấu đã đọc (`PUT /api/v1/chat/threads/:threadId/read`)**:
  - Cập nhật record `USER#<userId> | THREAD#<threadId>`: Đặt `unreadCount = 0` và lưu lại `lastReadMessageId`.
  - Hỗ trợ tracking `readReceipts` và tự động nhảy số `unreadCount` cho cả Chat Nhóm Gia đình (bằng cách fetch userIds qua Prisma) và Chat 1-1.
- **Gửi tin nhắn hệ thống nội bộ (`POST /api/v1/chat/internal/system-message`)**:
  - Endpoint dành riêng cho các microservice khác (VD: `nestjs-worker`) gọi vào để yêu cầu `nestjs-core` gửi tin nhắn `SYSTEM` (VD: Bản tin Recap 21:00).

## 3. Những lưu ý kỹ thuật (Gotchas/Security)

- **DynamoDB Single-Table Design**: Tên bảng được cấu hình là `findkids_chat`. Tất cả các thực thể (Message, Thread Meta, User Status) đều chung một bảng.
- **Logic hiển thị Meta**: Hiện tại record `USER#<userId>` không chứa thông tin tên nhóm, ảnh đại diện hay tin nhắn cuối cùng (`lastMessage`). Để giải quyết, API `getThreads` sử dụng hàm `BatchGetItem` để fetch thêm thông tin từ các record `META#` tương ứng và ghép (merge) vào danh sách trả về.
- **Dynamoose**: Sử dụng thư viện `nestjs-dynamoose`. Tính năng `create: true` được bật để bảng tự khởi tạo nếu chưa có.

## 4. Tình trạng (TODOs)

- **ĐÃ XONG**: Setup Cấu trúc bảng (Schema), DTOs (có validation & comment chuẩn Zod Swagger).
- **ĐÃ XONG**: Các API CRUD cơ bản (getThreads, getMessages, sendMessage, markAsRead).
- **ĐÃ XONG**: Bổ sung tính năng lưu `lastReadMessageId`.
- **ĐÃ XONG**: Sửa lỗi hiển thị Read Receipts và tăng `unreadCount` cho Chat Nhóm Gia đình (sử dụng Prisma để query `familyId`).
- **ĐÃ XONG**: Tích hợp Socket.io để bắn sự kiện tin nhắn mới, đang gõ, đã đọc (Real-time).
- **ĐÃ XONG**: Tách toàn bộ logic Call (Video/Audio) sang module độc lập `CallModule` để đảm bảo Single Responsibility.
- **ĐÃ XONG**: Cập nhật logic hàm `getThreads` sử dụng `BatchGetItem` để lấy đủ dữ liệu Meta (`lastMessage`, `lastMessageAt`, `lastMessageSenderId`).

## 5. Tiêu chuẩn Code (JSDoc)

- Toàn bộ hàm Controller, Service đã được gắn comment chuẩn TSDoc/JSDoc.
- Các API DTO đã được tích hợp `.describe()` cho `nestjs-zod` tự động sinh tài liệu Swagger chuẩn xác.

## 6. Kiến trúc Hướng Sự kiện (Event-Driven Architecture)

- Thay vì gọi trực tiếp giữa các Service gây phụ thuộc vòng (Circular Dependency), module sử dụng `@nestjs/event-emitter`.
- `ChatService` đóng vai trò **Subscriber** (Bắt sóng sự kiện):
  - `@OnEvent('family.created')`: Lắng nghe khi `AuthService` tạo gia đình mới ➔ Tự động khởi tạo Thread `META#` và nối Phụ huynh vào Nhóm gia đình mặc định trên DynamoDB.
  - `@OnEvent('family.member.added')`: Lắng nghe khi `FamilyService` tạo Profile bé ➔ Tự động nối `userId` của bé vào Nhóm gia đình mặc định.
- **Family Promises (Gamification)**:
  - `PromiseListener` lắng nghe `ledger.stars.added` và `chore.approved` để cập nhật tiến độ (Progress) cho các Lời hứa gia đình (Khế ước) tự động ngầm.
  - Tích hợp BullMQ (`ai-intent` queue) thông qua `IntentListener` để đẩy tin nhắn sang `nestjs-worker` nhận diện ý định "Lời hứa" bằng AI (Gemini). Lọc tĩnh (Pre-filter Regex) được xử lý ngay trong `ChatService.sendMessage` để tiết kiệm tài nguyên.
