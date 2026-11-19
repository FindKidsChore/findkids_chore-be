# FindKids Chore AI

Service này nạp mô hình YOLO đã huấn luyện tại `models/findkids-chore-v1.pt`, mở HTTP readiness ở cổng 8000 và gRPC `AIService` ở cổng 50051. Chạy **một** Uvicorn worker để tránh nạp nhiều bản mô hình và tranh chấp cổng gRPC.

## Cấu hình và chạy

1. Cài dependencies từ `requirements.txt` trong môi trường Python riêng.
2. Sao chép `.env.example` thành `.env`; giữ bí mật trong máy chạy, không commit.
3. Cấu hình `ALLOWED_IMAGE_HOSTS` bằng tên host **chính xác** của CDN/S3 chứa ảnh bằng chứng (cách nhau bằng dấu phẩy). Để trống thì không tải ảnh và mọi ca chuyển phụ huynh duyệt. Không nhập URL hoặc wildcard.
4. Từ thư mục này chạy `python scripts/generate_proto.py` khi `packages/grpc-protos/src/ai.proto` thay đổi, rồi `python scripts/smoke_model.py` và `python -m unittest discover -s tests -v`.
5. Chạy `uvicorn main:app --host 0.0.0.0 --port 8000 --workers 1`; kiểm tra `GET /health/ready` trả 200 và `healthy: true`.

Backend NestJS cần `AI_GRPC_URL`, `AI_REQUEST_TIMEOUT_MS` và `AI_APPROVAL_THRESHOLD`. Ngưỡng duyệt được kiểm tra cả ở FastAPI và NestJS; `AI_APPROVAL_THRESHOLD=0.80` là mặc định. Không mở gRPC công khai ra Internet; giới hạn mạng nội bộ giữa các service.

## Quy tắc duyệt

Chỉ bảy mã `MAKE_BED`, `CLEAN_ROOM`, `FOLD_CLOTHES`, `CLEAN_DESK`, `FEED_PET`, `WASH_DISHES`, `TAKE_OUT_TRASH` có ánh xạ nhãn của mô hình. Nhiệm vụ phải có ảnh và bật AI review. Chỉ tự duyệt khi thấy nhãn hoàn thành đúng mã nhiệm vụ, vượt ngưỡng và không có nhãn đối nghịch; mọi lỗi tải ảnh, mô hình, timeout hoặc kết quả mơ hồ đều chờ phụ huynh. Hệ thống không tự từ chối hay trừ sao.

Model là bộ phân loại chứng cứ hình ảnh, không chứng minh tuyệt đối trẻ đã làm việc; cần thử trên ảnh thực của từng lớp trước khi bật rộng rãi. Tên nhiệm vụ có thể sửa và không được dùng để suy ra nhãn.

## Triển khai cùng Backend

Chạy migration `20261119090000_ai_chore_review` bằng `npx prisma migrate deploy` trong `apps/nestjs-core` trước khi chạy phiên bản API/worker mới. Các nhiệm vụ cũ không được tự gán mã AI; tiếp tục duyệt thủ công. `docker-compose.yml` và `docker-compose.dev.yml` có cấu hình kết nối nội bộ; cần thiết lập `ALLOWED_IMAGE_HOSTS` theo host ảnh đang dùng trước khi thử duyệt AI.

Kiểm thử tích hợp tối thiểu: tạo nhiệm vụ với một mã hỗ trợ, bắt buộc ảnh, bật AI; gửi ảnh đúng/ảnh sai/ảnh không rõ; xác nhận chỉ ca đúng và đủ tin cậy nhận `reviewSource=AI`, `aiModelVersion` và sao được cộng đúng một lần. Kiểm tra thêm gửi lại request, duyệt phụ huynh đồng thời, ảnh URL lỗi và service AI ngừng hoạt động. Chưa coi bộ unit test là thay thế cho kiểm thử ảnh/DB thật.
