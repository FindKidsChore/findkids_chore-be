# 05. Luồng chạy Thực tế (Practical Data Flows) 🎬

Để ráp nối tất cả các kiến thức ở 4 phần trước, hãy cùng xem các sơ đồ tuần tự (Sequence Diagram) của các luồng nghiệp vụ thực tế trong dự án.

## 1. Luồng Xác thực (Login bằng Mã Code của trẻ)

Đây là tính năng giúp các bé chưa có điện thoại cá nhân có thể dùng chung máy tính bảng và đăng nhập bằng 1 mã số 6 chữ số do bố mẹ cấp, thay vì phải nhớ email/password.

```mermaid
sequenceDiagram
    participant Mobile as Mobile App (Bé)
    participant Auth as NestJS (Auth API)
    participant Redis as Redis Cache
    participant DB as PostgreSQL (Prisma)

    Mobile->>Auth: POST /auth/code/login {code: "123456"}
    Auth->>Redis: Tìm key "kid_invite:123456" (TTL 24h)
    Redis-->>Auth: Trả về {childId, familyId}
    Auth->>DB: Truy vấn thông tin User bằng childId
    DB-->>Auth: Trả về thông tin User
    Auth->>Auth: Băm password ra (Destructuring) để bảo mật
    Auth->>Auth: Ký phát JWT Token
    Auth-->>Mobile: Trả về { token, user }
```

_(Lưu ý tính năng Sliding Session: Nếu JWT Token còn hạn dưới 24h, mỗi API Request gửi lên sẽ tự động được hệ thống trả về 1 Token mới toanh ở Header `x-token`)_.

---

## 2. Luồng Trẻ hoàn thành Việc nhà & AI chấm điểm

Luồng này phô diễn sức mạnh của toàn bộ kiến trúc Microservices!

```mermaid
sequenceDiagram
    participant Kid as Mobile (Bé)
    participant Nest as NestJS Gateway
    participant AI as FastAPI (AI)
    participant Redis as Redis (BullMQ)
    participant Mongo as MongoDB
    participant PG as PostgreSQL (Ledger)

    Kid->>Nest: Gửi ảnh báo cáo "Con đã gấp chăn"
    Nest->>Nest: Upload ảnh lên Cloud (Cloudinary)

    %% Gọi đồng bộ gRPC
    Nest->>AI: (gRPC) Phân tích ảnh này đi! (Kèm URL)
    AI->>AI: Chạy Model YOLO
    AI->>Mongo: Lưu nhật ký ảnh gốc và khung tọa độ
    AI-->>Nest: Trả kết quả: Hoàn thành 90%

    %% Xử lý kết quả
    Nest->>PG: Trẻ làm tốt -> Tạo Transaction cộng 10 xu (Ledger)

    %% Giao việc ngầm cho BullMQ
    Nest->>Redis: (BullMQ) Thêm Job: "Bắn Push Noti cho Bố"
    Nest-->>Kid: Chúc mừng! Con được 10 xu 🪙 (API hoàn tất siêu nhanh)

    %% Xử lý ngầm không làm đơ App
    Note over Redis,Nest: Worker chạy dưới nền
    Redis-->>Nest: Worker nhận Job gửi Noti
    Nest->>Nest: Bắn Push Notification tới máy Bố
```

### Tóm tắt lại:

- Nhờ **gRPC**, dữ liệu phân tích bắn qua lại giữa Nodejs và Python siêu mượt.
- Nhờ **MongoDB**, dữ liệu ảnh rác và lịch sử phân tích khổng lồ không làm ảnh hưởng đến hiệu năng bảng Giao dịch tiền của **PostgreSQL**.
- Nhờ **BullMQ**, em bé nhận được tiền và lời chúc mừng ngay lập tức thay vì phải cầm điện thoại xoay mòng mòng đợi hệ thống gửi thông báo cho điện thoại của bố mẹ.

🎉 **CHÚC MỪNG BẠN ĐÃ HOÀN TẤT ONBOARDING DỰ ÁN FINDKIDS CHORE!** Bạn đã sẵn sàng để viết code rồi đấy!
