# BỐI CẢNH (CONTEXT): CONFIG MODULE (NESTJS)

## 1. Mô tả Module

Module này chịu trách nhiệm nạp (load) và kiểm duyệt (validate) tất cả các biến môi trường (Environment Variables) từ file `.env` hoặc từ hệ thống (khi chạy trên VPS/Docker).

## 2. Luồng Dữ liệu (Data Flow)

- Đọc biến môi trường thông qua `@nestjs/config`.
- Dữ liệu chạy qua phễu lọc của thư viện **Zod** (`envSchema` trong file `env.config.ts`).
- Nếu tất cả các biến (như `DATABASE_URL`, `JWT_SECRET`) đạt chuẩn, NestJS mới được phép khởi động.

## 3. Những lưu ý kỹ thuật (Gotchas / Security)

- **THÊM BIẾN MỚI:** Khi bất kỳ lập trình viên nào muốn khai báo thêm một biến môi trường mới vào file `.env`, họ **BẮT BUỘC** phải thêm biến đó vào schema của Zod tại `src/config/env.config.ts`. Nếu không, biến đó sẽ không được NestJS nhận diện và báo lỗi.
- File `.env` chứa mật khẩu tuyệt đối không được phép commit lên Git.
- Module này đã được đặt là `isGlobal: true` trong `app.module.ts`, nên các module khác có thể gọi `ConfigService` ở bất kỳ đâu mà không cần import lại.

## 4. Hệ thống Logging (Winston)

- Đã tích hợp `winston` và `winston-daily-rotate-file` thay cho logger mặc định của NestJS.
- Tự động thay đổi Log Level dựa trên môi trường (NODE_ENV):
  - **Dev:** `debug` (hiển thị thông tin debug và các log trên).
  - **Prod:** `info` (chỉ hiển thị các logs cần thiết).
- Tự động xoay vòng file mỗi ngày (chỉ giữ log 14 ngày) với giới hạn kích thước tối đa 10MB (`maxSize: '10m'`).
- Tách riêng `error-%DATE%.log` và `combined-%DATE%.log`.
- Thư mục lưu trữ: `logs/` (đã được ignore qua Git).
- **Middleware Log Request:** Đã tích hợp `LoggerMiddleware` ghi lại mọi request tới API với định dạng (HTTP Method, URL, Status Code, Thời gian xử lý ms).

## 5. Tình trạng (TODOs)

- Config validation (Zod) đã thiết lập xong và hoạt động ổn định.
- Logging (Winston) đã hoàn thành và áp dụng ở cấp độ toàn cục (`main.ts`).
- Chưa có hàm custom để load cấu hình từ các nguồn ngoài (VD: AWS Parameter Store), tạm thời dùng file `.env` chuẩn.
