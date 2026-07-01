# Email & Password Authentication Flow

## Tổng quan
Quy trình xác thực bằng Email và Mật khẩu (đăng nhập/đăng ký) được thiết kế kèm theo xác minh qua Email (OTP). Các thông tin bảo mật (mật khẩu) được mã hóa bằng `bcrypt`. Email OTP được render bằng `@react-email` và gửi thông qua hàng đợi (BullMQ) để không chặn (block) request của người dùng.

## Kiến trúc Frontend
Frontend (React Native) sử dụng Axios kết hợp React Query để giao tiếp với backend:
- `auth.api.ts`: Cấu hình các endpoints `/auth/register`, `/auth/login`, `/auth/otp/verify`.
- `useAuthQueries.ts`: Chứa các hook như `useLogin`, `useRegister`, `useVerifyOtp` quản lý trạng thái pending/error/success.
- Các màn hình `sign-in.tsx`, `sign-up.tsx` và `verify-otp.tsx` tích hợp hook để gọi API.

## Workflow Chi tiết

### 1. Đăng ký (Register)
1. Người dùng nhập: Họ Tên, Email, Mật khẩu.
2. `AuthController.register` nhận DTO, chuyển xuống `AuthService.register`.
3. Kiểm tra Email có tồn tại chưa (nếu có ném `BadRequestException`).
4. `bcrypt.hash` mật khẩu.
5. Tạo `Family` mới, tạo `User` mới (`isVerified = false`, lưu mật khẩu mã hóa).
6. Gọi hàm gửi OTP: sinh OTP 6 số, lưu vào DB cùng `otpExpiresAt`.
7. Đẩy `send-email` vào `BullMQ`.
8. Trả về Frontend trạng thái thành công, Frontend chuyển hướng sang màn hình nhập OTP (`verify-otp.tsx`).

### 2. Gửi Email (Background Worker)
1. `nestjs-worker` pop job từ queue `notifications`.
2. Truyền mã OTP vào component `OtpEmail` (React Email) để lấy HTML string.
3. Gọi `Resend API` gửi email cho người dùng.

### 3. Xác minh OTP (Verify OTP)
1. Người dùng lấy mã từ Email, nhập vào Form.
2. `AuthController.verifyOtp` gọi `AuthService.verifyOtp`.
3. Lấy User theo Email, so sánh `otpCode` và kiểm tra `otpExpiresAt`.
4. Nếu đúng: cập nhật `isVerified = true`, xóa `otpCode`.
5. Tạo `JWT Access Token` và trả về.
6. Frontend lưu token vào `useAuthStore` và điều hướng vào trang Dashboard.

### 4. Đăng nhập (Login)
1. Người dùng nhập Email, Mật khẩu.
2. `AuthController.login` gọi `AuthService.login`.
3. Tìm User theo Email. Ném lỗi `Unauthorized` nếu không tìm thấy.
4. `bcrypt.compare` mật khẩu do người dùng nhập với `user.password` trong DB. Ném lỗi nếu sai.
5. Kiểm tra `user.isVerified`.
   - Nếu `false`: Tự động gửi lại mã OTP mới qua Email, trả về lỗi `UNVERIFIED_EMAIL`. Frontend xử lý lỗi này để đẩy người dùng tới màn hình OTP.
   - Nếu `true`: Sinh `JWT Access Token` và trả về cho Frontend.

## Sơ đồ
Vui lòng xem các file PUML trong thư mục `docs/diagrams/UC_EmailAuth/`:
- `activity.puml`
- `sequence.puml`
- `class.puml`
