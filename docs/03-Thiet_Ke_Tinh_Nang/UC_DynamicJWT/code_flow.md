# Code Flow - Dynamic Asymmetric JWT (RS256)

Tài liệu này mô tả chi tiết luồng mã nguồn xử lý xác thực bảo mật bằng khóa động (Dynamic RSA).

## 1. Sinh khóa & Ký Token (Cấp Token mới)

Áp dụng cho các tính năng: `Login`, `Register`, `Join Family`, `Social Link`.

- Bước 1: Gọi hàm sinh bộ khóa RSA bất đồng bộ tại hàm `generateDynamicRsaKeyPair`.
  - [auth.service.ts:L152-L173](file:///e:/FC/FINDKIDS_CHORE-BE/apps/nestjs-core/src/modules/auth/auth.service.ts#L152-L173)
- Bước 2: Gọi hàm `generateToken` để nhận payload và tiến hành ký Token bằng Private Key vừa sinh.
  - [auth.service.ts:L175-L189](file:///e:/FC/FINDKIDS_CHORE-BE/apps/nestjs-core/src/modules/auth/auth.service.ts#L175-L189)
- Bước 3: Lưu Public Key vào Redis với TTL là 7 ngày (604800 giây).
  - [auth.service.ts:L190-L197](file:///e:/FC/FINDKIDS_CHORE-BE/apps/nestjs-core/src/modules/auth/auth.service.ts#L190-L197)

## 2. Xác thực (Verify Token) bằng Public Key trong Redis

Áp dụng cho mọi API có gắn Guard `@UseGuards(JwtAuthGuard)`.

- Bước 1: `JwtStrategy` trích xuất token từ Header và bóc tách lấy Payload (chưa Verify).
  - [jwt.strategy.ts:L19-L24](file:///e:/FC/FINDKIDS_CHORE-BE/apps/nestjs-core/src/modules/auth/strategies/jwt.strategy.ts#L19-L24)
- Bước 2: Chọc vào Redis để lấy Public Key tương ứng với `userId` (nằm trong `sub`).
  - [jwt.strategy.ts:L26-L29](file:///e:/FC/FINDKIDS_CHORE-BE/apps/nestjs-core/src/modules/auth/strategies/jwt.strategy.ts#L26-L29)
- Bước 3: Đẩy Public Key vào callback `done` để thư viện Passport tự động đối chiếu chữ ký.
  - [jwt.strategy.ts:L31-L37](file:///e:/FC/FINDKIDS_CHORE-BE/apps/nestjs-core/src/modules/auth/strategies/jwt.strategy.ts#L31-L37)

## 3. Sliding Session (Gia hạn tự động)

Áp dụng khi User gọi API `/auth/me`.

- Bước 1: Controller `/auth/me` gọi `renewTokenIfNeeded`.
  - [auth.controller.ts:L247-L256](file:///e:/FC/FINDKIDS_CHORE-BE/apps/nestjs-core/src/modules/auth/auth.controller.ts#L247-L256)
- Bước 2: Hàm `renewTokenIfNeeded` kiểm tra Token hiện tại. Nếu đáo hạn còn dưới 1 ngày thì kích hoạt tạo khóa mới và ký lại Token mới.
  - [auth.service.ts:L204-L226](file:///e:/FC/FINDKIDS_CHORE-BE/apps/nestjs-core/src/modules/auth/auth.service.ts#L204-L226)
- Bước 3: Ghi đè Public Key mới vào Redis, đẩy Token cũ của thiết bị khác văng ra khỏi phiên (đăng xuất thiết bị cũ).
  - [auth.service.ts:L227-L230](file:///e:/FC/FINDKIDS_CHORE-BE/apps/nestjs-core/src/modules/auth/auth.service.ts#L227-L230)
