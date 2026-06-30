# Code Flow: Luồng chấm điểm tự động bằng AI (AI Scoring Flow)

Tài liệu này giải thích chi tiết cơ chế giao tiếp gRPC giữa hệ thống lõi NestJS (Backend API) và hệ thống xử lý AI FastAPI để chấm điểm hình ảnh Việc nhà bằng mô hình YOLOv8.

## 1. Phân tích ảnh với mô hình AI

- **Tên tính năng / Tên hàm xử lý chính**: Chấm điểm minh chứng việc nhà. Client gửi request tại `analyzeChoreImage` và Server xử lý tại `analyzeImage`.
- **Vị trí file**:
  - [ai.service.ts: L42-L64](../../apps/nestjs-core/src/modules/ai/ai.service.ts#L42-L64) (Client)
  - [main.py: L40-L53](../../apps/fastapi-ai/main.py#L40-L53) (Server)
- **Giải thích thuật toán / Kỹ thuật khó**:
  - **Kiến trúc Microservices qua gRPC**: Sử dụng gRPC thay vì RESTful API truyền thống giúp giao tiếp nhị phân (Protobuf + HTTP/2) giữa NodeJS và Python cực nhanh, phù hợp cho AI.
  - **Cơ chế Fallback an toàn (Resilience Pattern)**: AI Worker có thể sập (OOM). Khối `try-catch` bọc lời gọi gRPC giúp chặn lỗi treo server; nếu sập, trả về trạng thái Fallback (Duyệt tay) thay vì lỗi API.
- **Luồng gọi (Call Flow)**:
  1. **ChoreService** nhận ảnh, gọi hàm `analyzeChoreImage` của **AiService**.
  2. **AiService** (NestJS) gói dữ liệu `imageUrl` và `choreType` thành `AnalyzeImageRequest`.
  3. NestJS gửi gRPC Request đến FastAPI qua cổng 50051.
  4. **FastAPI gRPC Server** tải ảnh, phân tích qua mô hình YOLOv8 (`yolov8n.pt`).
  5. FastAPI so khớp kết quả Labels và Confidence với yêu cầu.
  6. FastAPI trả kết quả `AnalyzeImageResponse` (`isApproved`, `confidence`) qua gRPC.
  7. **AiService** nhận kết quả chuyển cho **ChoreService** quyết định trạng thái DB.
