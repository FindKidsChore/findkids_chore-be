# Báo cáo Tổng kết Tính năng: Module Chore

## Phần 1: Sơ đồ Kiến trúc Tổng thể (Visual Diagram)

Cronjob chạy độc lập trên `nestjs-worker` để giảm tải cho Core API (`nestjs-core`). Khi phụ huynh tạo một AssignedChore lặp lại, nó đóng vai trò là một template. Cronjob mỗi phút sẽ quét DB và tự động clone ra các instance cho trẻ thực hiện đúng giờ (alarmTime).

```mermaid
sequenceDiagram
    actor P as Phụ huynh (Client)
    participant Core as NestJS Core (API)
    participant DB as Database (Prisma)
    participant Worker as NestJS Worker (Cron)

    P->>Core: POST /api/v1/chores/batch (kidIds, requestId, lịch lặp)
    Core->>DB: Lưu khóa yêu cầu và mẫu riêng cho từng bé
    Note over Worker: Chạy ngầm định kỳ (EVERY_MINUTE)
    Worker->>DB: Quét các Template cần lặp hôm nay & đúng giờ
    DB-->>Worker: Trả về danh sách Templates
    Worker->>DB: Clone ra AssignedChore (PENDING) cho trẻ
```

## Phần 2: Kịch bản Thuyết trình trước Hội đồng (Pitch)

**Vấn đề đặt ra (Problem):**
Phụ huynh mong muốn giao việc nhà lặp lại hằng ngày hoặc theo lịch cố định (T2, T4, T6). Tuy nhiên, nếu bắt phụ huynh phải tạo thủ công (One-off Chore) mỗi ngày thì sẽ rất phiền toái.
Thách thức kiến trúc đặt ra ở đây là: Nếu áp dụng phương pháp lưu trữ thông thường của các ứng dụng quản lý lịch trình (chỉ lưu 1 sự kiện gốc và dùng thuật toán để tính toán/hiển thị ảo các sự kiện lặp lại khi truy vấn - Compute on Read), thì hệ thống sẽ không có chỗ (bản ghi vật lý) để lưu trữ trạng thái của từng nhiệm vụ. Mỗi lần bé làm việc nhà là một giao dịch độc lập (Ví dụ: Hôm nay bé đã hoàn thành chưa? Hình ảnh minh chứng hôm nay nộp là gì? Phụ huynh duyệt hay từ chối?), do đó không thể chỉ dùng cách "hiển thị ảo".

**Cách giải quyết (Solution):**
Hệ thống cho phép phụ huynh tạo việc lặp lại ĐÚNG 1 LẦN. Bản ghi này sẽ được lưu lại làm **Bản mẫu (Template)** với cấu hình `repeatSchedule`.
Để giải quyết bài toán lưu trữ trạng thái cá biệt, thay vì sinh trước hàng loạt bản ghi cho 365 ngày (làm phình to cơ sở dữ liệu), chúng tôi thiết lập ứng dụng Worker chuyên biệt chạy Cronjob sinh dữ liệu "Just-in-time" (Đúng lúc). Cứ đúng khung giờ, Worker sẽ tự động nhân bản (clone) Bản mẫu thành một nhiệm vụ vật lý độc lập cho ngày hôm đó, cấp cho nó một `ID` riêng để lưu vết tiến độ của trẻ.

**Điểm nhấn Công nghệ (Technical Highlights):**

- **Physicalization vs Virtual Projection:** Lựa chọn phương pháp Physicalization (Vật lý hóa) bản ghi thay vì Virtual Projection (Chiếu ảo) vì bản chất ứng dụng giao việc mang tính chất giao dịch trạng thái (Stateful) chứ không chỉ là sự kiện hiển thị (Stateless).
- **Kiến trúc phân tán Microservices/Worker:** Tách bạch hoàn toàn khối lượng công việc quét Cronjob định kỳ sang `nestjs-worker`. Nếu số lượng gia đình tăng vọt (hàng ngàn cronjob cần chạy), worker có thể được scale độc lập mà không làm nghẽn băng thông xử lý API của người dùng trên `nestjs-core`.
- **Sinh dữ liệu Just-in-time:** Ngăn chặn việc Database bị bùng nổ kích thước (DB Bloat) nếu dùng cách thức sinh trước dữ liệu (Pre-generation).

**Kết quả & Tương lai (Outcome & Future work):**
Bố mẹ được hoàn toàn giải phóng khỏi việc giao việc thủ công. Database được giữ tinh gọn tối đa. Trong tương lai, có thể kết hợp AI để tự động điều chỉnh lịch lặp lại (VD: dời lịch dọn phòng vào cuối tuần nếu bé hay quên vào ngày thường).

---

## Phần 3: Quy ước Giao tiếp FE-BE & Trải nghiệm Màn hình "Nhiệm vụ" (Parent UX)

### 1. Trải nghiệm danh sách và chi tiết

- Chạm vào thẻ để mở **Chi tiết nhiệm vụ**. Màn Chi tiết sử dụng bản ghi đã tải từ `GET /api/v1/chores/family`. Nhiệm vụ đang chờ làm có nút **Chỉnh sửa**.
- Ô tích của nhiệm vụ chưa nộp hoặc cần làm lại mở bảng **Xác nhận đã hoàn thành**. Nhiệm vụ có yêu cầu minh chứng hiển thị icon camera. Ô tích của nhiệm vụ đã nộp mở Chi tiết để xem bài.

