# Giải thuật & Cơ chế: Chấm điểm tự động bằng AI (YOLOv8 & gRPC)

Tài liệu này giải thích chi tiết các quyết định thiết kế kiến trúc và giải thuật trong hệ thống chấm điểm việc nhà tự động (AI Scoring) của dự án FINDKIDS CHORE.

## 1. Bài toán đặt ra

Trong một ứng dụng quản lý việc nhà, phụ huynh thường mất nhiều thời gian để kiểm tra (review) từng bức ảnh chứng minh do trẻ nộp lên. Hệ thống cần một cơ chế tự động nhận diện hình ảnh và đánh giá mức độ hoàn thành công việc để giảm tải cho phụ huynh, tạo trải nghiệm Gamification liền mạch cho trẻ.

## 2. Quyết định Kiến trúc: NestJS (gRPC Client) + FastAPI (gRPC Server)

Thay vì tích hợp trực tiếp thư viện Python/AI vào Node.js (cực kỳ khó khăn và không tối ưu hiệu suất) hoặc sử dụng REST API truyền thống, hệ thống chọn kiến trúc **Microservices qua gRPC**.

### Lý do chọn gRPC:

1. **Hiệu suất cao (High Performance):** gRPC chạy trên HTTP/2, dữ liệu được truyền tải dạng nhị phân (Protobuf) thay vì văn bản (JSON) giúp giảm kích thước payload, tăng tốc độ truyền tải - rất quan trọng khi xử lý stream hình ảnh liên tục.
2. **Khả năng mở rộng (Scalability):** Hệ thống AI (FastAPI/Python) có thể được deploy trên một server chuyên dụng có GPU độc lập với Backend chính (NestJS), dễ dàng mở rộng (scale-out) khi lượng người dùng tăng cao.
3. **Strong Typing (Contract-First):** Việc sử dụng file `.proto` giúp cả NestJS và FastAPI ràng buộc chặt chẽ kiểu dữ liệu đầu vào và đầu ra (`AnalyzeImageRequest`, `AnalyzeImageResponse`).

## 3. Thuật toán Cốt lõi: Nhận diện vật thể với YOLOv8 (Object Detection)

### Tại sao là YOLOv8?

- **Tốc độ (Real-time Processing):** YOLO (You Only Look Once) phiên bản 8 (Nano - `yolov8n.pt`) nổi tiếng với khả năng xử lý hình ảnh tốc độ cao (real-time) với cấu hình phần cứng trung bình.
- **Phù hợp với các loại Chore cơ bản:** YOLOv8 pre-trained trên tập dữ liệu COCO (chứa 80 nhãn cơ bản như giường, cốc, chổi, sách vở...), hoàn toàn đủ khả năng đánh giá các việc nhà như "Gấp chăn màn", "Dọn đồ chơi".

### Cách thức hoạt động:

1. **Tải ảnh:** FastAPI nhận URL từ gRPC request, thực hiện download ảnh bằng thư viện `httpx` hoặc `requests`.
2. **Tiền xử lý (Preprocessing):** Ảnh được chuyển đổi định dạng, resize về kích thước chuẩn của YOLO (vd: 640x640) và chuyển thành ma trận Tensor.
3. **Dự đoán (Inference):** YOLO model sẽ quét bức ảnh, sinh ra các Bounding Box, nhãn (Labels) và độ tin cậy (Confidence Score).
4. **Logic Phân giải (Heuristic Mapping):** Hệ thống sẽ map `choreType` (loại việc nhà) với các nhãn dự đoán được.
   - Ví dụ: `choreType = "MAKE_BED"` -> AI cần tìm nhãn `bed` và tính toán diện tích/hình khối để xem giường đã gọn chưa (Hoặc trong bản MVP, chỉ cần detect được cái giường với độ tin cậy cao `> 0.6` là đạt).
5. **Đưa ra quyết định (Decision Making):** Trả về `isApproved = true/false` và `confidence`.

## 4. Cơ chế Fallback và Chống đứt gãy (Resilience)

Bản chất của các model AI là **khó đoán (Non-deterministic)** và các server AI (Python) thường tốn nhiều bộ nhớ (Dễ OOM hoặc Crash). Để đảm bảo hệ thống Node.js không bị treo khi AI Server lỗi:

- **Circuit Breaker / Timeout:** Request gRPC từ NestJS được set timeout.
- **Try-Catch Fallback:** (Xem [ai.service.ts](../../apps/nestjs-core/src/modules/ai/ai.service.ts#L55-L63)). Bất cứ khi nào kết nối gRPC thất bại, thay vì ném ra Exception làm chết request của user, hệ thống sẽ trả về **Fallback Object** `isApproved = false, confidence = 0`.
- **Chuyển về Duyệt thủ công (Graceful Degradation):** Tại `ChoreService`, nếu nhận được Fallback Object hoặc độ tin cậy thấp (`< 0.4`), thay vì đánh rớt chore của bé, hệ thống khéo léo chuyển trạng thái Chore về `WAITING_APPROVAL` để Phụ huynh duyệt tay. Trải nghiệm người dùng được giữ nguyên vẹn.
