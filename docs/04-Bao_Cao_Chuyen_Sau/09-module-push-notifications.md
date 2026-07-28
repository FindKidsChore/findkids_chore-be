# TỔNG KẾT VÀ THUYẾT TRÌNH: HỆ THỐNG THÔNG BÁO (NOTIFICATIONS MODULE & WORKER)

## Phần 1: Kiến trúc Microservices Mới

Hệ thống thông báo ban đầu được gắn liền với `nestjs-core`, tuy nhiên sau quá trình nâng cấp kiến trúc, nhóm đã tiến hành **tách biệt hoàn toàn (Decoupling)** phần xử lý nền nặng nề ra thành một Microservice độc lập có tên là `nestjs-worker`.

- **`nestjs-core`**: Đóng vai trò là API Gateway (Publisher), chỉ duy trì `NotificationService` để tiếp nhận các yêu cầu gửi thông báo từ nội bộ và ném thẳng vào Hàng đợi (Queue).
- **`nestjs-worker`**: Đóng vai trò là Consumer / Background Service, chạy ngầm không cần HTTP Server. Nó chứa `NotificationProcessor`, `EmailService`, và `PushService` để lấy dữ liệu từ Queue và thực thi giao tiếp với Google Firebase / Resend.
- **`@findkids/ts-types`**: Một Monorepo Package chứa các Data Transfer Object (như `SendEmailPayload`) được biên dịch sẵn, đảm bảo cả Core và Worker đều hiểu chung một cấu trúc dữ liệu khi giao tiếp qua Redis (Type Safety in Distributed Systems).

## Phần 2: Luồng tương tác (Flow & Architecture)

Hệ thống được thiết kế theo mô hình **Event-driven Asynchronous (Bất đồng bộ qua Hàng đợi)** nhằm tối đa hóa hiệu năng.

```mermaid
sequenceDiagram
    autonumber
    actor C as Client (Mobile/Web)

    box rgb(240, 248, 255) API Gateway (nestjs-core)
    participant C_Module as notifications.module.ts<br/>(BullModule.registerQueue)
    participant C_Service as notification.service.ts<br/>(NotificationService)
    end

    participant Redis as Redis Queue<br/>(Queue: 'notifications')

    box rgb(255, 240, 245) Background Worker (nestjs-worker)
    participant W_Module as notifications.module.ts<br/>(BullModule)
    participant W_Processor as notification.processor.ts<br/>(@Processor('notifications'))
    participant W_Services as email/push.service.ts<br/>(EmailService / PushService)
    end

    participant ThirdParty as 3rd Party APIs<br/>(Resend / Firebase FCM)

    Note over C_Module, W_Module: Bước 1: Khởi tạo hệ thống
    C_Module->>Redis: Đăng ký kết nối đẩy Job (Publisher)
    W_Module->>Redis: Đăng ký kết nối lắng nghe Job (Consumer)

    Note over C, Redis: Bước 2: Quá trình Giao việc (Publisher Flow)
    C->>C_Service: Gọi API kích hoạt thông báo (vd: Đăng ký user)
    C_Service->>C_Service: Build Payload: SendEmailPayload
    C_Service->>Redis: notificationQueue.add('send-email', payload)<br/>(Đẩy Job vào RAM mất ~2ms)
    Redis-->>C_Service: Trả về JobID
    C_Service-->>C: HTTP 200 OK (User không phải đợi)

    Note over Redis, ThirdParty: Bước 3: Quá trình Nhận việc (Consumer Flow)
    Redis-->>W_Processor: Kích hoạt sự kiện có Job mới (Pub/Sub)
    W_Processor->>Redis: Kéo Job (Pull) khỏi Queue
    W_Processor->>W_Processor: process() -> switch(job.name)
    W_Processor->>W_Services: Gọi EmailService.sendEmail()
    W_Services->>ThirdParty: Gọi API thực tế (Network I/O mất 2-3s)
    ThirdParty-->>W_Services: HTTP 200 Success
    W_Services-->>W_Processor: Return Result
    W_Processor->>Redis: Đánh dấu Job DONE (Completed)
```

**Giải thích chi tiết luồng chạy ở mức Mã nguồn (Code-level):**

**1. Khai báo và Đăng ký (Bootstrapping):**