### 2. Hợp đồng giao và duyệt nhiệm vụ

- Giao cho nhiều bé dùng một yêu cầu có khóa chống giao trùng. Backend tạo nhiệm vụ riêng cho từng bé trong cùng giao dịch. [Luồng giao nhiệm vụ](../03-Thiet_Ke_Tinh_Nang/UC_ChoreAdd/code_flow.md)
- Xác nhận hoàn thành trực tiếp có thể áp dụng trước khi bé nộp minh chứng. Mỗi lượt đã duyệt chỉ có một lần cộng sao. [Luồng duyệt nhiệm vụ](../03-Thiet_Ke_Tinh_Nang/UC_ChoreApprove/code_flow.md)

---

## Phần 4: Cải tiến Quy trình Nộp/Duyệt Việc nhà & Phát sự kiện Thời gian thực

### 1. Chuẩn hóa Mô hình Trạng thái (Chore Status Simplification)

- **Loại bỏ trạng thái trung gian dư thừa**: Đã loại bỏ hoàn toàn trạng thái `IN_PROGRESS` (đang thực hiện) khỏi quy trình. Chu trình việc nhà được tinh gọn tối đa: `PENDING` (Chờ làm) ➔ `WAITING_APPROVAL` (Chờ duyệt) ➔ `APPROVED` (Đã duyệt) hoặc `REJECTED` (Từ chối).
- **Lý do kiến trúc**: Việc thêm trạng thái trung gian `IN_PROGRESS` gây phức tạp không cần thiết cho trải nghiệm của trẻ em (phải bấm nhận việc rồi mới bấm nộp bài) và làm tăng số lần chuyển đổi trạng thái trong CSDL mà không đem lại giá trị nghiệp vụ thực tế.

### 2. Các cách duyệt nhiệm vụ

- Khi bé nộp bài, nhiệm vụ thường chuyển sang `WAITING_APPROVAL`. Nếu nhiệm vụ bật AI và ảnh đạt yêu cầu, hệ thống có thể tự duyệt. Một số kết quả AI yêu cầu bé chụp lại trước khi chuyển bài cho phụ huynh.
- Khi phụ huynh xác nhận trực tiếp, Backend đặt nguồn duyệt `PARENT` và dùng giao dịch duyệt để cộng sao. Luồng này không gọi AI.

### 3. Giao tiếp thời gian thực qua Socket.IO

- Core phát các sự kiện `chore_created`, `chore_submitted`, `chore_reviewed`, `chore_updated` và `chore_deleted` vào phòng gia đình. `chore_reviewed` chứa trạng thái duyệt và ID lượt nhiệm vụ.
- **Tối ưu trải nghiệm Frontend**: DTO sự kiện `chore_submitted` được bổ sung `kidName` và `message` động (ví dụ: _"Bé vừa hoàn thành việc... và cần Phụ huynh kiểm tra duyệt!"_) giúp UI của cả Phụ huynh và Bé lập tức cập nhật trạng thái mới mà không cần thực hiện polling hay tải lại trang.

---

## Phần 5: Kiến trúc Direct Upload Ảnh Minh Chứng (AWS S3 Presigned URL)

Một phần cực kỳ quan trọng trong luồng nộp bài (Submit Chore) của bé là **Tải ảnh minh chứng (Proof Image)**.

### 1. Vấn đề của luồng tải ảnh truyền thống

Thông thường, khi người dùng tải ảnh lên, Mobile App sẽ gửi nguyên cục Binary ảnh 5MB lên Server NestJS, sau đó Server NestJS mới tải tiếp 5MB đó lên AWS S3. Cách làm này tạo ra nút thắt cổ chai cực lớn (Memory & Bandwidth Bottleneck). Nếu có 100 bé nộp ảnh cùng lúc, Server sẽ phải gánh 500MB dữ liệu truyền qua lại, rất dễ bị OOM (Out Of Memory) và sập mạng.

### 2. Giải pháp: Kiến trúc Direct Upload phi tập trung

Chúng tôi thiết kế lại luồng upload theo chuẩn Serverless:

- Bé bấm "Chụp ảnh" -> App gửi request xin phép (dung lượng chỉ 1KB) lên Server NestJS.
- Server kiểm tra quyền hạn, dùng IAM Secret Key để **Ký một chữ ký điện tử (Presigned URL)** có thời hạn đúng 15 phút rồi trả về cho App.
- App sử dụng đường link được cấp phép này để đẩy **trực tiếp 5MB ảnh thẳng lên AWS S3**.

### 3. Ưu điểm Kiến trúc

Nhờ cơ chế này, Server Backend NestJS hoàn toàn "rảnh tay" (Zero-Load), không phải tốn dù chỉ 1 MB RAM nào để chứa ảnh của user. Tốc độ upload của người dùng cũng tăng lên tối đa vì họ kết nối trực tiếp với hạ tầng CDN khổng lồ của Amazon.
