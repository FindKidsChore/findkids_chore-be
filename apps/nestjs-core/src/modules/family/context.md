# FINDKIDS CHORE - Family Module Context (Backend)

## 🎯 Mô tả Module (Module Description)

Module Family chịu trách nhiệm quản lý thông tin Gia đình và các thành viên trong gia đình (Phụ huynh & Trẻ em). Bao gồm:
- Lấy thông tin gia đình kèm danh sách thành viên (getFamilyDetails).
- Thêm thành viên mới vào gia đình (addFamilyMember).
- Cập nhật thông tin gia đình & hồ sơ của trẻ (updateKidProfile).
- Quản lý mã mời gia đình (Invite Code).
- Xử lý luồng phụ huynh rời khỏi gia đình (leaveFamily).

---

## 🔄 Lịch sử Cập nhật Chi tiết (Recent Updates)

### 1. Đồng bộ Alias members & Trường avatarUrl
- Đồng bộ bí danh Response API: Trong hàm getFamilyDetails, bổ sung thuộc tính members: family.users để khớp 100% với Swagger DTO và Client Swagger frontend.
- Hỗ trợ avatarUrl khi tạo thành viên: Cập nhật hàm addFamilyMember cho phép nhận và lưu trường avatarUrl vào CSDL PostgreSQL khi khởi tạo tài khoản bé.

### 2. Bổ sung cột isOwner vào Database & Sắp xếp Thành viên
- Thêm cột isOwner vào Model User: Bổ sung isOwner Boolean @default(false) trong schema.prisma và đã thực thi npx prisma db push.
- Tự động cấp quyền Owner khi Đăng ký: Khi Phụ huynh khởi tạo gia đình mới, tài khoản sẽ tự động được gán isOwner: true.
- Trả về isOwner chuẩn từ Database: Hàm getFamilyDetails lấy trực tiếp cờ isOwner từ database kết hợp orderBy: { createdAt: asc }, sẵn sàng cho tính năng chuyển quyền chủ sở hữu.
