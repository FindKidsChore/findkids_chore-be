# BỐI CẢNH (CONTEXT): CORE CONFIG (FASTAPI)

## 1. Mô tả Module

Quản lý cấu hình toàn cục và xác thực biến môi trường (Environment Variables) cho con Bot AI (FastAPI).

## 2. Luồng Dữ liệu (Data Flow)

- Sử dụng `pydantic-settings` (class `BaseSettings`) để đọc biến môi trường.
- Mặc định ưu tiên đọc biến từ Hệ thống (Docker/OS). Nếu chạy local, nó sẽ tự tìm file `.env`.

## 3. Những lưu ý kỹ thuật (Gotchas / Security)

- **Bảo mật AI:** Biến `AI_API_KEY` là bắt buộc (Required). Không có biến này thì FastAPI sẽ ném ngoại lệ (Exception) lúc khởi chạy.
- Khác với NestJS, Pydantic tự động ép kiểu dữ liệu (Ví dụ: truyền chuỗi `"6379"` vào biến `REDIS_PORT: int`, nó sẽ tự hiểu là số).

## 4. Hệ thống Logging (Loguru)

- Cấu hình Logging đã được chuyển sang `loguru` (`logger.py`).
- Tự động thay đổi Log Level dựa trên môi trường (ENVIRONMENT / NODE_ENV):
  - **Dev:** `DEBUG` (hiển thị các thông tin debug cần thiết).
  - **Prod:** `INFO` (chỉ hiển thị logs từ mức INFO trở lên).
- Logs được in trực tiếp ra Console với màu sắc (Colorize) để dễ debug.
- File log lưu tại thư mục `logs/` (đã được ignore trên Git) dưới định dạng `app_{time}.log`.
- Thiết lập giới hạn kích thước file 10MB (`rotation="10 MB"`) và tự động nén zip (chỉ giữ trong 14 ngày).
- **Middleware Log Request:** Đã định nghĩa HTTP middleware tại `main.py` để tự động ghi log mọi request kèm thời gian xử lý (ms) và HTTP status code.

## 5. Tình trạng (TODOs)

- Đã cấu hình xong `BaseSettings` (Pydantic).
- Hệ thống Logging (Loguru) đã tích hợp thành công.
