# CƠ CHẾ: GIAO TIẾP ĐA NGÔN NGỮ (NODE.JS & PYTHON) QUA gRPC

## 1. Bài toán đặt ra (The Problem)

Trong hệ thống FINDKIDS CHORE, chúng ta có 2 khối công việc hoàn toàn khác biệt về bản chất:

1. **API Gateway & Business Logic:** Xử lý hàng ngàn request CRUD (Tạo việc, Mua đồ, Nhắn tin) mỗi giây. Yêu cầu tính bất đồng bộ cao (I/O Bound). => Node.js (NestJS) là sự lựa chọn hoàn hảo.
2. **AI Computer Vision (Nhận diện ảnh):** Đưa ảnh qua model YOLOv8 để đếm số lượng vật thể, tính toán khung hình (Bounding Box). Đây là công việc tiêu tốn rất nhiều CPU/GPU (CPU Bound). => Python (FastAPI/PyTorch) là tiêu chuẩn ngành.

Nếu nhét chung AI Model vào Node.js, luồng xử lý chính (Event Loop) của Node.js sẽ bị "đóng băng" (blocked), khiến toàn bộ người dùng khác không thể truy cập ứng dụng khi có 1 bé đang tải ảnh lên để chấm điểm. Do đó, bắt buộc phải tách ra thành kiến trúc **Microservices**.

Nhưng câu hỏi tiếp theo là: **Làm sao để 2 Microservices này nói chuyện với nhau nhanh nhất?** Nếu dùng REST API (JSON qua HTTP/1.1), file ảnh Base64 sẽ phình to kích thước lên khoảng 33%, và việc parse JSON qua lại giữa 2 service sẽ tạo ra độ trễ (Latency) rất lớn.

## 2. Giải pháp: Remote Procedure Call (gRPC) & Protocol Buffers

Thay vì dùng REST API, hệ thống sử dụng **gRPC** do Google phát triển để giao tiếp giữa NestJS và FastAPI.

### Cơ chế hoạt động:

1. **Contract-First (Định nghĩa hợp đồng trước):** Cả Node.js và Python đều dùng chung một file `.proto` (Protocol Buffers) để định nghĩa cấu trúc dữ liệu.
   ```proto
   message AIReviewRequest {
       bytes imagePayload = 1;
       string choreType = 2;
   }
   ```
2. **Binary Serialization (Mã hóa nhị phân):** Thay vì gửi đoạn text JSON dài dòng `{"imagePayload": "base64...", "choreType": "dish_washing"}`, gRPC mã hóa toàn bộ dữ liệu thành mã nhị phân (0 và 1) cực kỳ nhỏ gọn. File ảnh được truyền đi nguyên bản (Raw bytes) mà không cần chuyển sang Base64.
3. **HTTP/2 & Multiplexing:** gRPC chạy trên nền HTTP/2, cho phép gửi hàng trăm bức ảnh cùng lúc trên một kết nối (connection) duy nhất tới máy chủ AI, thay vì phải mở/đóng kết nối liên tục như REST.

## 3. Điểm nhấn Kiến trúc (Architecture Highlights)

- **Performance (Hiệu năng):** Nhanh hơn từ 7 đến 10 lần so với việc dùng REST API để truyền file ảnh. Thời gian xử lý AI (Inference Time) vốn đã lâu (khoảng 500ms - 1s), nên việc giảm thiểu độ trễ mạng (Network Latency) nhờ gRPC là cực kỳ quan trọng để đem lại trải nghiệm mượt mà cho bé.
- **Type Safety (An toàn kiểu dữ liệu):** Nhờ file `.proto`, nếu bên Python đổi tên biến trả về từ `score` thành `points`, code bên Node.js sẽ báo lỗi đỏ ngay lúc compile (biên dịch), ngăn chặn lỗi sập server lúc runtime (đang chạy).
- **Decoupling (Tính lỏng lẻo):** Nếu ngày mai team AI muốn viết lại toàn bộ bằng C++ hoặc Go để chạy nhanh hơn, team Node.js không cần sửa dù chỉ 1 dòng code, vì cả 2 vẫn giao tiếp chung qua "hợp đồng" `.proto`.
