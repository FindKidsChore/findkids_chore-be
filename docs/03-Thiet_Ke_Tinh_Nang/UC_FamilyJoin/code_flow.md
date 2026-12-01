# Code Flow: Tham gia Gia đình (Family Join Flow)

Tài liệu này giải thích chi tiết luồng xử lý khi người dùng tham gia vào một gia đình thông qua mã mời (Invite Code).

## 1. Gia Nhập Gia Đình Bằng Mã Mời (Family Join - Kid & Parent)

- **Tên tính năng / Tên hàm xử lý chính**: Thành viên (Trẻ em hoặc Phụ huynh) tham gia gia đình bằng mã mời 6 chữ số. Hàm xử lý chính là `joinFamily`.
- **Vị trí file**: [auth.service.ts: L480-L523](../../../apps/nestjs-core/src/modules/auth/auth.service.ts#L480-L523)
- **Giải thích thuật toán / Kỹ thuật khó**:
  - **Mã mời 6 số (Invite Code)**: Hệ thống sử dụng mã 6 số (`generateRandomCode()`) có thời hạn sử dụng trong 24 giờ.
  - **Mã mời sử dụng 1 lần (Single-use Invite Code)**: Nhằm đảm bảo bảo mật cao nhất, ngay sau khi xác thực mã hợp lệ và cấp Token JWT thành công cho người dùng, `AuthService` lập tức vô hiệu hóa mã mời bằng cách xóa bản ghi khỏi cơ sở dữ liệu (`this.prisma.inviteCode.delete({ where: { id: inviteRecord.id } })`) ([auth.service.ts: L508](../../../apps/nestjs-core/src/modules/auth/auth.service.ts#L508)). Mỗi mã mời chỉ được phép sử dụng cho đúng 1 thành viên gia nhập 1 lần duy nhất.
- **Luồng gọi (Call Flow)**:
  1. Người dùng (Kid hoặc Parent) nhập mã Invite Code 6 số vào App. Client gọi API `POST /api/v1/auth/join`.
  2. `AuthController` tiếp nhận và gọi `AuthService.joinFamily(dto)` ([auth.service.ts: L480](../../../apps/nestjs-core/src/modules/auth/auth.service.ts#L480)).
  3. Truy vấn `inviteCode` trong cơ sở dữ liệu (`this.prisma.inviteCode.findUnique`). Kiểm tra mã có tồn tại và hạn dùng (`expiresAt < new Date()`). Nếu sai hoặc hết hạn, ném `BadRequestException`.
  4. Lấy thông tin tài khoản người dùng (`targetUser = inviteRecord.user`). Cập nhật `deviceTokens` nếu có gửi kèm từ thiết bị.
  5. Sinh cặp JWT Access Token động cho phiên làm việc của người dùng (`this.generateToken(targetUser)`).
  6. Xóa mã mời khỏi cơ sở dữ liệu (`this.prisma.inviteCode.delete()`) để vô hiệu hóa mã sau khi sử dụng thành công.
  7. Trả về JWT Token và thông tin User Profile (`user`, `role`, `familyId`, `avatarUrl`) cho Client.

## Thư viện sử dụng (NPM Packages)

- **`@nestjs/jwt`**: Cấp Token an toàn cho người dùng sau khi gia nhập thành công.
- **`@prisma/client`**: Đóng vai trò là ORM cốt lõi, cung cấp API giao tiếp Type-Safe với PostgreSQL. Hệ thống sử dụng Transaction để đảm bảo tính ACID khi vô hiệu hoá mã mời và thêm User vào Family cùng lúc.
