# FastAPI AI gRPC context

`main.py` nạp mô hình đã huấn luyện `models/findkids-chore-v1.pt` một lần trong FastAPI lifespan, khởi chạy `grpc.aio.server` trên cổng `AI_GRPC_PORT` (mặc định 50051) và dừng server khi shutdown. Chạy một Uvicorn worker; HTTP `GET /health/ready` chỉ trả 200 khi mô hình đã nạp thành công.

Hợp đồng gRPC chuẩn là `packages/grpc-protos/src/ai.proto` ở root Backend; `proto/ai.proto` là bản mirror. Sau khi sửa proto, chạy `apps/fastapi-ai/scripts/generate_proto.py` để tạo lại Python stubs. RPC `AnalyzeImage` nhận `imageUrl` và mã `choreType` ổn định, trả `isApproved`, `confidence`, `message`, `detectedLabel`, `modelVersion`. `HealthCheck` phản ánh trạng thái mô hình. Các RPC recap, intent và insights vẫn có trong contract, nhưng không phải căn cứ duyệt ảnh; không coi stub insights là kết quả phân tích thật.

`ImageLoader` chỉ nhận HTTPS từ các hostname chính xác trong `ALLOWED_IMAGE_HOSTS`, giới hạn kích thước/định dạng ảnh, chặn địa chỉ mạng nội bộ và redirect. Danh sách host rỗng nghĩa là không tải ảnh. `ChoreInferenceEngine` ánh xạ bảy mã việc nhà sang cặp nhãn hoàn thành/chưa hoàn thành; chỉ trả `AI_APPROVED` khi có bằng chứng đúng lớp, confidence đủ ngưỡng và không có nhãn đối nghịch. Ảnh mơ hồ, mã không hỗ trợ, lỗi tải ảnh, timeout hoặc mô hình lỗi đều trả kết quả không duyệt để NestJS chuyển sang phụ huynh, **không tự từ chối**.

Không ghi URL ảnh đã ký hoặc credentials vào log. Hướng dẫn chạy, cấu hình và smoke test ở `apps/fastapi-ai/README.md`. Chưa xác nhận độ chính xác trên bộ ảnh thực tế của thiết bị.
