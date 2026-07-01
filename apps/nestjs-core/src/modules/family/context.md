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
- **TypeScript Enum vs Prisma Enum:** Khi cập nhật dữ liệu có kiểu Enum bằng Prisma, cần sử dụng chính xác thành viên Enum do Prisma tự sinh ra (`ChoreStatus.OVERDUE`).
- **Nullable familyId:** Trường `familyId` trong bảng `User` hiện tại có thể `null` (để hỗ trợ Parent ở trạng thái chưa gia nhập/tạo Family hoặc vừa rời Family). Khi xử lý logic ở Controller/Service, cần bắt trường hợp `user.familyId === null` nếu thao tác đó yêu cầu phải ở trong một Family.

## 4. Tình trạng (TODOs)

- **ĐÃ XONG**: Bổ sung tính năng thay đổi tên Family, cài đặt (settings) của Family (`PATCH /family/:id`).
- **ĐÃ XONG**: Nâng cấp API Rời khỏi Family (`POST /family/leave`) với 2 trường hợp:
  - **Trường hợp Parent duy nhất:** Xóa hoàn toàn gia đình (`family.delete`), đưa `familyId` của Parent về `null`.
  - **Trường hợp có nhiều Parent:** Bàn giao Chore (`WAITING_APPROVAL`, `APPROVED`, Chore lặp lại) sang cho Parent còn lại để bảo toàn lịch sử của trẻ. Xóa các Chore `PENDING/REJECTED`. Sau đó đưa `familyId` của Parent rời đi về `null`.
  - Không còn thực hiện `user.delete()` đối với Parent rời nhóm. Mọi thao tác đều bảo toàn tài khoản người dùng để có thể tái gia nhập gia đình khác.
