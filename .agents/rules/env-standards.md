# Environment and Secrets

- Khi thêm/xóa/đổi biến môi trường, cập nhật schema trong `apps/nestjs-core/src/config/env.config.ts` và key mẫu phù hợp trong `.env.example`.
- Đọc cấu hình qua `ConfigService` hoặc module config hiện có; tránh rải `process.env` trong nghiệp vụ.
- Biến bắt buộc phải fail fast khi bootstrap; biến optional cần default và ý nghĩa rõ ràng.
- Không commit `.env`, private key, Firebase service account, database credential, JWT/LiveKit/S3 secret hoặc dữ liệu production.
- Không in toàn bộ config vào log. Nếu cần chẩn đoán, chỉ log trạng thái có/không hoặc giá trị đã redact.
- Phân biệt config local/test/staging/production; không dùng fallback development làm giảm an toàn production.
