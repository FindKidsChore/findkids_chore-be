# Giải thích Luồng Code: Giao Việc Mới (UC_ChoreAdd)

Tài liệu này giúp bạn ôn tập để trả lời Hội đồng Bảo vệ khi bị hỏi: _"Code xử lý giao việc mới và lặp lại định kỳ nằm ở đâu? Phân nhánh lưu vào Database thế nào?"_

## 1. Giao Việc Mới (Chore Add)

- **Tên tính năng / Tên hàm xử lý chính**: Tính năng giao việc mới cho trẻ. Hàm xử lý chính là `createChore`.
- **Vị trí file**: [chore.service.ts: L38-L77](../../../../apps/nestjs-core/src/modules/chore/chore.service.ts#L38-L77)
- **Giải thích thuật toán / Kỹ thuật khó**:
  - **Phân nhánh lưu trữ (Branching Logic)**: Hệ thống sử dụng một thuật toán "nhánh rẽ" dựa trên `repeatConfig`. Việc lưu trực tiếp thành công việc vật lý (`AssignedChore`) hay lưu thành bản mẫu (`ChoreTemplate`) giúp hệ thống tránh bị rác dữ liệu. Cronjob (nhờ thư viện `bullmq` / nestjs-worker) sẽ chạy ngầm Just-in-time để đọc Template.
- **Luồng gọi (Call Flow)**:
  1. Phụ huynh gọi API `POST /chores`. `ChoreController` tiếp nhận và gọi sang `ChoreService.createChore()`.
  2. Hệ thống kiểm tra Payload.
  3. Nếu `repeatConfig` bị rỗng (null), tạo trực tiếp bản ghi vào bảng `AssignedChore` (status: `PENDING`).
  4. Nếu `repeatConfig` tồn tại, lưu cấu hình vào bảng `ChoreTemplate`.
  5. Bắn sự kiện qua `EventsGateway` để cập nhật UI Realtime.
