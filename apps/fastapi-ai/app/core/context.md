# BỐI CẢNH (CONTEXT): CORE CONFIG (FASTAPI)

## 1. Mô tả Module

Quản lý cấu hình toàn cục và xác thực biến môi trường (Environment Variables) cho con Bot AI (FastAPI).

## 2. Luồng Dữ liệu (Data Flow)

- Sử dụng `pydantic-settings` (class `BaseSettings`) để đọc biến môi trường.
- Mặc định ưu tiên đọc biến từ Hệ thống (Docker/OS). Nếu chạy local, nó sẽ tự tìm file `.env`.

## 3. Những lưu ý kỹ thuật (Gotchas / Security)

- **Bảo mật AI:** Biến `AI_API_KEY` là bắt buộc (Required). Không có biến này thì FastAPI sẽ ném ngoại lệ (Exception) lúc khởi chạy.
- Khác với NestJS, Pydantic tự động ép kiểu dữ liệu (Ví dụ: truyền chuỗi `"6379"` vào biến `REDIS_PORT: int`, nó sẽ tự hiểu là số).

## 4. Tình trạng (TODOs)

- Đã cấu hình xong `BaseSettings`.
- Có thể cần thêm logger config vào khu vực này trong tương lai.
