# Giải thích Luồng Code: Giao Việc Mới (UC_ChoreAdd)

Tài liệu này giúp bạn ôn tập để trả lời Hội đồng Bảo vệ khi bị hỏi: _"Code xử lý giao việc mới và lặp lại định kỳ nằm ở đâu? Phân nhánh lưu vào Database thế nào?"_

## 1. Giao Việc Mới (Chore Add)

- **Tên tính năng / Tên hàm xử lý chính**: Tính năng giao việc mới cho trẻ. Hàm xử lý chính là `createChore`.
- **Vị trí file**: [chore.service.ts: L39-L93](../../../apps/nestjs-core/src/modules/chore/chore.service.ts#L39-L93)
- **Giải thích thuật toán / Kỹ thuật khó**:
  - **Mô Hình Chuẩn Template & Instance (Mẫu & Thực thi)**: Hệ thống phân tách rõ ràng giữa bản ghi **Bản mẫu Template** (`repeatSchedule != null`, `baseChoreId: null`) lưu giữ quy tắc lặp và các bản ghi **Bản thực thi Instance** (`baseChoreId = template.id`, `repeatSchedule: null`, `status: PENDING`) được sinh ra hàng ngày để trẻ em làm và phụ huynh duyệt.
  - **Khởi tạo Instance Tức thì (Instant Instance Creation)**: Khi phụ huynh giao nhiệm vụ lặp lại mà ngày hôm nay thuộc lịch lặp, `createChore` ngoài việc lưu bản gốc Template sẽ tự động khởi tạo ngay 1 bản ghi Instance cho ngày hôm nay (`dueDate: endOfToday`), giúp bé thấy và thực hiện việc ngay lập tức mà không phải chờ Cronjob đêm.
  - **Phát Kép Sự Kiện Thời Gian Thực (Dual-Emit WebSocket)**: Khi nhiệm vụ được tạo, `ChoreService` gọi `EventsGateway.emitToFamily(familyId, 'chore_created', payload)` ([events.gateway.ts: L123-L133](../../../apps/nestjs-core/src/modules/events/events.gateway.ts#L123-L133)). Gateway vừa phát sự kiện vào Room gia đình (`server.to(familyId).emit`), vừa phát fallback/broadcast toàn cục kèm `familyId` trong payload để đảm bảo 100% Client di động (Mobile App) nhận được sự kiện ngay lập tức.
  - **Hàng đợi Thông báo (BullMQ Push Queue)**: Đồng thời gửi job `queuePush` vào BullMQ thông báo tới thiết bị của bé với lời nhắn thân thiện: `"[Tên bé] ơi, [Tên bố/mẹ] vừa thêm nhiệm vụ mới hãy vào xem nhé"`.
- **Luồng gọi (Call Flow)**:
  1. Phụ huynh gọi API `POST /api/v1/chores`. `ChoreController` tiếp nhận và gọi sang `ChoreService.createChore()` ([chore.service.ts: L39](../../../apps/nestjs-core/src/modules/chore/chore.service.ts#L39)).
  2. Hệ thống kiểm tra xác thực và sự tồn tại của Phụ huynh (`Role.PARENT`) và Bé (`Role.KID`) trong cùng gia đình (`familyId`).
  3. Tạo bản ghi Mẫu Template mới vào bảng `AssignedChore` trong PostgreSQL qua Prisma (status: `PENDING`), lưu trữ `repeatSchedule`.
  4. Nếu ngày khởi tạo khớp lịch lặp, tự động tạo thêm bản ghi Instance thực thi cho ngày hôm nay (`baseChoreId = template.id`, `status: PENDING`).
  5. Phát sự kiện WebSocket `'chore_created'` qua `EventsGateway.emitToFamily()` để cập nhật UI Realtime cho cả gia đình.
  6. Đẩy tin nhắn Push Notification vào hàng đợi BullMQ (`NotificationService.queuePush()`).

## 2. Lấy Danh Sách Việc Nhà Cho Bé (Get Kid Chores)

- **Tên tính năng / Tên hàm xử lý chính**: Lấy toàn bộ danh sách việc nhà được giao cho một trẻ em trong gia đình. Hàm xử lý chính là `getKidChores`.
- **Vị trí file**: [chore.service.ts: L131-L136](../../../apps/nestjs-core/src/modules/chore/chore.service.ts#L131-L136)
- **Giải thích thuật toán / Kỹ thuật khó**:
  - **Đồng bộ Nhiệm vụ Lặp lại**: Không sử dụng điều kiện lọc cứng `repeatSchedule: { equals: Prisma.DbNull }`. Hệ thống cho phép trả về đầy đủ toàn bộ nhiệm vụ của bé (`where: { familyId, kidId }`), giúp Client kiểm soát chính xác lịch trình cả việc một lần và định kỳ lặp lại.
- **Luồng gọi (Call Flow)**:
  1. Client gọi API `GET /api/v1/chores/kid/:kidId`.
  2. `ChoreController` gọi `ChoreService.getKidChores(familyId, kidId)` ([chore.service.ts: L131](../../../apps/nestjs-core/src/modules/chore/chore.service.ts#L131)).
  3. Prisma thực thi câu lệnh SQL `SELECT` từ bảng `AssignedChore` lọc theo `familyId` và `kidId`, sắp xếp tăng dần theo hạn chót `orderBy: { dueDate: 'asc' }`.
  4. Trả về danh sách nhiệm vụ cho Client.

## Thư viện sử dụng (NPM Packages)

- **`@prisma/client`**: Đóng vai trò là ORM cốt lõi của toàn bộ dự án. Cung cấp API tương tác với CSDL PostgreSQL cực kỳ an toàn về kiểu dữ liệu (Type-Safe). Được thiết kế riêng để tận dụng cơ chế Giao dịch (Transaction - ACID) của DB, giúp rollback toàn bộ quá trình nếu xảy ra lỗi giữa chừng. Tích hợp sẵn Connection Pooling tối ưu kết nối.
