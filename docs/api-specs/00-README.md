# TÀI LIỆU ĐẶC TẢ API (API SPECIFICATIONS)

Thư mục này là nơi lưu trữ các tài liệu đặc tả giao tiếp giữa Frontend (Mobile/Web) và Backend (Node.js & FastAPI). Không có tài liệu này, Frontend sẽ không biết cách gọi API như thế nào.

## Các tài liệu cần có trong thư mục này:

1. **Postman Collection (`.json`):** 
   - Chứa file Export từ Postman bao gồm toàn bộ các request mẫu đã được setup sẵn Header Authorization (Bearer Token), Body JSON mẫu.
   - Khi có dev Frontend mới vào dự án, chỉ cần gửi file `.json` này để họ import vào Postman là có thể test API ngay.

2. **Swagger/OpenAPI Spec (`.yaml` hoặc `.json`):**
   - File tài liệu tự động sinh ra từ `@nestjs/swagger`. 
   - Dùng để nhúng vào các hệ thống auto-generate code hoặc host lên các trang Document tĩnh (như ReDoc).

3. **gRPC Protobuf Contracts (`.proto`):**
   - Nơi lưu trữ các file hợp đồng giao tiếp `.proto` giữa NestJS và FastAPI. (Lưu ý: Có thể file `.proto` đã nằm trong mã nguồn, nhưng nên có link symlink hoặc copy một bản read-only ra đây để tiện tham khảo khi làm báo cáo).
