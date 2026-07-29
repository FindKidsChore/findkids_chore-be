# Code Flow: Đăng nhập (Auth & Login Flow)

Tài liệu này giải thích chi tiết luồng xử lý xác thực (Authentication).

## 1. Đăng nhập Social (Parent)

- **Tên tính năng / Tên hàm xử lý chính**: Xác thực Phụ huynh bằng Google. Hàm xử lý là `socialLogin`.
- **Vị trí file**: [auth.service.ts: L42-L69](../../../apps/nestjs-core/src/modules/auth/auth.service.ts#L42-L69)
- **Giải thích thuật toán / Kỹ thuật khó**:
  - **Cơ chế OAuth2 Token-based**: Thay vì xử lý OAuth2 redirect phức tạp ở Backend, App Client sẽ lấy ID Token từ Google SDK và gửi lên. Server dùng thư viện `google-auth-library` để verify tính hợp lệ của token.
  - **Onboarding Tự động**: Nếu email chưa tồn tại, hệ thống tạo luôn `Family` mới, giảm Friction cho luồng đăng ký.
- **Luồng gọi (Call Flow)**:
  1. Client gửi ID Token vào API `POST /api/v1/auth/parent/social-login`.
  2. `AuthController` chuyển dto sang `AuthService.socialLogin()`.
  3. `AuthService` kiểm tra `verifyGoogleToken()`.
  4. Tìm User trong DB. Nếu không có, tạo `Family` và `User` mới.
  5. Cập nhật `deviceToken` và sinh JWT Token cấp cho Client.

## 2. Đăng nhập Trẻ em (Kid Join)

- **Tên tính năng / Tên hàm xử lý chính**: Xác thực Trẻ em bằng mã mời. Hàm xử lý là `kidJoin`.
- **Vị trí file**: [auth.service.ts: L240-L253](../../../apps/nestjs-core/src/modules/auth/auth.service.ts#L240-L253)
- **Giải thích thuật toán / Kỹ thuật khó**:
  - **Invite Code Security**: Mã 6 số có vòng đời ngắn (24 giờ). Trẻ em không cần nhớ tài khoản mật khẩu, giúp trải nghiệm thân thiện nhất cho bé.
- **Luồng gọi (Call Flow)**:
  1. Phụ huynh sinh mã mời (Invite Code) có thời hạn 24h.
  2. Trẻ nhập mã và gọi API `POST /api/v1/auth/kid/join`.
  3. `AuthService` tìm Family theo `inviteCode`, check hạn sử dụng.
  4. Sinh Access Token trả về cho Trẻ bắt đầu sử dụng App.

## 3. Gia hạn Token (Sliding Session)

- **Tên tính năng / Tên hàm xử lý chính**: Tự động gia hạn phiên làm việc. API `getMe`.
- **Vị trí file**: [auth.controller.ts: L87-L106](../../../apps/nestjs-core/src/modules/auth/auth.controller.ts#L87-L106)
- **Giải thích thuật toán / Kỹ thuật khó**:
  - **Sliding Session**: Thay vì đòi hỏi Frontend gửi Refresh Token mỗi khi Access Token hết hạn gây ngắt quãng (401), API `getMe` sẽ chủ động sinh Access Token mới và trả về qua HTTP Header `x-token`.
- **Luồng gọi (Call Flow)**:
  1. Client gọi `GET /api/v1/auth/me`.
  2. Server query DB lấy Profile.
  3. Kẹp JWT Token mới vào header `x-token`.
  4. Trả về kết quả Profile.

## 4. Đăng nhập bằng Email & Mật khẩu (Email/Password Login)

- **Tên tính năng / Tên hàm xử lý chính**: Xác thực Phụ huynh bằng Email và Mật khẩu. Hàm xử lý là `login`.
- **Vị trí file**: [auth.service.ts: L75-L107](../../../apps/nestjs-core/src/modules/auth/auth.service.ts#L75-L107)
- **Giải thích thuật toán / Kỹ thuật khó**:
  - **Bảo mật mật khẩu**: Mật khẩu được mã hóa một chiều bằng thuật toán `bcrypt` trước khi lưu vào DB. Khi đăng nhập, hàm `bcrypt.compare` sẽ đối chiếu mật khẩu người dùng gửi lên với hash trong DB.
  - **Kiểm soát Email chưa xác thực (OTP)**: Nếu tài khoản tạo thành công nhưng chưa xác thực email (`isVerified = false`), hệ thống sẽ ném lỗi `UNVERIFIED_EMAIL` thay vì cấp quyền đăng nhập, đồng thời tự động kích hoạt gửi lại mã OTP (Background Worker) để người dùng xác thực.
- **Luồng gọi (Call Flow)**:
  1. Client gửi `Email` và `Password` vào API `POST /api/v1/auth/login`.
  2. `AuthController.login` gọi `AuthService.login()`.
  3. Tìm User theo Email trong Database. Ném lỗi `UnauthorizedException` nếu không tìm thấy hoặc tài khoản không có mật khẩu.
  4. Sử dụng `bcrypt.compare` đối chiếu mật khẩu. Ném lỗi nếu sai.
  5. Kiểm tra `user.isVerified`. Nếu `false`, gọi `sendOtp` và ném lỗi báo chưa xác thực.
  6. Sinh JWT Access Token bằng `generateToken()` và trả về cho Client.

## Thư viện sử dụng (NPM Packages)

- **`@nestjs/jwt`**: Quản lý vòng đời JSON Web Token. Đảm nhiệm việc mã hoá (Sign) payload người dùng thành Access/Refresh Token với thời hạn sống (`expiresIn`) chặt chẽ theo tiêu chuẩn bảo mật.
- **`passport-jwt`**: Tích hợp Strategy bảo vệ API (Guard). Tự động chặn và trích xuất token từ header `Authorization: Bearer`, giải mã chữ ký điện tử (Signature Verification) để ngăn chặn token giả mạo, tự động ánh xạ thông tin User vào Request context (`req.user`).
- **`bcrypt`**: Bảo vệ mật khẩu người dùng bằng hàm băm một chiều kèm thuật toán muối (Salt). Ngăn ngừa tấn công dò mật khẩu (Brute-force/Rainbow Table) nếu Database bị tấn công lộ lọt dữ liệu.
