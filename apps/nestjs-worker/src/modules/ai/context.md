# CONTEXT: AI Module (gRPC Client)

## 1. Mô tả Module

`AiModule` đóng vai trò là "cầu nối" (Client) gRPC để giao tiếp với hệ thống Trí tuệ Nhân tạo (`fastapi-ai`). Nhiệm vụ chính là gửi hình ảnh minh chứng việc nhà sang cho mô hình Computer Vision (YOLOv8) để phân tích, sau đó nhận về kết quả (Đạt/Không đạt, Độ tin cậy) để quyết định cộng sao tự động.

## 2. Luồng Dữ liệu (Data Flow)

- **AI Chấm điểm (Computer Vision):** `ChoreService` gọi `AiService.analyzeChoreImage(url, type)`.
- **AI Phân tích Insights (LLM):** Cron Job gọi `AiService.generateDashboardInsights(data)`.
- **AI Nhận diện Lời hứa (Intent):** `IntentProcessor` (BullMQ `ai-intent`) nhận job từ Chat, gọi `AiService.detectPromiseIntent(content)` để dùng LLM (Gemini 2.5 Flash) bắt bài ý định tạo phần thưởng. Trả về `isPromise`, `reward`, `targetStars`. Nếu có, gọi HTTP POST về `nestjs-core` để gửi tin nhắn gợi ý.
- **Truyền tải (Transport):** `AiService` sử dụng `ClientGrpc` (của NestJS Microservices) truyền request dưới dạng Protobuf (`ai.proto`) qua TCP Port 50051 tới `fastapi-ai`.

## 3. Những lưu ý kỹ thuật (Gotchas/Security)

- **Protocol Buffers:** File `ai.proto` là hợp đồng giao tiếp duy nhất giữa NestJS và FastAPI. Khi có bất kỳ thay đổi nào về input/output, phải cập nhật file `.proto` này và build lại code Python.
- **Tính Không đồng bộ (Async/Await):** Quá trình phân tích ảnh bằng YOLO có thể mất từ 100ms - 2s tùy hệ thống. NestJS sử dụng `firstValueFrom` hoặc `lastValueFrom` của RxJS để chuyển đổi Observable thành Promise.
- **Cơ chế Fallback:** Đây là nguyên tắc quan trọng. Nếu FastAPI chết, hoặc AI phân tích trả về confidence thấp (<0.8), hệ thống **BẮT BUỘC** phải rẽ nhánh (fallback) trạng thái Chore về `WAITING_APPROVAL` để phụ huynh duyệt thủ công. Không được để lỗi AI làm gián đoạn luồng nghiệp vụ của người dùng.

## 4. Tình trạng (TODOs)

- Hiện tại đã hoàn thành luồng gRPC và fallback.
- Cần tối ưu thời gian timeout cho gRPC request để tránh gián đoạn connection của Client nếu model load chậm.

## Tiêu chuẩn Code (JSDoc)

- Bắt buộc phải có bình luận JSDoc cho tất cả các Controller và Service.
- Chú thích rõ ràng tham số (@param), kết quả trả về (@returns) và ngoại lệ (@throws) để đảm bảo chất lượng tài liệu nội bộ và quá trình sinh Swagger tự động.
