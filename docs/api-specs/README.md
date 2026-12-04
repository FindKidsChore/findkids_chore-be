# TÀI LIỆU ĐẶC TẢ API (API SPECIFICATIONS)

Thư mục này là nơi lưu trữ các tài liệu đặc tả giao tiếp giữa Frontend (Mobile/Web) và Backend (Node.js & FastAPI). Không có tài liệu này, Frontend sẽ không biết cách gọi API như thế nào.

## Hợp đồng Mobile đang dùng

| Hợp đồng                                            | Phạm vi                                                                      |
| --------------------------------------------------- | ---------------------------------------------------------------------------- |
| [Chores](./chores.openapi.json)                     | Tạo nhiệm vụ, giao nhiều bé, nộp bài, xác nhận trực tiếp và duyệt minh chứng |
| [Child Statistics](./child-statistics.openapi.json) | Thống kê nhiệm vụ và sao theo từng bé                                        |
| [Ledger](./ledger.json)                             | Điều chỉnh số dư và lịch sử sao                                              |
| [Language](./language.openapi.json)                 | Mở hồ sơ và lưu ngôn ngữ tài khoản                                           |
| [Pet Streak](./pet-streak.openapi.json)             | Chuỗi hoạt động của thú cưng                                                 |

Khi hợp đồng Chores hoặc Child Statistics thay đổi, build NestJS Core rồi chạy script tương ứng từ thư mục gốc Backend. Mobile sinh lại client bằng cấu hình Orval tương ứng.

```bash
npm run build --workspace=apps/nestjs-core
node apps/nestjs-core/scripts/export-chore-openapi.cjs
node apps/nestjs-core/scripts/export-child-statistics-openapi.cjs
```

## Các tài liệu cần có trong thư mục này:

1. **Postman Collection (`.json`):**
   - Chứa file Export từ Postman bao gồm toàn bộ các request mẫu đã được setup sẵn Header Authorization (Bearer Token), Body JSON mẫu.
   - Khi có dev Frontend mới vào dự án, chỉ cần gửi file `.json` này để họ import vào Postman là có thể test API ngay.

2. **Swagger/OpenAPI Spec (`.yaml` hoặc `.json`):**
   - File tài liệu tự động sinh ra từ `@nestjs/swagger`.
   - Dùng để nhúng vào các hệ thống auto-generate code hoặc host lên các trang Document tĩnh (như ReDoc).

3. **gRPC Protobuf Contracts (`.proto`):**
   - Nơi lưu trữ các file hợp đồng giao tiếp `.proto` giữa NestJS và FastAPI. (Lưu ý: Có thể file `.proto` đã nằm trong mã nguồn, nhưng nên có link symlink hoặc copy một bản read-only ra đây để tiện tham khảo khi làm báo cáo).
