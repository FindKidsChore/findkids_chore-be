# GRPC SERVER CONTEXT

## 1. Mô tả Module

Module này chịu trách nhiệm chạy một gRPC Server song song với ứng dụng FastAPI để giao tiếp nội bộ với `nestjs-core`. Cụ thể, module cung cấp dịch vụ `AiService` để nhận và đánh giá hình ảnh chứng minh công việc nhà.

## 2. Luồng Dữ liệu (Data Flow)

- Nhận request gRPC từ `nestjs-core` (thông qua hàm `AnalyzeChoreImage`). Payload bao gồm `image_url` và `chore_type`.
- Sử dụng thư viện `ultralytics` (YOLOv8) để dự đoán (predict) trên hình ảnh được tải về. Nếu detect được đối tượng có độ tin cậy > 0.6 thì trả về Approved.
- Trả về response gRPC bao gồm:
  - `isApproved`: boolean (Đạt hay không đạt)
  - `confidence`: float (Điểm số độ tin cậy của YOLO)
  - `message`: string (Lời nhận xét để báo lại cho người dùng)

## 3. Những lưu ý kỹ thuật (Gotchas/Security)

- gRPC Server được khởi chạy nền bằng `grpc.aio.server()` trong sự kiện `startup` của FastAPI. Không được gọi `await server.wait_for_termination()` vì nó sẽ block event loop, khiến cho REST API của FastAPI không thể hoạt động.
- Cần cẩn thận khi import các module protobuf (như `ai_pb2`, `ai_pb2_grpc`). Đường dẫn `sys.path` đã được xử lý ở `main.py` để tránh lỗi "ModuleNotFoundError", nên sử dụng absolute import từ gốc ứng dụng (`from app.grpc_server import ai_pb2_grpc`).

## 4. Tình trạng (TODOs)

- Đã hoàn thành tích hợp YOLOv8n (n model) để nhận diện nhanh vật thể trong ảnh chứng minh việc nhà.
- Cần tối ưu thêm dataset và fine-tune YOLO model cho các nghiệp vụ đặc thù (rửa bát, lau nhà...) trong tương lai thay vì dùng pre-trained model chung chung.
