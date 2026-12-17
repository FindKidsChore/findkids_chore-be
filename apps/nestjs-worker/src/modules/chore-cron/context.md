# Bối cảnh Kỹ thuật - Module ChoreCron (`nestjs-worker`)

## 1. Vai trò & Trách nhiệm

`ChoreCronModule` là module background service chạy định kỳ trong tiến trình `nestjs-worker` nhằm quản lý tự động các chu kỳ của việc nhà (Chore):

- **Sinh nhiệm vụ mới (`handleRecurringChores`):** Quét các mẫu công việc (`Chore Template`) mỗi phút để tự động sao chép (`clone`) thành công việc thực tế cho Trẻ thực hiện trong ngày dựa theo lịch lặp (`repeatSchedule`).
- Instance phải sao chép cả `aiChoreType` của Template; không suy ra loại việc AI từ tiêu đề hiển thị và không tự bật AI cho dữ liệu cũ không có mã.
- **Nhắc nhở nhiệm vụ khi đến giờ (`handleChoreReminders`):** Quét các việc nhà đang ở trạng thái `PENDING` có cài giờ nhắc nhở `alarmTime` (HH:mm) trùng với giờ hệ thống hiện tại để gửi thông báo Push qua Firebase và phát sự kiện Realtime.

## 2. Kiến trúc & Tích hợp BullMQ Queue

- Sử dụng `@InjectQueue('notifications')` để kết nối vào hàng đợi BullMQ `notifications`.
- Khi đến giờ (`alarmTime === currentTime`), Worker tạo Job `send-push` vào hàng đợi để `NotificationProcessor` xử lý gửi Push Notification qua Firebase Admin SDK (`getMessaging().sendEachForMulticast`).
- Hỗ trợ cơ chế **Dual-Layer Reliability (2 Tầng Bảo Vệ Kép)** phối hợp với ứng dụng Mobile FE:
  - **Tầng 1 (Mobile Client):** Đặt báo thức nội bộ offline (`expo-notifications`).
  - **Tầng 2 (Worker Server):** Gửi Push Notification online cho tất cả thiết bị đã đăng ký của bé.

## 3. Điều kiện sinh lượt nhiệm vụ lặp

- Worker áp dụng cùng điều kiện giờ trong mọi môi trường. Mẫu có `alarmTime` được xử lý khi giờ và phút khớp với giờ của Worker. Mẫu không đặt giờ được xử lý lúc `00:00`.
- Khi ứng dụng Worker khởi động, `onApplicationBootstrap` tạo bù lượt lặp sau khi Prisma kết nối. Bước tạo lượt chỉ xét ngày hiện tại theo múi giờ Worker và các mẫu có giờ từ `00:00` đến phút khởi động, gồm mẫu không đặt giờ. Lượt thiếu được tạo ở trạng thái `PENDING`. Lượt đã tồn tại giữ nguyên trạng thái và dữ liệu; không gửi bù thông báo bắt đầu đã lỡ.
- Sau bước tạo lượt, Worker quét ngay các lượt đến lịch nhắc/xét phạt nếu `CHORE_OVERDUE_ENABLED=true`, gồm lượt cũ từ các ngày trước. Quét dùng chung với cron mỗi phút, chia trang 250 theo `id`, giữ mốc thời gian cố định để việc processor cập nhật lịch không làm bỏ sót các trang sau. Không chạy đồng thời hai lượt quét trong cùng tiến trình.
- Chờ queue sẵn sàng và mỗi lệnh enqueue giới hạn chờ 5 giây; lỗi database/Redis được ghi bằng thống kê không chứa dữ liệu người dùng, nhả cờ quét và thử lại ở cron tiếp theo. Lệnh enqueue đã timeout vẫn có thể hoàn tất sau đó: ID job theo nhiệm vụ/phiên bản/phút chống trùng trong queue; processor vẫn kiểm tra phiên bản, trạng thái và khóa database khi thực thi.
- Khôi phục không reset số lần nhắc. Processor tiếp tục nhắc còn thiếu cách nhau ít nhất 10 phút, không gửi trong 21:00–08:00; push lỗi không tăng bộ đếm. Nếu đã đủ ba lần gửi hợp lệ và hết thời gian chờ, được xét phạt ngay khi khôi phục, tối đa một lần qua transaction/Ledger hiện có. Sự kiện/push cập nhật UI dùng outbox hiện có.
- Lịch sử kiểm thử từng bỏ bộ lọc `alarmTime` ở môi trường development để sinh bù lượt trong ngày. Kiểm thử hiện truyền thời điểm chạy và chuẩn bị mẫu có giờ tương ứng.
- Chỉ sinh bản sao khi ngày hiện tại nằm trong khoảng `dueDate` → `endDate`, không thuộc `excludedDates` và chưa có Instance với `baseChoreId` trong ngày. Sau khi lấy advisory lock, Worker đọc lại bản mẫu trước khi tạo để không dùng lịch cũ vừa bị phụ huynh sửa/xóa.
- Luồng nhắc việc chỉ gửi cho Instance hoặc nhiệm vụ một lần, không gửi trực tiếp từ Template lặp; nhờ vậy một ngày đã loại trừ không còn nhận nhắc nhở giả.
- Khi tạo bản sao (Clone) cho Instance mới, tự động bê luôn biến `reminderOffset` từ Template gốc sang để đảm bảo các cảnh báo nhắc nhở sớm hoạt động bình thường.

## 4. Tiêu chuẩn Code (JSDoc)

- Các hàm `@Cron` xử lý logic hẹn giờ như `handleRecurringChores` và `handleChoreReminders` **bắt buộc** phải được comment chi tiết bằng cú pháp `JSDoc`. Phải mô tả rõ mục đích quét dữ liệu, điều kiện chạy (giờ/ngày), và cách phân giải (như tạo ra clone hay đẩy vào queue) để tránh các hiệu ứng phụ (side-effects) do cronjob chạy đè nhau.
