# FastAPI AI config context

`Settings` trong `config.py` dùng `pydantic-settings`; biến môi trường hệ điều hành ghi đè `.env` ở root Backend hoặc thư mục `apps/fastapi-ai`. `AI_API_KEY` hiện có mặc định rỗng, **không** phải điều kiện nạp mô hình; không mô tả nó là cơ chế xác thực gRPC đang hoạt động. Giới hạn truy cập gRPC bằng mạng nội bộ.

Cấu hình duyệt ảnh: `YOLO_MODEL_PATH`, `YOLO_DEVICE`, `YOLO_DETECTION_THRESHOLD`, `AI_APPROVAL_THRESHOLD`, `AI_GRPC_PORT`, `ALLOWED_IMAGE_HOSTS`, `MAX_IMAGE_SIZE_MB`, `MAX_IMAGE_PIXELS`, `IMAGE_DOWNLOAD_TIMEOUT_SECONDS`, `AI_ANALYSIS_TIMEOUT_SECONDS`. Pydantic kiểm tra phạm vi số và bắt buộc ngưỡng phát hiện không cao hơn ngưỡng tự duyệt. `ALLOWED_IMAGE_HOSTS` rỗng là trạng thái an toàn mặc định: ảnh không được tải và ca đó phải duyệt thủ công.

Không commit `.env` hoặc log secrets, URL ảnh đã ký. Xem `.env.example` và `apps/fastapi-ai/README.md` để cấu hình môi trường. `logger.py` cấu hình Loguru; không giả định có middleware ghi mọi HTTP request nếu code `main.py` không định nghĩa.
