# TỔNG KẾT VÀ THUYẾT TRÌNH: HỆ THỐNG THÔNG BÁO (NOTIFICATIONS MODULE)

## Phần 1: Danh sách các File đã tạo/chỉnh sửa

- **[NEW] `src/modules/notifications/notifications.module.ts`**: Cấu hình khởi tạo Module, đăng ký Hàng đợi (Queue) BullMQ.
- **[NEW] `src/modules/notifications/notification.service.ts`**: Lớp Facade, cung cấp các hàm `queueEmail` và `queuePush` để các module khác gọi vào.
- **[NEW] `src/modules/notifications/notification.processor.ts`**: Worker ngầm lắng nghe Queue, bốc Job ra và gọi đến dịch vụ tương ứng.
- **[NEW] `src/modules/notifications/email.service.ts`**: Tích hợp thư viện `resend` để thực hiện gọi API gửi Email.
- **[NEW] `src/modules/notifications/push.service.ts`**: Tích hợp `firebase-admin` (phiên bản chuẩn v12+ modular) để gửi Push Notification.
- **[NEW] `src/modules/notifications/context.md`**: Ghi chú bối cảnh kiến trúc của hệ thống thông báo.
- **[MODIFY] `src/shared/shared.module.ts`**: Bổ sung `NotificationsModule` vào danh sách tài nguyên dùng chung toàn cục.
- **[MODIFY] `src/modules/auth/auth.service.ts`**: Refactor cơ chế gửi OTP giả vờ sang cơ chế đẩy vào Hàng đợi của hệ thống thông báo mới.

## Phần 2: Luồng tương tác (Flow & Architecture)

Hệ thống được thiết kế theo mô hình **Event-driven Asynchronous (Bất đồng bộ qua Hàng đợi)** nhằm tối đa hóa hiệu năng (Non-blocking).

```mermaid
sequenceDiagram
    participant C as Client (App)
    participant Auth as AuthModule
    participant NS as NotificationService
    participant Redis as Redis Queue (BullMQ)
    participant Worker as NotificationProcessor
    participant Resend as Resend API
    participant FCM as Firebase FCM

    C->>Auth: Request gửi mã OTP
    Auth->>NS: queueEmail({ email, html })
    NS->>Redis: Đẩy Job 'send-email'
    Redis-->>NS: Trả về JobID
    NS-->>Auth: Accepted
    Auth-->>C: 200 OK (OTP Sent to Queue)

    Note over Redis, Worker: Chạy ngầm dưới Background
    Worker->>Redis: Lấy Job 'send-email'
    Worker->>Resend: Gọi API gửi Email thực sự
    Resend-->>Worker: HTTP 200
    Worker->>Redis: Đánh dấu Job DONE
```

## Phần 3: Kịch bản Thuyết trình trước Hội đồng (Presentation Pitch)

**1. Vấn đề đặt ra (Problem):**
Thưa Hội đồng, trong bất kỳ hệ thống phân tán hay ứng dụng thực tế nào, việc tương tác real-time với người dùng là sống còn. Dự án FindKids Chore đòi hỏi hệ thống phải gửi mã OTP bảo mật, cũng như bắn Push Notifications liên tục (khi bé nộp việc nhà, ba mẹ thưởng sao). Tuy nhiên, các tác vụ Network I/O như gọi API bên thứ ba (Google Firebase, Resend) thường tốn từ 1 đến 3 giây. Nếu chúng ta để Backend chờ phản hồi từ Google rồi mới trả kết quả cho người dùng, ứng dụng sẽ trở nên cực kỳ giật lag, gây trải nghiệm thảm họa (Bad UX).

**2. Cách giải quyết (Solution):**
Để giải quyết bài toán nút thắt cổ chai này, nhóm đã xây dựng **NotificationsModule** hoàn toàn riêng biệt. Khi hệ thống muốn gửi thông báo, nó không gửi ngay, mà chỉ "đóng gói" lời nhắn và ném vào một Hàng đợi (Queue). Ngay lập tức, Server báo về cho người dùng thao tác thành công. Trải nghiệm người dùng sẽ mượt mà tức thời (đạt độ trễ mili-giây).

**3. Điểm nhấn Công nghệ (Technical Highlights):**
Về mặt kiến trúc, chúng em áp dụng mô hình **Asynchronous Background Processing**.

- **BullMQ & Redis:** Được sử dụng làm trái tim của hệ thống hàng đợi.
- **Worker (Processor):** Chạy âm thầm dưới background để bốc các lá thư từ Queue ra gửi.
- **Retry Mechanism (Cơ chế chịu lỗi):** Nếu hệ thống của Google hoặc Resend bị sập tạm thời, Worker của chúng em được cấu hình thuật toán `Exponential Backoff` để tự động thử lại 3 lần (sau 2s, 4s, 8s). Đảm bảo tin nhắn không bao giờ bị rớt (Zero Data Loss).
- **Firebase Admin v12 Modular:** Sử dụng kiến trúc import mới nhất của Google giúp giảm dung lượng bundle và tối ưu memory.

**4. Kết quả & Tương lai (Outcome & Future work):**
Kết quả là hệ thống đã hoàn toàn tách biệt được Business Logic và Notification Logic (Loose Coupling). Trong tương lai, khi lượng người dùng đạt hàng trăm ngàn, chúng em hoàn toàn có thể tách `NotificationProcessor` ra thành một Microservice Worker chạy trên server riêng biệt để scale-out độc lập mà không cần đụng chạm tới Core API.
