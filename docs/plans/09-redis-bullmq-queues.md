# Kế hoạch Thiết kế: Redis & BullMQ Queues

Tài liệu này định nghĩa cấu trúc của các Message (Payload) sẽ được lưu trữ trong **Redis** thông qua thư viện **BullMQ**. Các tác vụ được đưa vào Queue là những tác vụ không yêu cầu trả về kết quả ngay lập tức (Bất đồng bộ) hoặc có nguy cơ làm tắc nghẽn Node.js Event Loop.

## 1. Hàng đợi Push Notification (`notifications-queue`)

Được sử dụng để gửi thông báo đẩy tới Mobile App (thông qua Expo Push Notifications hoặc Firebase FCM).

### Tên Job: `send-push`

- **Mục đích:** Gửi thông báo khi có sự kiện (Làm xong việc nhà, Lên cấp, Được duyệt tiền).
- **Payload Structure (TypeScript):**

```typescript
interface SendPushJobData {
  targetUserIds: string[]; // Mảng các userId nhận thông báo (PG)
  title: string; // Tiêu đề (VD: "Có biến!")
  body: string; // Nội dung (VD: "Bé Cam vừa hoàn thành dọn giường")
  data?: {
    type: "CHORE_APPROVAL" | "NEW_POST" | "LEVEL_UP";
    referenceId?: string; // ID của đối tượng liên quan (choreId, postId)
  };
}
```

- **Xử lý (Worker):** Worker sẽ lấy mảng `targetUserIds`, truy vấn bảng `User` trong PostgreSQL để lấy danh sách `deviceTokens`, sau đó bắn request hàng loạt tới Server của Expo/FCM.

## 2. Hàng đợi Phân tích AI (`ai-processing-queue`)

Mặc dù NestJS có thể gọi FastAPI qua gRPC, nhưng nếu người dùng upload một file video hoặc nếu hệ thống đang quá tải, quá trình gọi gRPC có thể bị Timeout. BullMQ sẽ giải quyết bài toán này.

### Tên Job: `process-chore-image`

- **Mục đích:** Gửi URL ảnh sang FastAPI để nhận diện phòng ngủ có gọn gàng hay không một cách bất đồng bộ.
- **Payload Structure (TypeScript):**

```typescript
interface ProcessChoreImageJobData {
  choreId: string; // ID việc nhà (PG)
  imageUrl: string; // URL ảnh minh chứng bé đã tải lên Cloudinary/S3
  templateType: string; // Loại công việc (VD: "bed_making", "dish_washing") để AI chọn model phù hợp
}
```

- **Xử lý (Worker):**
  1. Lấy `imageUrl`, gọi sang FastAPI (có thể qua gRPC hoặc REST bên trong Worker).
  2. Đợi kết quả trả về từ FastAPI.
  3. Update trạng thái bảng `AssignedChore` trong PostgreSQL.
  4. Ghi log vào `AiProcessLog` trong MongoDB.
  5. Thêm một Job `send-push` vào hàng đợi `notifications-queue` để báo kết quả cho bé.

## 3. Hàng đợi Reset Hệ thống Hằng ngày (`cron-jobs-queue`)

BullMQ hỗ trợ tính năng Repeatable Jobs (như Cron). Chúng ta sử dụng hàng đợi này để dọn dẹp và reset các thông số Game hóa vào nửa đêm.

### Tên Job: `daily-system-reset`

- **Mục đích:** Tính toán lại Streak, reset vé điểm danh bù (Retro Tickets) vào 0h00 mỗi ngày.
- **Cấu hình BullMQ:** `{ repeat: { cron: '0 0 * * *' } }` (Chạy lúc 12h đêm).
- **Xử lý (Worker):**
  1. Quét bảng `User` (PG), nếu `lastActiveAt` không phải là ngày hôm qua, reset `currentStreak = 0`.
  2. Mỗi đầu tuần (thứ Hai), reset `retroTickets` về mặc định tùy theo `level` của user.
  3. Áp dụng lãi suất (Buff đầu tư của Cấp 8) vào ví sao của bé.

## 4. Caching & Lưu trữ Tạm thời (Redis Cache)

Ngoài vai trò làm hàng đợi (Queues), Redis còn được dùng để lưu trữ các dữ liệu có vòng đời ngắn (Short-lived data) thay vì lưu cứng vào PostgreSQL.

### 4.1. Mã mời Trẻ em (Kid Invite Codes)

Khi phụ huynh gọi API `POST /api/v1/auth/invite-code` để tạo mã đăng nhập cho bé (6 chữ số).

- **Cơ chế lưu trữ:** Dùng Redis lưu Key-Value với lệnh SET có kèm thời gian sống (TTL).
- **Định dạng Key:** `kid_invite:{6_digit_code}` (VD: `kid_invite:123456`).
- **Value:** Chuỗi JSON chứa `childId` và `familyId`.
- **TTL (Time To Live):** 86400 giây (24 giờ). Khi quá 24h, mã code tự động bốc hơi khỏi Redis, đảm bảo an toàn bảo mật.
