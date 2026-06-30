# Kế hoạch phát triển các tính năng còn lại (Backend TODOs)

Tài liệu này tổng hợp các tính năng và công việc còn tồn đọng (TODOs) trong dự án `FINDKIDS_CHORE-BE`, được trích xuất từ các file `context.md` của từng module và được giải thích chi tiết logic cần triển khai.

## 1. ⚙️ Hệ thống Lập lịch (Cronjob) & Nhiệm vụ (Chore)

- **Luồng lặp lại nhiệm vụ (Repeat Schedule):** 
  - **Vấn đề hiện tại:** Phụ huynh hiện tại mới chỉ có thể giao một công việc một lần duy nhất (one-off chore) cho bé. Trong database (`schema.prisma`), bảng `AssignedChore` đã thiết kế sẵn cột `repeatSchedule Json?` (để chứa mảng ngày lặp lại, ví dụ: `["MON", "WED", "FRI"]`), tuy nhiên tính năng này chưa được API và hệ thống xử lý.
  - **Yêu cầu triển khai:** 
    - **Phía API:** Cập nhật DTO để cho phép nhận vào tham số `repeatSchedule` dạng mảng JSON khi tạo Chore.
    - **Phía hệ thống (Worker/Cronjob):** Xây dựng một Cronjob chạy ngầm mỗi ngày (ví dụ lúc 00:00). Cronjob sẽ quét tất cả các công việc có cấu hình `repeatSchedule`. Phân tích chuỗi JSON, nếu lịch lặp lại trùng với thứ của ngày hôm nay (ví dụ hôm nay là thứ 4, lịch là `["MON", "WED"]`), hệ thống sẽ tự động nhân bản (clone) và sinh ra một bản ghi `AssignedChore` mới toanh cho bé trong ngày hôm nay.

## 2. 🎁 Hệ thống Cửa hàng (Shop) & Game hóa (Gamification)

- **Vật phẩm thật (Real Reward):**
  - **Vấn đề hiện tại:** Khi trẻ dùng sao mua một "Vật phẩm thật" (như đi xem phim, mua đồ chơi), hệ thống chỉ trừ sao mà không có cơ chế theo dõi xem bố mẹ đã thực sự trao quà cho bé chưa.
  - **Yêu cầu triển khai:** Thêm một trường trạng thái (`rewardStatus`) vào bảng giao dịch/mua hàng (PENDING, DELIVERED). Cung cấp API để phụ huynh vào xác nhận "Đã trao quà", đồng thời gửi thông báo đến ứng dụng của trẻ.

- **Hệ thống Huy hiệu (Badges):**
  - **Vấn đề hiện tại:** Chưa có logic tự động cấp phát huy hiệu (Achievements) khi trẻ đạt được một cột mốc nhất định (VD: Làm việc nhà liên tục 7 ngày).
  - **Yêu cầu triển khai:** Sử dụng Event Emitter (Event-driven pattern). Mỗi khi một `AssignedChore` được duyệt hoàn thành, phát ra một sự kiện. Listener sẽ bắt sự kiện này, đếm số chuỗi (streak) hoặc số lượng công việc đã làm. Nếu đạt điều kiện, tự động insert bản ghi vào bảng `Badge` của user và đẩy Notification.

- **Trang phục Avatar (Avatar Equip):**
  - **Vấn đề hiện tại:** Việc trang bị vật phẩm (áo, quần) cho Avatar mới chỉ dừng ở việc cập nhật cờ `isEquipped = true` trong database backend.
  - **Yêu cầu triển khai:** Cần thiết kế API / Endpoint đặc thù để Client (Unity/Engine 3D) có thể gọi lên đồng bộ trạng thái vật phẩm đang mặc. Có thể phải lưu thêm siêu dữ liệu (metadata) về Asset ID của 3D model.

## 3. 🤖 Hệ thống AI (FastAPI / gRPC)

- **Tối ưu Model YOLO:**
  - **Vấn đề hiện tại:** Đang sử dụng mô hình nhận diện pre-trained YOLOv8n chung chung, độ chính xác khi nhận diện các hành động đặc thù của trẻ em (rửa bát, lau nhà) không cao.
  - **Yêu cầu triển khai:** Cần một pipeline thu thập hình ảnh thực tế (dataset) từ người dùng (khi được phép), gán nhãn lại (labeling) và tiến hành fine-tune (huấn luyện lại) mô hình trên máy chủ AI, sau đó cập nhật model weight `.pt` mới vào ứng dụng FastAPI.

- **Tối ưu Timeout:**
  - **Vấn đề hiện tại:** Nếu AI model tốn quá nhiều thời gian để xử lý ảnh (Inference), request gRPC từ NestJS sang FastAPI có thể bị timeout và báo lỗi cho người dùng.
  - **Yêu cầu triển khai:** Cấu hình lại `grpcOptions` ở NestJS để tăng thời gian timeout, hoặc lý tưởng hơn là chuyển sang mô hình xử lý bất đồng bộ (trả về trạng thái "Processing", sau đó client sẽ poll hoặc nhận sự kiện khi AI phân tích xong).

### 3.3. Tích hợp AI Insights Nâng cao (Phân tích thói quen, Cảm xúc)
- **Tài liệu tham khảo:** [12-ai-insights-advanced-features.md](./12-ai-insights-advanced-features.md)
- **Vấn đề hiện tại:** Hệ thống AI hiện mới chỉ dừng lại ở Computer Vision chấm điểm ảnh (YOLO). Chưa có các luồng xử lý phân tích dữ liệu chuyên sâu để tạo ra lời khuyên cho phụ huynh.
- **Yêu cầu triển khai (Phase Tiếp theo):**
  - Xây dựng Batch Job phân tích thói quen (Actionable Insights) dựa trên lịch sử làm việc nhà.
  - Phân tích độ khó công việc để đề xuất cá nhân hóa (Personalization) giúp trẻ phát triển kỹ năng.
  - Xây dựng hệ thống gợi ý lịch trình (Recurrence Rules) thông minh dựa trên độ tuổi đám đông.
  - Bổ sung mô hình Facial Emotion Recognition (FER) vào `fastapi-ai` và Sentiment Analysis (NLP) để phân tích cảm xúc của bé qua ảnh và tin nhắn.