- **Tại `nestjs-core`**: Trong file `apps/nestjs-core/src/modules/notifications/notifications.module.ts`, hệ thống gọi `BullModule.registerQueue({ name: 'notifications' })`. Lúc này Core được Redis ghi nhận là một Publisher (Kẻ phân phát công việc).
- **Tại `nestjs-worker`**: File `apps/nestjs-worker/src/modules/notifications/notifications.module.ts` cũng nạp BullMQ nhưng đóng vai trò là Consumer.

> **📌 Lưu ý phân biệt:** `'notifications'` là tên của **Hàng đợi (Queue Name)** (giống như "Hòm thư" chung). Còn `'send-email'` hay `'send-push'` là tên của **Sự kiện/Công việc (Job Name)** (giống như "Tiêu đề" của từng bức thư thả vào hòm).

**2. Giao tiếp qua Contract chung (DTOs):**
Cả hai ứng dụng không gọi hàm của nhau trực tiếp. Chúng "nói chuyện" bằng các Interface được định nghĩa trong file `packages/ts-types/src/notifications.schema.ts` (ví dụ `SendEmailPayload`). Thư viện này được import vào cả Core và Worker để đảm bảo tính an toàn kiểu dữ liệu (Type-safety) khi truyền tải JSON qua Redis.

**3. Quá trình Giao việc (Bên Core):**
Khi cần gửi Email, `NotificationService` (tại `apps/nestjs-core/src/modules/notifications/notification.service.ts`) sẽ inject hàng đợi bằng `@InjectQueue('notifications')`. Sau đó, nó gọi hàm `this.notificationQueue.add('send-email', payload)`. Hành động này đơn thuần là việc "ghi" một đoạn JSON vào bộ nhớ RAM siêu tốc của Redis (chỉ mất khoảng 1-2 mili-giây) rồi kết thúc ngay.

**4. Quá trình Nhận việc (Bên Worker):**
Tại `apps/nestjs-worker/src/modules/notifications/notification.processor.ts`, Class `NotificationProcessor` được trang bị Decorator `@Processor('notifications')`. Decorator này biến Class thành một thợ săn (Worker), liên tục mở một luồng kết nối lắng nghe kênh 'notifications' trên Redis.
Ngay khi Redis báo có Job mới, hàm `process(job: Job)` sẽ tự động được kích hoạt. Tùy theo `job.name` là `'send-email'` hay `'send-push'`, nó sẽ chuyển tiếp (switch-case) đến `EmailService` hoặc `PushService` để giao tiếp với API bên ngoài. Toàn bộ chuỗi sự kiện này chạy ngầm độc lập dưới background. Mạng mẽo có lag hay Google có sập thì API của người dùng bên `nestjs-core` vẫn mượt mà không độ trễ.

## Phần 3: Kịch bản Thuyết trình trước Hội đồng (Presentation Pitch)

**1. Vấn đề đặt ra (Problem):**
Thưa Hội đồng, hệ thống FindKids Chore gửi mã OTP bảo mật, cũng như bắn Push Notifications liên tục (khi bé nộp việc nhà, ba mẹ duyệt việc). Ban đầu, nếu để API Server chính gọi tới API của Google Firebase hoặc Resend, server sẽ bị chặn (block) mất từ 1 đến 3 giây chờ phản hồi. Nếu số lượng gia đình sử dụng tăng vọt, các API khác sẽ bị kẹt cứng (Bottleneck) làm chậm toàn bộ hệ thống.

**2. Cách giải quyết (Solution) - "Chia để trị":**
Để giải bài toán này, nhóm đã tái thiết kế hệ thống theo chuẩn **Microservices** thông qua việc xây dựng một `nestjs-worker` độc lập. API chính (`nestjs-core`) sẽ không tự gửi Email nữa, mà chỉ viết "Thư tay" ném vào Hòm thư (Redis Queue) rồi trả kết quả ngay lập tức cho điện thoại. Còn anh chàng đưa thư (`nestjs-worker`) sẽ hì hục đi giao thật sự ở dưới background. Do đó, người dùng sẽ thấy App phản hồi lập tức (độ trễ bằng 0).

**3. Điểm nhấn Công nghệ (Technical Highlights):**

