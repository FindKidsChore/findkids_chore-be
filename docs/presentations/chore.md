# TỔNG KẾT VÀ THUYẾT TRÌNH TÍNH NĂNG: CHORE MODULE (VIỆC NHÀ)

## Phần 1: Danh sách các File đã tạo/chỉnh sửa

- `[NEW] src/modules/chore/chore.controller.ts`: Tiếp nhận HTTP Request giao việc, nộp báo cáo, duyệt việc nhà.
- `[NEW] src/modules/chore/chore.service.ts`: Xử lý logic vòng đời việc nhà (Pending -> Waiting -> Approved/Rejected).
- `[NEW] src/modules/chore/dto/chore.dto.ts`: Định nghĩa schema cho đầu vào (tạo chore, submit, review).
- `[NEW] src/modules/chore/interfaces/ai-service.interface.ts`: Interface gRPC Client giao tiếp với FastAPI.

## Phần 2: Luồng tương tác (Flow & Architecture)

1. **Khởi tạo việc nhà:** `POST /chores` (Parent only). Dữ liệu được ghi vào bảng `AssignedChore` (status: `PENDING`).
2. **Trẻ em nộp báo cáo:** `PUT /chores/:id/submit` (Kid only).
   - Nếu `aiReview = false`: Đổi status thành `WAITING_APPROVAL` (chờ Parent duyệt).
   - Nếu `aiReview = true`:
     - Gửi file ảnh qua mạng sang `fastapi-ai` (thông qua giao thức **gRPC** nội bộ).
     - Trả về kết quả: Nếu AI đánh giá `success = true`, trạng thái tự động thành `APPROVED`. Nếu sai, thành `REJECTED`.
3. **Phụ huynh duyệt (Nếu không dùng AI):** `PUT /chores/:id/review` (Parent only).
4. **Cộng điểm (Gamification Engine):**
   - Bất kể là AI duyệt hay Parent duyệt, một khi trạng thái là `APPROVED`, hệ thống sẽ kích hoạt một **Database Transaction** (`Prisma $transaction`).
   - Transaction này sẽ cập nhật `ChoreStatus`, cộng số lượng `starsReward` vào `starBalance` của bảng `User`, và ghi nhật ký vào bảng `Transaction` (type `EARN`).

```mermaid
sequenceDiagram
    participant P as Parent
    participant K as Kid
    participant C as ChoreController & Service
    participant AI as FastAPI (gRPC)
    participant DB as PostgreSQL

    P->>C: POST /chores (Giao việc)
    C->>DB: Tạo Chore (PENDING)
    
    K->>C: PUT /chores/:id/submit
    alt AI Review = true
        C->>AI: Gửi ảnh qua gRPC
        AI-->>C: Kết quả phân tích (Pass/Fail)
        alt Pass
            C->>DB: Transaction: APPROVED + Cộng sao + Ghi Log
        else Fail
            C->>DB: Đổi status = REJECTED
        end
    else AI Review = false
        C->>DB: Đổi status = WAITING_APPROVAL
        P->>C: PUT /chores/:id/review (Approve)
        C->>DB: Transaction: APPROVED + Cộng sao + Ghi Log
    end
```

## Phần 3: Kịch bản Thuyết trình trước Hội đồng (Presentation Pitch)

**Kính thưa Hội đồng,**
Tiếp theo, em xin phép giới thiệu về "Trái tim" của ứng dụng: **Module Quản lý Việc nhà (Chore Module) kết hợp AI.**

**1. Vấn đề đặt ra (Problem):**
Mục tiêu cốt lõi của ứng dụng là rèn luyện tính tự giác cho trẻ thông qua việc hoàn thành việc nhà để nhận thưởng. Tuy nhiên, nếu phụ huynh quá bận rộn không thể liên tục kiểm tra và duyệt hình ảnh bé gửi, quá trình Gamification (game hóa) sẽ bị gián đoạn, làm giảm hứng thú của trẻ.

**2. Cách giải quyết (Solution):**
Chúng em xây dựng một vòng đời quản lý công việc cực kỳ chặt chẽ (từ Giao việc -> Nộp minh chứng -> Đánh giá). Đặc biệt, ứng dụng đưa ra giải pháp **Tự động hóa đánh giá bằng AI Vision**.
Khi trẻ chụp ảnh căn phòng đã dọn dẹp, hệ thống AI sẽ phân tích hình ảnh và trả kết quả ngay lập tức (Real-time Feedback) thay vì phải đợi bố mẹ đi làm về duyệt.

**3. Điểm nhấn Công nghệ (Technical Highlights):**

- **Kiến trúc Microservices với gRPC:** Thay vì nhồi nhét xử lý AI nặng nề vào NestJS, chúng em đã tách riêng một service `fastapi-ai` bằng Python (ngôn ngữ mạnh nhất về AI). NestJS và FastAPI giao tiếp với nhau nội bộ thông qua giao thức **gRPC** (nhanh hơn REST rất nhiều) nhờ cơ chế Protobuf truyền tải dữ liệu nhị phân.
- **Tính toàn vẹn dữ liệu (ACID Transaction):** Quá trình duyệt việc nhà liên quan trực tiếp đến "Tài sản số" của bé (Số dư sao/điểm). Chúng em đã thiết kế logic **Database Transaction (All-or-Nothing)** ở tầng Repository để đảm bảo tuyệt đối không xảy ra tình trạng "việc nhà báo hoàn thành nhưng chưa cộng sao" nếu hệ thống xảy ra sự cố đột ngột.

**4. Kết quả (Outcome & Future work):**
Hệ thống chạy mượt mà, đảm bảo được nguyên tắc cách ly dữ liệu giữa các luồng. Trong tương lai, chúng em sẽ huấn luyện thêm model Computer Vision tinh vi hơn để chống các trường hợp gian lận (anti-cheat) bằng ảnh tải từ Google, tăng độ tin cậy tuyệt đối cho phụ huynh.
Em xin cảm ơn!
