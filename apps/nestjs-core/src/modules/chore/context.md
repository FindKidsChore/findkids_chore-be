# CHORE MODULE CONTEXT

## 1. Mô tả Module

Quản lý các nghiệp vụ liên quan đến Việc nhà (Chore) của ứng dụng FindKids Chore.

## 2. Luồng Dữ liệu (Data Flow)

- Parent (Phụ huynh) giao việc cho Kid thông qua `POST /chores`. Dữ liệu ghi vào bảng `AssignedChore`.
- Kid báo cáo hoàn thành qua `PUT /chores/:id/submit`.
  - Nếu `requireProof = true`:
    - Nếu `aiReview = true`: Gửi gọi gRPC `AnalyzeChoreImage` tới `fastapi-ai` (port 50051).
      - Nếu AI trả về `success = true`: Tự động gọi Transaction duyệt và cộng sao.
      - Nếu AI trả về `success = false`: Chuyển trạng thái `REJECTED`, ghi `parentFeedback` từ AI.
      - Nếu có lỗi gọi gRPC (Timeout/Disconnect): Fallback chuyển về `WAITING_APPROVAL`.
    - Nếu `aiReview = false` (hoặc fallback): Trạng thái đổi thành `WAITING_APPROVAL`, chờ phụ huynh duyệt.
  - Nếu `requireProof = false`: Tự động duyệt ngay lập tức và cộng sao.
- Parent duyệt qua `PUT /chores/:id/review`.
  - Nếu `APPROVED`: Chạy **Transaction SQL** để đổi trạng thái `APPROVED`, cộng `starsReward` vào `starBalance` của bé, và ghi một bản ghi vào bảng `Transaction` với type là `EARN`.
  - Nếu `REJECTED`: Đổi trạng thái thành `REJECTED`, cập nhật `parentFeedback`.

## 3. Những lưu ý kỹ thuật (Gotchas/Security)

- Quá trình cộng sao (Tặng điểm thưởng) bắt buộc phải nằm trong một **Prisma $transaction** (`executeApproveChoreTransaction`) để đảm bảo tính toàn vẹn dữ liệu: Tiền không bị cộng mà chore chưa được update, hoặc ngược lại.
- Dữ liệu Chore thuộc về một `familyId`. Phải query bằng `familyId` trong mọi API để tránh lộ dữ liệu nhà khác (Multi-tenant isolation).

## 4. Tình trạng (TODOs)

- Đã tích hợp luồng AI Review qua gRPC tới `fastapi-ai` (hiện tại `fastapi-ai` đang chạy mock data). Cần tích hợp model AI thực tế vào `fastapi-ai` sau.
- Tính năng Lặp lại (Repeat Schedule) chưa được hỗ trợ bằng Cronjob.