- **Decoupled Architecture (Kiến trúc lỏng lẻo):** Core và Worker nằm riêng biệt trong Monorepo, có thể triển khai (Deploy) lên các server khác nhau.
- **Type-safe Monorepo:** Dữ liệu nhắn qua Redis được ràng buộc chặt chẽ bởi thư viện chung `@findkids/ts-types`.
- **BullMQ & Redis:** Đảm bảo không mất dữ liệu. Nếu hệ thống Google lỗi, Worker tự động áp dụng thuật toán `Exponential Backoff` để thử lại (Retry) 3 lần mà không làm sập server chính.
- **Firebase Admin v12 Modular:** Sử dụng kiến trúc import mới nhất của Google giúp giảm dung lượng bundle.

**4. Kết quả & Tương lai (Outcome & Future work):**
Kết quả là hệ thống đã giải phóng hoàn toàn gánh nặng khỏi API Server. Trong tương lai, con `nestjs-worker` này có thể "gánh" thêm hàng loạt các tác vụ nặng khác như xử lý video tải lên, tính toán điểm số cuối tháng (cron jobs),... và có thể tự động nhân bản (Scale-out) độc lập khi hệ thống có hàng ngàn user.

---

## Phần 4: Cơ chế Nhắc nhở Nhiệm vụ khi đến giờ - Dual-Layer Reliability (Offline-First & Server Cron)

Để bảo đảm Trẻ em **không bao giờ bỏ lỡ giờ làm việc nhà** (`alarmTime`, định dạng `HH:mm`) ngay cả trong các kịch bản thực tế khắc nghiệt (như thiết bị mất kết nối Internet, máy ngủ, hoặc tắt ứng dụng), hệ thống thiết lập kiến trúc **Dual-Layer Reliability (2 Tầng Bảo Vệ Kép)**:

```
+-----------------------------------------------------------------------+
|                TẦNG 1: CLIENT-SIDE LOCAL NOTIFICATION                 |
|             (React Native / Expo Notifications - Offline First)       |
|                                                                       |
|  [Tải danh sách việc] ---> [syncDailyChoreAlarms] ---> [Lên lịch hẹn] |
|                                                            |          |
|                                                            v          |
|                                               (Đúng giờ HH:mm nổ chuông)|
+-----------------------------------------------------------------------+
                                   +
+-----------------------------------------------------------------------+
|                TẦNG 2: SERVER-SIDE CRONJOB PUSH & REALTIME            |
|             (Backend NestJS Worker - BullMQ Queue & Firebase)         |
|                                                                       |
|  [Cronjob 1 phút/lần] ---> [Quét DB alarmTime=HH:mm] ---> [Gửi Push]  |
|                                                            |          |
|                                                            v          |
|                                             (Realtime Socket Banner)  |
+-----------------------------------------------------------------------+
```

### 1. Tầng 1 - Offline-First Local Push Notification (Trên máy Bé - Mobile App):

- Khi ứng dụng Bé mở hoặc khi danh sách nhiệm vụ (`app/(kid)/chores.tsx`) được tải mới, hàm `syncDailyChoreAlarms(chores)` trong `notificationService.ts` được thi hành.
- Hệ thống sẽ hủy lịch nhắc nhở cũ và tính toán đối tượng `Date` kích hoạt trong ngày cho từng công việc đang `PENDING` có `alarmTime > thời điểm hiện tại`.
- Đặt báo thức nội bộ thông qua `Notifications.scheduleNotificationAsync` của Expo. Ngay cả khi thiết bị **không có kết nối mạng**, đến đúng `HH:mm` máy vẫn rung chuông, phát âm thanh và hiển thị thông báo.

### 2. Tầng 2 - Server-Side Cronjob Push & Realtime (`nestjs-worker`):

- Trong `ChoreCronService` tại `apps/nestjs-worker/src/modules/chore-cron/chore-cron.service.ts`, phương thức `@Cron(CronExpression.EVERY_MINUTE) handleChoreReminders()` được chạy mỗi phút.
- Quét các bản ghi `AssignedChore` có `alarmTime === currentTime` và `status === 'PENDING'` trong ngày.
- Với mỗi công việc tìm thấy, Worker tự động đẩy Job `'send-push'` vào hàng đợi BullMQ (`notifications` queue) để gửi **Push Notification** qua Firebase Admin SDK đến mọi thiết bị của bé, đồng thời phát sự kiện Realtime Socket `'chore_alarm'` để hiện banner ngay trên ứng dụng nếu đang mở.
