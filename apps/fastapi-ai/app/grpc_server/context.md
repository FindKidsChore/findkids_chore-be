# GRPC SERVER CONTEXT

## 1. Mô tả Module

Module này chịu trách nhiệm chạy một gRPC Server song song với ứng dụng FastAPI để giao tiếp nội bộ với `nestjs-core`. Cụ thể, module cung cấp dịch vụ `AiService` để nhận và đánh giá hình ảnh chứng minh công việc nhà.

## 2. Luồng Dữ liệu (Data Flow)

- **AI Chấm điểm (YOLOv8):** Nhận request gRPC `AnalyzeChoreImage`. Sử dụng thư viện `ultralytics` dự đoán ảnh. Trả về `isApproved`, `confidence`, `message`.
- **AI Recap (LLM Gemini 3.5 Flash Lite):** Nhận request gRPC `GenerateFamilyRecap`. Trả về bản tin tối 21h `recapMessage`.
- **AI Nhận diện Lời hứa (LLM Gemini 2.5 Flash):** Nhận request gRPC `DetectPromiseIntent`. Phân tích câu chat dưới định dạng Structured Output (JSON) xem có phải lời hứa phần thưởng không. Trả về `isPromise`, `reward`, `targetStars`.

## 3. Những lưu ý kỹ thuật (Gotchas/Security)

- gRPC Server được khởi chạy nền bằng `grpc.aio.server()` trong sự kiện `startup` của FastAPI. Không được gọi `await server.wait_for_termination()` vì nó sẽ block event loop, khiến cho REST API của FastAPI không thể hoạt động.
- Cần cẩn thận khi import các module protobuf (như `ai_pb2`, `ai_pb2_grpc`). Đường dẫn `sys.path` đã được xử lý ở `main.py` để tránh lỗi "ModuleNotFoundError", nên sử dụng absolute import từ gốc ứng dụng (`from app.grpc_server import ai_pb2_grpc`).

## 4. Tình trạng (TODOs)

- Đã hoàn thành tích hợp YOLOv8n (n model) để nhận diện nhanh vật thể trong ảnh chứng minh việc nhà.
- Cần tối ưu thêm dataset và fine-tune YOLO model cho các nghiệp vụ đặc thù (rửa bát, lau nhà...) trong tương lai thay vì dùng pre-trained model chung chung.
