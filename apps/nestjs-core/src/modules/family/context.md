# FAMILY MODULE CONTEXT

## 1. Mô tả Module
Quản lý thông tin gia đình (Family) và các thành viên (Users) trong gia đình. Cung cấp API để fetch danh sách thành viên hiện tại của một Family.

## 2. Luồng Dữ liệu (Data Flow)
- Client gọi API kèm theo JWT Token (đã xác thực qua JwtAuthGuard).
- Controller sử dụng `@CurrentUser()` để lấy thông tin `familyId` của người gọi (bất kể là Parent hay Kid).
- Truy xuất CSDL thông qua Prisma để lấy ra toàn bộ danh sách `users` có chung `familyId`, lọc bỏ các thông tin nhạy cảm (như password, pinCode).
- Trả về danh sách thành viên kèm theo chức vụ (role).

## 3. Những lưu ý kỹ thuật (Gotchas/Security)
- Family là mô hình **Multi-tenant**. Mọi truy vấn liên quan đến User, Chore, Reward đều phải kèm theo `familyId` lấy từ JWT payload để đảm bảo người dùng nhà này không nhìn thấy dữ liệu nhà khác.
- Dữ liệu trả về từ Family API tuyệt đối không chứa password, pinCode hay thông tin riêng tư.

## 4. Tình trạng (TODOs)
- **ĐÃ XONG**: Bổ sung tính năng thay đổi tên Family, cài đặt (settings) của Family (`PATCH /family/:id`).
- **ĐÃ XONG**: Rời khỏi Family (Leave Family) đối với Parent thứ 2 (`POST /family/leave`) có xử lý bàn giao / xóa Chore.
