# Code Flow: Chat Gamification & Social Loop

Tài liệu mô tả luồng mã nguồn và giải thích thư viện của tính năng Gamification, Social Loop (Tin nhắn hệ thống, Family Promises, AI Recap).

## Thư viện NPM sử dụng

- **@nestjs/event-emitter**: Dùng để giao tiếp In-process (Observer Pattern) giữa `ChoreModule` và `ChatModule`. Giúp decouple logic chat khỏi logic việc nhà.
- **@nestjs/bullmq** & **bullmq**: Dùng để quản lý Background Jobs (CronJobs) cho tính năng AI Recap chạy vào 21:00 hàng ngày.
- **nestjs-dynamoose**: Dùng để thao tác với DynamoDB, lưu trữ dữ liệu Message và META# của luồng chat.
- **uuid**: Dùng để tạo ID ngẫu nhiên cho tin nhắn.

## 1. Social Loop: Nộp Việc Nhà (Submit Chore)

- Trẻ em gọi API POST `/chores/submit`. Request được xử lý tại `ChoreService.submitChore()`.
- Nếu submit thành công, [ChoreService (chore.service.ts)](../../../../apps/nestjs-core/src/modules/chore/chore.service.ts) phát ra sự kiện `chore.submitted` thông qua `EventEmitter2`.
- [ChatService (chat.service.ts)](../../../../apps/nestjs-core/src/modules/chat/chat.service.ts) lắng nghe sự kiện bằng `@OnEvent('chore.submitted')`, tạo tin nhắn nội dung thông báo có người nộp bài và gọi `this.sendMessage` với type `SYSTEM`.

## 2. Social Loop & Promises: Duyệt Việc Nhà (Approve Chore)

- Phụ huynh gọi API POST `/chores/approve`. Cập nhật Database Transaction được xử lý tại `ChoreService.executeApproveChoreTransaction()`.
- [ChoreService (chore.service.ts)](../../../../apps/nestjs-core/src/modules/chore/chore.service.ts) phát ra sự kiện `chore.approved`.
- [ChatService (chat.service.ts)](../../../../apps/nestjs-core/src/modules/chat/chat.service.ts) xử lý tại `@OnEvent('chore.approved')`:
  - Gửi tin nhắn chúc mừng (SYSTEM).
  - Lấy thông tin `starBalance` của bé từ PostgreSQL.
  - Lấy thông tin `META#` của Thread từ DynamoDB.
  - Nếu tồn tại `pinnedPromiseId` và `starBalance >= promiseTargetStars`, hệ thống bắn thêm tin nhắn nhắc nhở Lời Hứa đã hoàn thành.
  - Update DynamoDB, set `pinnedPromiseId = null` để tháo ghim.

## 3. Tạo Lời hứa (Family Promises)

- Khi gửi tin nhắn dạng `PROMISE` kèm `metadata.targetStars`, API tại [chat.controller.ts](../../../../apps/nestjs-core/src/modules/chat/chat.controller.ts) truyền `metadata` vào `ChatService.sendMessage()`.
- Trong `sendMessage()`, nếu `type === 'PROMISE'`, hệ thống sẽ ghim ID tin nhắn đó vào bản ghi `META#` trong DynamoDB cùng với số sao mục tiêu.

## 4. Daily AI Recap (Bản tin 21:00)

- Khi khởi động ứng dụng, [ChatService (chat.service.ts)](../../../../apps/nestjs-core/src/modules/chat/chat.service.ts) đăng ký một cronjob chạy lúc 21:00 bằng `@InjectQueue('recap')`.
- Tới 21:00, [RecapProcessor (recap.processor.ts)](../../../../apps/nestjs-core/src/modules/chat/recap.processor.ts) kích hoạt:
  - Lặp qua danh sách gia đình (Family).
  - Tìm các việc nhà hoàn thành trong ngày (trong bảng `AssignedChore`).
  - Gọi qua gRPC tới [AiService (ai.service.ts)](../../../../apps/nestjs-core/src/modules/ai/ai.service.ts) để sinh bản tin `generateFamilyRecap()`.
  - Bên phía Python FastAPI, module [ai_service.py](../../../../apps/fastapi-ai/app/grpc_server/ai_service.py) tiếp nhận và sinh text tổng hợp vui nhộn (Mock logic).
  - Gửi nội dung bản tin vào group gia đình dưới dạng tin nhắn `SYSTEM`.
