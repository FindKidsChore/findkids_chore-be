# Code Flow: Tham gia Gia đình (Family Join Flow)

Tài liệu này giải thích chi tiết luồng xử lý khi người dùng tham gia vào một gia đình thông qua mã mời (Invite Code).

## 1. Trẻ em tham gia (Kid Join)

- **Tên tính năng / Tên hàm xử lý chính**: Trẻ em đăng nhập bằng mã mời. Hàm xử lý là `kidJoin`.
- **Vị trí file**: [auth.service.ts: L313-L358](../../../apps/nestjs-core/src/modules/auth/auth.service.ts#L313-L358)
- **Giải thích thuật toán / Kỹ thuật khó**:
  - **Mã mời 6 số (Invite Code)**: Thay vì email/mật khẩu, hệ thống sinh mã ngẫu nhiên có vòng đời 24h. Trẻ em sử dụng mã này để xác thực, giúp tối ưu UX cho bé.
- **Luồng gọi (Call Flow)**:
  1. Bé nhập Invite Code vào App. Client gọi API `POST /api/v1/auth/kid/join`.
  2. `AuthController` nhận request và gọi `AuthService.kidJoin()`.
  3. Tìm `Family` theo `inviteCode`. Kiểm tra tính hợp lệ và thời hạn của mã.
  4. Lấy profile của trẻ em (hiện tại mặc định chọn bé tạo gần nhất).
  5. Cập nhật `deviceToken` cho bé (dùng cho Push Notification sau này).
  6. Sinh và trả về JWT Token (không đính kèm Role).

## 2. Phụ huynh tham gia (Parent Join)

- **Tên tính năng / Tên hàm xử lý chính**: Phụ huynh tham gia gia đình hiện có. Hàm xử lý là `parentJoin`.
- **Vị trí file**: [auth.service.ts: L359-L394](../../../apps/nestjs-core/src/modules/auth/auth.service.ts#L359-L394)
- **Giải thích thuật toán / Kỹ thuật khó**:
  - Khác với trẻ em, phụ huynh phải Đăng nhập (có JWT token) trước mới được Join Family. Hệ thống lấy `parentId` từ token.
  - **Kiểm tra Family cũ**: Hệ thống sẽ kiểm tra xem Phụ huynh đã có `familyId` chưa. Nếu có rồi, sẽ ném lỗi `BadRequestException` bắt buộc rời gia đình cũ trước khi tham gia mới (Tránh mất đồng bộ dữ liệu).
  - **Cập nhật Family ID**: Thay đổi trường `familyId` của Parent sang ID của gia đình mới, kết nối họ với dữ liệu của nhà đó.
- **Luồng gọi (Call Flow)**:
  1. Phụ huynh đăng nhập (hoặc đăng ký) thành công, lấy JWT.
  2. Nhập mã Invite Code của nhà khác, gọi API `POST /api/v1/auth/parent/join`.
  3. `AuthController` dùng `JwtAuthGuard` lấy `parentId`, sau đó gọi `AuthService.parentJoin()`.
  4. Xác minh trạng thái Parent (Kiểm tra `user.familyId`). Nếu có, ném lỗi 400.
  5. Xác minh mã mời và thời hạn.
  6. Cập nhật `familyId` của User sang Family mới.
  7. Trả về kết quả thành công cho Client.
