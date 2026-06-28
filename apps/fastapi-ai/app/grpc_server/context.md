# GRPC SERVER CONTEXT

## 1. Mô tả Module

Module này chịu trách nhiệm chạy một gRPC Server song song với ứng dụng FastAPI để giao tiếp nội bộ với `nestjs-core`. Cụ thể, module cung cấp dịch vụ `AiService` để nhận và đánh giá hình ảnh chứng minh công việc nhà.

## 2. Luồng Dữ liệu (Data Flow)

- Nhận request gRPC từ `nestjs-core` (thông qua hàm `AnalyzeChoreImage`). Payload bao gồm `image_url` và `chore_type`.
- (Hiện tại) Sử dụng logic Mock (giả lập) để sinh kết quả ngẫu nhiên (80% pass).
- Trả về response gRPC bao gồm:
  - `success`: boolean (Đạt hay không đạt)
  - `score`: float (Điểm số độ tin cậy)
  - `feedback`: string (Lời nhận xét để báo lại cho người dùng)

## 3. Những lưu ý kỹ thuật (Gotchas/Security)

- gRPC Server được khởi chạy nền bằng `grpc.aio.server()` trong sự kiện `startup` của FastAPI. Không được gọi `await server.wait_for_termination()` vì nó sẽ block event loop, khiến cho REST API của FastAPI không thể hoạt động.
- Cần cẩn thận khi import các module protobuf (như `ai_pb2`, `ai_pb2_grpc`). Đường dẫn `sys.path` đã được xử lý ở `main.py` để tránh lỗi "ModuleNotFoundError", nên sử dụng absolute import từ gốc ứng dụng (`from app.grpc_server import ai_pb2_grpc`).

## 4. Tình trạng (TODOs)

- **Technical Debt**: Logic hiện tại chỉ là random mock. Cần tích hợp model Vision AI (ví dụ YOLO, ResNet, hoặc gọi API của OpenAI/Gemini) thực sự để tải ảnh từ `image_url` về, phân tích `chore_type`, và trả về kết quả chính xác.
