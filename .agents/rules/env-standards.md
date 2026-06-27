# QUY TẮC QUẢN LÝ BIẾN MÔI TRƯỜNG (ENVIRONMENT VARIABLES STANDARDS)

Việc quản lý cấu hình tập trung và an toàn là cực kỳ quan trọng trong môi trường Microservices phân tán. AI và Lập trình viên **BẮT BUỘC** tuân thủ các quy tắc sau:

## 1. Luôn Cập nhật file `.env.example`

- BẤT CỨ KHI NÀO thêm, sửa hoặc xóa một biến môi trường trong các file `.env` (như `.env`, `.env.dev`, `.env.prod`), **BẮT BUỘC** phải đồng bộ thay đổi đó (chỉ thêm key, bỏ value thật) vào file `.env.example`.
- File `.env.example` đóng vai trò là tài liệu để các lập trình viên khác (hoặc luồng CI/CD) biết hệ thống cần cung cấp những cấu hình gì để chạy được.

## 2. Validation Cấu hình (Config Validation)

- Tuyệt đối không sử dụng trực tiếp `process.env.VAR_NAME` rải rác ở khắp nơi trong mã nguồn.
- Mọi biến môi trường phải được định nghĩa và validate (kiểm tra kiểu dữ liệu, bắt buộc hay không) thông qua **Zod schema** kết hợp với `@nestjs/config`.
- Nếu một biến môi trường bắt buộc bị thiếu, app phải báo lỗi và **Crash ngay từ lúc khởi động** (Bootstrapping) thay vì lỗi ngầm khi đang chạy.

## 3. Bảo mật Thông tin Nhạy cảm (Secrets Security)

- Không bao giờ được dùng lệnh `console.log()` để in trực tiếp cấu hình hay biến môi trường nhạy cảm ra màn hình.
- Các biến nhạy cảm (như Secret Keys JWT, Mật khẩu Database DB_PASSWORD, API Keys) tuyệt đối không được ghi cứng (hard-code) vào code hay commit lên Git.
