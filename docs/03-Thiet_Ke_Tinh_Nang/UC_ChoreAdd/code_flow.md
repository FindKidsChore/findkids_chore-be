# Giải thích Luồng Code: Giao Việc Mới (UC_ChoreAdd)

Tài liệu này giúp bạn ôn tập để trả lời Hội đồng Bảo vệ khi bị hỏi: _"Code xử lý giao việc mới và lặp lại định kỳ nằm ở đâu? Phân nhánh lưu vào Database thế nào?"_

## 1. Giao Việc Mới (Chore Add)

Mobile gửi `POST /api/v1/chores/batch` với `kidIds`, `requestId` và cấu hình nhiệm vụ. API [ChoreController](../../../apps/nestjs-core/src/modules/chore/chore.controller.ts) xác thực JWT, còn [ChoreService.createChoreBatch](../../../apps/nestjs-core/src/modules/chore/chore.service.ts) kiểm tra phụ huynh và tất cả hồ sơ bé trong gia đình. API chấp nhận 1–50 ID bé khác nhau.

1. PostgreSQL lưu khóa yêu cầu và toàn bộ bản ghi giao nhiệm vụ trong cùng giao dịch. Nếu một hồ sơ không hợp lệ hoặc ghi dữ liệu thất bại, giao dịch được hoàn tác.
2. Mỗi bé có bản ghi riêng để lưu tiến độ, minh chứng, kết quả duyệt và sao. Nhiệm vụ lặp có mẫu riêng cho từng bé. Lượt hôm nay được tạo ngay nếu ngày bắt đầu đã đến và trùng ngày lặp.
3. Sau khi ghi thành công, Core phát `chore_created` đến phòng gia đình và đưa thông báo cho từng bé vào BullMQ. Phản hồi `201` trả `assignedCount`.
4. Gửi lại cùng yêu cầu trả số bé đã giao. Dùng lại cùng khóa với nội dung khác trả `409`. Khóa được lưu trong `ChoreAssignmentBatch` theo gia đình, phụ huynh và mã yêu cầu.

Migration [`add_chore_assignment_batch`](../../../apps/nestjs-core/prisma/migrations/20261204100000_add_chore_assignment_batch/migration.sql) tạo bảng lưu khóa. API `POST /api/v1/chores` vẫn phục vụ các client giao từng bé.

- **Tên tính năng / Tên hàm xử lý chính**: Tính năng giao việc mới cho trẻ. Hàm xử lý chính là `createChore`.
- **Vị trí file**: [chore.service.ts: L39-L93](../../../apps/nestjs-core/src/modules/chore/chore.service.ts#L39-L93)
- **Giải thích thuật toán / Kỹ thuật khó**:
  - **Mô Hình Chuẩn Template & Instance (Mẫu & Thực thi)**: Hệ thống phân tách rõ ràng giữa bản ghi **Bản mẫu Template** (`repeatSchedule != null`, `baseChoreId: null`) lưu giữ quy tắc lặp và các bản ghi **Bản thực thi Instance** (`baseChoreId = template.id`, `repeatSchedule: null`, `status: PENDING`) được sinh ra hàng ngày để trẻ em làm và phụ huynh duyệt.
  - **Khởi tạo Instance Tức thì (Instant Instance Creation)**: Khi phụ huynh giao nhiệm vụ lặp lại mà ngày hôm nay thuộc lịch lặp, `createChore` ngoài việc lưu bản gốc Template sẽ tự động khởi tạo ngay 1 bản ghi Instance cho ngày hôm nay (`dueDate: endOfToday`), giúp bé thấy và thực hiện việc ngay lập tức mà không phải chờ Cronjob đêm.
  - **WebSocket** — `EventsGateway.emitToFamily` phát `chore_created` vào phòng gia đình. Mobile làm mới danh sách khi nhận sự kiện.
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
