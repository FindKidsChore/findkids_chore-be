# CHORE MODULE CONTEXT

## 1. Mô tả Module

Quản lý các nghiệp vụ liên quan đến Việc nhà (Chore) của ứng dụng FindKids Chore.

## 2. Luồng Dữ liệu (Data Flow)

- **Giao việc & Khởi tạo (Create Chore / Template & Instance Model):**
  - Parent (Phụ huynh) giao việc cho Kid thông qua `POST /chores`. Dữ liệu ghi vào bảng `AssignedChore`. Đồng thời đẩy tin nhắn vào BullMQ (`NotificationService.queuePush`) để gửi Push về máy bé.
  - **Mô hình Template & Instance cho Nhiệm vụ Lặp lại (`repeatSchedule != null`):**
    - Bản mẫu Template (`repeatSchedule != null`, `baseChoreId: null`): Đóng vai trò làm quy tắc lịch lặp, không thay đổi trạng thái hoàn thành.
    - Bản thực thi Instance (`baseChoreId = template.id`, `repeatSchedule: null`, `dueDate: endOfToday`): Đóng vai trò là nhiệm vụ thực tế cho bé thực hiện và phụ huynh duyệt (`PENDING` ➔ `WAITING_APPROVAL` ➔ `APPROVED`/`REJECTED`).
    - **Tạo Instance Tức thì (`createChore`):** Ngay khi Phụ huynh tạo một nhiệm vụ lặp mới ("Mỗi ngày" / "Ngày cụ thể") mà ngày hôm nay nằm trong lịch lặp, `createChore` tự động khởi tạo luôn 1 bản ghi Instance cho ngày hôm nay (`status: PENDING`), cho phép bé thấy và làm ngay trong ngày mà không phải chờ Cronjob lúc 00:00 đêm.
- Kid báo cáo hoàn thành qua `PUT /chores/:id/submit`.
  - Nếu `requireProof = true`:
    - Nếu `aiReview = true`: Gửi gọi gRPC `AnalyzeChoreImage` tới `fastapi-ai` (port 50051).
      - Nếu AI trả về `isApproved = true`: Tự động gọi Transaction duyệt và cộng sao. Socket.io gửi event `chore_submitted` về máy Parent. Đẩy Push Notification báo cho Parent biết AI đã tự động duyệt.
      - Nếu AI trả về `isApproved = false` và `confidence < 0.8` hoặc có lỗi gọi gRPC (Timeout/Disconnect): Fallback chuyển về `WAITING_APPROVAL`, chờ phụ huynh duyệt thủ công. Gửi event `chore_submitted` và đẩy Push báo Parent vào kiểm tra.
      - Nếu AI trả về `isApproved = false` và `confidence >= 0.8`: Chuyển trạng thái `REJECTED`, ghi `parentFeedback` từ AI. Socket.io gửi event `chore_submitted` về máy Parent kèm feedback lỗi.
  - Nếu `requireProof = false`: Chuyển sang trạng thái `WAITING_APPROVAL` thay vì tự động duyệt, chờ phụ huynh kiểm tra duyệt thủ công. Gửi event `chore_submitted` kèm `kidName` và đẩy Push báo cho Phụ huynh với từ khóa chuẩn "Phụ huynh".
- Parent duyệt qua `PUT /chores/:id/review`.
  - Nếu `APPROVED`: Chạy **Transaction SQL** để đổi trạng thái `APPROVED`, cộng `starsReward` vào `starBalance` của bé, và ghi một bản ghi vào bảng `Transaction` với type là `EARN`. Socket.io phát event `chore_reviewed` (status: APPROVED) sang máy bé. Đẩy Push Notification báo tin vui cho bé.
  - Nếu `REJECTED`: Đổi trạng thái thành `REJECTED`, cập nhật `parentFeedback`. Socket.io phát event `chore_reviewed` (status: REJECTED). Đẩy Push báo bé làm lại.

## 3. Những lưu ý kỹ thuật (Gotchas/Security)

