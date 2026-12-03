# API, Errors and Security

## Contract

- Giữ status code, response DTO và Swagger nhất quán với endpoint hiện tại. Không ép mọi endpoint vào một wrapper giả định nếu global interceptor thực tế không cung cấp nó.
- Dùng NestJS HTTP exceptions hoặc domain exception được filter chuyển đổi; không ném `Error` chung cho lỗi dự kiến.
- Service gRPC phải ánh xạ lỗi transport/domain sang HTTP phù hợp ở boundary REST.
- Khi đổi API Mobile-facing, cập nhật validation/DTO, service, controller, Swagger và test cùng nhau; sau đó regenerate Orval ở Mobile.

## Authorization và dữ liệu

- Lấy user/family/role scope từ authenticated server context; không tin `familyId`, owner ID hoặc role do client tự khai báo.
- Kiểm tra quyền trên từng resource, không chỉ dựa vào việc request có JWT.
- Upload cần kiểm tra authorization, kích thước, MIME/content kỳ vọng và quyền truy cập object.
- Không log JWT, refresh token, PIN, password, OTP, Firebase/LiveKit secret, presigned URL hoặc request body nhạy cảm.
- PIN/password phải hash; so sánh theo thư viện hiện có và không trả hash ra response.

## Tính nhất quán

- Thay đổi số dư sao phải transactional và ghi Ledger. Thiết kế retry/idempotency cho thao tác có thể gửi lặp.
- Webhook, call event và Redis lock phải chịu được duplicate, out-of-order và process restart.
- Job BullMQ phải định nghĩa payload, trạng thái, retry/backoff, idempotency và cách báo kết quả/lỗi.
