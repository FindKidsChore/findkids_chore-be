# Code Flow - Dynamic Asymmetric JWT (RS256)

Tài liệu này mô tả chi tiết luồng mã nguồn xử lý xác thực bảo mật bằng khóa động (Dynamic RSA).

## 1. Sinh khóa & Ký Token (Cấp Token mới)

Áp dụng cho các tính năng: `Login`, `Register`, `Join Family`, `Social Link`.

- Bước 1: Gọi hàm sinh bộ khóa RSA bất đồng bộ tại hàm `generateDynamicRsaKeyPair`.
  - [auth.service.ts:L152-L173](../../../apps/nestjs-core/src/modules/auth/auth.service.ts#L152-L173)
- Bước 2: Gọi hàm `generateToken` để nhận payload và tiến hành ký Token bằng Private Key vừa sinh.
  - [auth.service.ts:L175-L189](../../../apps/nestjs-core/src/modules/auth/auth.service.ts#L175-L189)
- Bước 3: Lưu Public Key vào Redis với TTL là 7 ngày (604800 giây).
  - [auth.service.ts:L190-L197](../../../apps/nestjs-core/src/modules/auth/auth.service.ts#L190-L197)

## 2. Xác thực (Verify Token) bằng Public Key trong Redis

Áp dụng cho mọi API có gắn Guard `@UseGuards(JwtAuthGuard)`.

- Bước 1: `JwtStrategy` trích xuất token từ Header và bóc tách lấy Payload (chưa Verify).
  - [jwt.strategy.ts:L19-L24](../../../apps/nestjs-core/src/modules/auth/strategies/jwt.strategy.ts#L19-L24)
- Bước 2: Chọc vào Redis để lấy Public Key tương ứng với `userId` (nằm trong `sub`).
  - [jwt.strategy.ts:L26-L29](../../../apps/nestjs-core/src/modules/auth/strategies/jwt.strategy.ts#L26-L29)
- Bước 3: Đẩy Public Key vào callback `done` để thư viện Passport tự động đối chiếu chữ ký.
  - [jwt.strategy.ts:L31-L37](../../../apps/nestjs-core/src/modules/auth/strategies/jwt.strategy.ts#L31-L37)

## 3. Sliding Session (Gia hạn tự động)

Áp dụng khi User gọi API `/auth/me`.

- Bước 1: Controller `/auth/me` gọi `renewTokenIfNeeded`.
  - [auth.controller.ts:L247-L256](../../../apps/nestjs-core/src/modules/auth/auth.controller.ts#L247-L256)
- Bước 2: Hàm `renewTokenIfNeeded` kiểm tra Token hiện tại. Nếu đáo hạn còn dưới 1 ngày thì kích hoạt tạo khóa mới và ký lại Token mới.
  - [auth.service.ts:L204-L226](../../../apps/nestjs-core/src/modules/auth/auth.service.ts#L204-L226)
- Bước 3: Ghi đè Public Key mới vào Redis, đẩy Token cũ của thiết bị khác văng ra khỏi phiên (đăng xuất thiết bị cũ).
  - [auth.service.ts:L227-L230](../../../apps/nestjs-core/src/modules/auth/auth.service.ts#L227-L230)

## Thư viện sử dụng (NPM Packages)

- **`@nestjs/jwt`**: Quản lý vòng đời JSON Web Token. Đảm nhiệm việc mã hoá (Sign) payload người dùng thành Access/Refresh Token với thời hạn sống (`expiresIn`) chặt chẽ theo tiêu chuẩn bảo mật.
- **`passport-jwt`**: Tích hợp Strategy bảo vệ API (Guard). Tự động chặn và trích xuất token từ header `Authorization: Bearer`, giải mã chữ ký điện tử (Signature Verification) để ngăn chặn token giả mạo, tự động ánh xạ thông tin User vào Request context (`req.user`).
- **`bcrypt`**: Bảo vệ mật khẩu người dùng bằng hàm băm một chiều kèm thuật toán muối (Salt). Ngăn ngừa tấn công dò mật khẩu (Brute-force/Rainbow Table) nếu Database bị tấn công lộ lọt dữ liệu.
