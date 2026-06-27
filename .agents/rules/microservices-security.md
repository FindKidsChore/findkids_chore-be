# QUY TẮC BẢO MẬT & API LÕI (SECURITY & MICROSERVICES RULES)

## 1. Giao tiếp NestJS Backend

- Sử dụng `Axios` hoặc `fetch` để gọi REST API.
- Phải nhúng JWT Token (lấy từ AsyncStorage/Cookies) vào Header `Authorization: Bearer ...` cho mọi Request cần xác thực.
- Tuyệt đối không hardcode Base URL mà phải lấy từ biến môi trường `process.env.NEXT_PUBLIC_API_URL` (Web) hoặc `process.env.EXPO_PUBLIC_API_URL` (Mobile).

## 2. Bảo mật COPPA & Dữ liệu Gia đình

- Phía Frontend không cần lo việc Filter dữ liệu (như `family_id`), việc này do NestJS đảm nhiệm qua các Guards và Prisma Middleware.
- Tuy nhiên, khi gọi API tạo dữ liệu mới, không bao giờ được phép truyền `family_id` từ Client lên, hệ thống Backend sẽ tự trích xuất `family_id` từ JWT Token để ngăn chặn việc hack truyền ID giả.
- Hình ảnh chứng minh việc nhà upload lên Server sẽ được lưu bằng Presigned URLs (AWS S3) có thời hạn ngắn để đảm bảo không ai ngoài mạng gia đình có thể truy cập được.

## 3. Monorepo Shared Types

- CẤM tự ý tạo TypeScript Interface `interface User { ... }` trong các Component UI.
- Mọi cấu trúc dữ liệu bảng (Table schema) phải được import từ thư viện `@prisma/client` trong gói dùng chung `packages/ts-types`. Nếu Prisma DB thay đổi, chỉ cần chạy lệnh Gen ở gói `ts-types` này để Web và Mobile tự báo lỗi (TypeScript errors).