- Quá trình cộng sao (Tặng điểm thưởng) bắt buộc phải nằm trong một **Prisma $transaction** (`executeApproveChoreTransaction`) để đảm bảo tính toàn vẹn dữ liệu: Tiền không bị cộng mà chore chưa được update, hoặc ngược lại.
- Dữ liệu Chore thuộc về một `familyId`. Phải query bằng `familyId` trong mọi API để tránh lộ dữ liệu nhà khác (Multi-tenant isolation).
- **Socket.io Gateway** (`EventsGateway`) được cấu hình để gửi notification theo room là `familyId`. Khi connect, client bắt buộc gửi JWT Token hợp lệ thì mới được join vào Room tương ứng.
- **Truy vấn JSON Field trong Prisma:** Bảng Chore có trường `repeatSchedule` kiểu `Json?`. Khi muốn query/filter các bản ghi có giá trị null ở trường này, **BẮT BUỘC** phải dùng hằng số `Prisma.DbNull` hoặc `Prisma.JsonNull` thay vì dùng kiểu `null` nguyên thủy của JavaScript/TypeScript. Nếu không, trình biên dịch TS sẽ báo lỗi "Type 'null' is not assignable to type 'InputJsonValue'".
- **Bảo lưu dữ liệu lịch sử & Định hướng tính năng Xóa:** Bảo lưu trọn vẹn dữ liệu thực tế của các bản ghi Instance trong quá khứ để phục vụ tính điểm rèn luyện, báo cáo và chuỗi Streak. Định hướng cho tính năng Xóa nhiệm vụ lặp lại: Cung cấp 2 lựa chọn "Xóa ngày hiện tại" (chỉ xóa/hủy Instance của ngày đó) hoặc "Xóa từ ngày hiện tại và các ngày tiếp theo" (cập nhật ngày kết thúc / xóa Template gốc).

## 4. Tình trạng (TODOs)

- Đã hoàn thiện (Phase 4): Tích hợp luồng AI Review qua gRPC tới `fastapi-ai` với mô hình YOLOv8 thực tế. Đã viết đủ Unit Test (Jest) độ phủ 100% cho luồng.
- **ĐÃ XONG**: Tính năng Lặp lại (Repeat Schedule) được xử lý song song bởi Cronjob (`ChoreCronModule` trên `nestjs-worker` sinh nhiệm vụ tự động lúc 00:00 hằng ngày) và khởi tạo Instance ngay lập tức trong ngày tại API `POST /chores` nếu hôm nay nằm trong lịch lặp.
- **ĐÃ XONG**: Hoàn thiện tài liệu API (Swagger Exceptions) - Bổ sung đầy đủ các mã lỗi `400`, `401`, `404` cho các endpoint quan trọng (nộp việc nhà, duyệt việc nhà, xoá việc nhà).
- **ĐÃ XONG (Mới nhất)**: Bổ sung trường `imageUrl String?` vào model `AssignedChore` (Prisma/PostgreSQL) và Zod Schema `CreateChoreSchema` (`@findkids/ts-types`), lưu trữ URL icon/ảnh nhiệm vụ tùy chỉnh khi phụ huynh tạo việc.
- **ĐÃ XONG (Mới nhất)**: Bổ sung endpoint `PATCH /api/v1/chores/:id` cho phép Phụ huynh cập nhật thông tin nhiệm vụ (`title`, `description`, `starsReward`, `dueDate`, `timeOfDay`, `alarmTime`, `requireProof`, `aiReview`, `imageUrl`, `repeatSchedule`, `kidId`), bổ sung `UpdateChoreSchema` (`@findkids/ts-types`) và `updateChore` service method.
- **ĐÃ XONG (Mới nhất)**: Cập nhật `createChore` phát sự kiện WebSocket Realtime `'chore_created'` qua `EventsGateway.emitToFamily` tới toàn bộ thành viên gia đình và gửi push notification với nội dung định dạng `"${kidName} ơi, ${parentName} vừa thêm nhiệm vụ mới hãy vào xem nhé"`. Cập nhật `getKidChores(familyId, kidId)` cho phép trả về đầy đủ các việc nhà bao gồm cả các công việc lặp lại. Cập nhật `emitToFamily` trong `EventsGateway` thực hiện phát kép (vừa theo Room gia đình vừa Broadcast) đảm bảo thiết bị di động nhận sự kiện tức thì 100%.
