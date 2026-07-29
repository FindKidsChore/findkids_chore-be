# Luồng Đăng ký (Register Flow) - Email & Password Authentication

## Tổng quan

Quy trình xác thực đăng ký tài khoản (UC_Register) được thiết kế kèm theo xác minh qua Email (OTP). Các thông tin bảo mật (mật khẩu) được mã hóa bằng `bcrypt`. Email OTP được render bằng `@react-email` và gửi thông qua hàng đợi (BullMQ) để không chặn (block) request của người dùng.

## Kiến trúc Frontend

Frontend (React Native) sử dụng Axios kết hợp React Query để giao tiếp với backend:

- `auth.api.ts`: Cấu hình các endpoints `/auth/register` (Tạo tài khoản mới).
- `useAuthQueries.ts`: Chứa các hook như `useRegister`, `useVerifyOtp` quản lý trạng thái pending/error/success.
- Các màn hình `sign-up.tsx` và `verify-otp.tsx` tích hợp hook để gọi API.

## Workflow Chi tiết

### 1. Đăng ký (Register)

- **Tên tính năng:** Đăng ký Phụ huynh bằng Email và Mật khẩu.
- **Hàm xử lý chính:** [auth.service.ts: L43-L70](../../../apps/nestjs-core/src/modules/auth/auth.service.ts#L43-L70)
- **Luồng gọi (Call Flow):**
  1. Người dùng nhập: Họ Tên, Email, Mật khẩu tại Frontend (`sign-up.tsx`).
  2. `AuthController.register` nhận DTO, chuyển xuống `AuthService.register`.
  3. Kiểm tra Email có tồn tại chưa (nếu có ném `BadRequestException`).
  4. `bcrypt.hash` mật khẩu.
  5. Tạo `Family` mới, tạo `User` mới (`isVerified = false`, lưu mật khẩu mã hóa).
  6. Gọi hàm gửi OTP ([auth.service.ts: L450-L481](../../../apps/nestjs-core/src/modules/auth/auth.service.ts#L450-L481)): sinh OTP 6 số, lưu vào DB cùng `otpExpiresAt`.
  7. Đẩy job `send-email` vào `BullMQ`.
  8. Trả về Frontend trạng thái thành công, Frontend chuyển hướng sang màn hình nhập OTP (`verify-otp.tsx`).

### 2. Gửi Email (Background Worker)

- **Tên tính năng:** Worker xử lý gửi Email bất đồng bộ.
- **Hàm xử lý chính:** [email.service.ts: L44-L54](../../../apps/nestjs-worker/src/modules/notifications/email.service.ts#L44-L54)
- **Giải thích kỹ thuật:** Sử dụng Resend API và React Email để sinh template gửi mã OTP. Việc gửi email qua BullMQ giúp tách biệt tác vụ nặng này ra khỏi vòng đời Request-Response thông thường của HTTP, đảm bảo API phản hồi cực kỳ nhanh (dưới 50ms) cho Client.
- **Luồng gọi (Call Flow):**
  1. `nestjs-worker` pop job từ queue `notifications`.
  2. Gọi `sendOtpEmail` truyền mã OTP vào component `OtpEmail` (React Email) để lấy HTML string.
  3. Gọi `Resend API` (`emails.send`) gửi email cho người dùng.

### 3. Xác minh OTP (Verify OTP)

- **Tên tính năng:** Xác thực OTP.
- **Hàm xử lý chính:** [auth.service.ts: L488-L525](../../../apps/nestjs-core/src/modules/auth/auth.service.ts#L488-L525)
- **Luồng gọi (Call Flow):**
  1. Người dùng lấy mã từ Email, nhập vào Form OTP (`verify-otp.tsx`).
  2. `AuthController.verifyOtp` gọi `AuthService.verifyOtp`.
  3. Tìm User theo Email. Ném lỗi `NotFound` nếu không tìm thấy.
  4. So sánh `otpCode` và kiểm tra `otpExpiresAt`.
  5. Nếu hợp lệ: cập nhật `isVerified = true`, xóa `otpCode` và `otpExpiresAt` khỏi database.
  6. Tạo `JWT Access Token` và trả về cho Frontend. Frontend lưu token và điều hướng vào trang Dashboard.

## Sơ đồ

Vui lòng xem các file PUML trong thư mục `docs/diagrams/UC_Register/`:

- `activity.puml`
- `sequence.puml`
- `class.puml`

## Thư viện sử dụng (NPM Packages)

- **`@nestjs/jwt`**: Quản lý vòng đời JSON Web Token. Đảm nhiệm việc mã hoá (Sign) payload người dùng thành Access/Refresh Token với thời hạn sống (`expiresIn`) chặt chẽ theo tiêu chuẩn bảo mật.
- **`bcrypt`**: Bảo vệ mật khẩu người dùng bằng hàm băm một chiều kèm thuật toán muối (Salt).
- **`bullmq` & `@nestjs/bullmq`**: Xây dựng kiến trúc xử lý tác vụ nền (Background Worker) dựa trên Redis. Việc gửi Email OTP qua AWS SES (nặng) sẽ được đẩy vào Hàng đợi (Queue) để Server phản hồi API ngay lập tức cho người dùng, trong khi tiến trình nền sẽ xử lý việc gửi email.