## 4. 👨‍👩‍👧‍👦 Quản lý Gia đình (Family) & Tương tác (Events)

- **Quản lý thông tin Gia đình:**
  - **Vấn đề hiện tại:** Thiếu các endpoint cơ bản để cấu hình Family sau khi đã tạo (đổi tên, cài đặt múi giờ).
  - **Yêu cầu triển khai:** Xây dựng API `PATCH /family/:id` cho phép Role PARENT cập nhật tên gia đình và các cài đặt chung (ví dụ quy định giờ giới nghiêm).

- **Rời gia đình (Leave Family):**
  - **Vấn đề hiện tại:** Phụ huynh thứ 2 (hoặc các thành viên khác) không có cách nào tự chủ động rời khỏi Family.
  - **Yêu cầu triển khai:** Cung cấp API `POST /family/leave`. Logic cần xử lý cẩn thận: nếu họ rời đi, các công việc (AssignedChore) do họ giao trước đây sẽ được xử lý ra sao? (Có thể cần chuyển quyền sở hữu sang Parent chính, hoặc giữ nguyên nhưng đổi trạng thái người giao thành "Tài khoản đã rời đi").

- **Chat & Tracking Vị trí:**
  - **Vấn đề hiện tại:** Hiện tại chỉ mới cấu hình luồng Server push to Client (Emit).
  - **Yêu cầu triển khai:** Tích hợp `Socket.io` Gateway, cấu hình quản lý các Room theo `familyId`. Cho phép Client đẩy (push) tin nhắn văn bản và tọa độ GPS lên, sau đó Server sẽ broadcast lại cho các thành viên khác trong cùng Family.

## 5. 🔐 Xác thực (Auth) & Cấu hình (Config)

- **Unit Test OTP:**
  - **Vấn đề hiện tại:** Luồng gửi và xác minh OTP qua dịch vụ Resend đang thiếu Unit Test để đảm bảo độ tin cậy.
  - **Yêu cầu triển khai:** Sử dụng Jest để mock API của Resend, viết test cho các trường hợp: gửi OTP thành công, nhập sai OTP, và OTP đã hết hạn.

- **Fix cấu hình Jest:**
  - **Vấn đề hiện tại:** Cấu hình `tsconfig.json` đang gặp warning do thuộc tính `baseUrl` bị deprecate, làm ảnh hưởng đến path alias trong Jest.
  - **Yêu cầu triển khai:** Thay thế bằng cấu hình path chuẩn mới của TypeScript hoặc cập nhật `moduleNameMapper` trong `jest.config.js` để match chính xác các alias (như `@src/*`).

- **Load cấu hình từ External Service:**
  - **Vấn đề hiện tại:** Worker đang dùng file `.env` thuần, khó bảo mật và quản lý tập trung nếu deploy lên môi trường microservices lớn.
  - **Yêu cầu triển khai:** Viết một Custom ConfigProvider, có khả năng gọi lên AWS Parameter Store hoặc AWS Secrets Manager để kéo các biến môi trường nhạy cảm về trong lúc khởi động app.

## 6. 💰 Giao dịch (Ledger) & Thống kê (Analytics)

- **Chuyển sao (Transfer):**
  - **Vấn đề hiện tại:** Trẻ em không thể chia sẻ/tặng sao cho anh chị em trong nhà.
  - **Yêu cầu triển khai:** API `POST /ledger/transfer` nhận đầu vào là số lượng sao và ID người nhận. Thực hiện trừ sao ở người gửi và cộng sao ở người nhận trong cùng một Database Transaction để đảm bảo tính toàn vẹn dữ liệu.

- **Lock Database:**
  - **Vấn đề hiện tại:** Nếu có 2 request mua cùng một vật phẩm diễn ra đồng thời (tích tắc), hệ thống có thể đọc sai số dư hiện tại và cho phép mua dẫn đến âm số sao (Race Condition).
  - **Yêu cầu triển khai:** Sử dụng Prisma `$transaction` kết hợp với lệnh raw SQL `SELECT ... FOR UPDATE` (Pessimistic Locking) khóa row số dư của User lại cho đến khi giao dịch hoàn tất.

- **Job Queue cho Analytics:**
  - **Vấn đề hiện tại:** Dùng Cronjob fetch toàn bộ danh sách Family cùng một lúc để tính toán thống kê sẽ gây quá tải RAM (Out of Memory) khi hệ thống scale lên hàng chục ngàn user.
  - **Yêu cầu triển khai:** Cài đặt Redis và `BullMQ`. Cronjob chỉ làm nhiệm vụ tạo ra N Jobs (mỗi job ứng với 1 Family) nhét vào hàng đợi (Queue). Các Worker sẽ lần lượt lấy Job ra xử lý, đảm bảo ứng dụng không bị block hay sập do quá tải.

- **Predictive Analytics:**
  - **Vấn đề hiện tại:** Hệ thống chỉ mới lưu trữ dữ liệu khô cứng.
  - **Yêu cầu triển khai:** Pha mở rộng trong tương lai. Tính toán các chỉ số xu hướng (Trend). Ví dụ: Nhận diện biểu đồ số lượng việc hoàn thành đang giảm dần qua từng tuần để cảnh báo phụ huynh trẻ đang có dấu hiệu chán làm việc nhà.
