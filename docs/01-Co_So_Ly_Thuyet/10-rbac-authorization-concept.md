# CƠ SỞ LÝ THUYẾT: CƠ CHẾ PHÂN QUYỀN (AUTHORIZATION) TRONG TƯƠNG LAI

Tài liệu này ghi chú lại ý tưởng thiết kế Hệ thống Phân quyền (Role-Based Access Control - RBAC và Attribute-Based Access Control - ABAC) để chuẩn bị cho các đợt mở rộng tính năng của dự án **FindKids Chore** trong tương lai.

## 1. Bài toán đặt ra

Khi một gia đình có nhiều thành viên cùng tham gia vào một hệ thống (Bố, Mẹ, Con cái), việc bảo vệ dữ liệu và giới hạn quyền hạn là yếu tố sống còn để đảm bảo tính minh bạch và công bằng của hệ thống "Ngân hàng Sao" (Star Economy).
Nếu không có phân quyền:

- Trẻ em có thể tự gọi API để cộng hàng ngàn sao cho bản thân.
- Trẻ em có thể tự duyệt việc nhà của chính mình mà không cần chờ phụ huynh kiểm tra.
- Các gia đình khác nhau có thể vô tình hoặc cố ý truy cập chéo dữ liệu của nhau.

## 2. Giải pháp Kiến trúc Phân quyền (Hai Tầng)

### Tầng 1: Phân quyền theo Vai trò (RBAC - Role-Based Access Control)

Mỗi người dùng trong gia đình sẽ được gắn một nhãn (Role) cố định: `PARENT` (Phụ huynh) hoặc `KID` (Trẻ em).

- **Quyền của `PARENT` (Admin Gia đình):**
  - **Quản lý Việc nhà:** Tạo mới, chỉnh sửa, xóa việc nhà. Phân công việc nhà cho từng con.
  - **Duyệt việc nhà:** Xem xét ảnh minh chứng, quyết định DUYỆT (cộng sao) hoặc TỪ CHỐI (bắt làm lại) đối với các task không có AI xử lý.
  - **Quản lý Cửa hàng (Shop):** Tạo phần thưởng, định giá bằng sao, duyệt yêu cầu đổi quà.
  - **Quản lý Thành viên:** Mời người mới vào gia đình, hoặc xóa thành viên khỏi gia đình.

- **Quyền của `KID` (Người dùng giới hạn):**
  - **Chế độ Đọc (Read-only):** Chỉ được xem danh sách việc nhà của mình, xem cửa hàng phần thưởng, xem bảng xếp hạng.
  - **Hành động (Action):** Chỉ được phép bấm "Nộp minh chứng" (gửi ảnh hoàn thành), và bấm "Đổi quà" (khi đủ sao).
  - **Bị cấm (Forbidden):** Cấm truy cập các API tạo việc nhà, cấm tự cộng/trừ sao.

### Tầng 2: Phân quyền theo Tài nguyên / Cách ly Dữ liệu (ABAC / Tenant Isolation)

Ngăn chặn truy cập chéo dữ liệu để đảm bảo quyền riêng tư.

- **Tenant Isolation (Cách ly theo Family):** Mọi truy vấn xuống CSDL đều phải kẹp thêm điều kiện `WHERE familyId = ?`. Phụ huynh nhà A gọi API sửa việc nhà của nhà B sẽ lập tức bị báo lỗi 403 Forbidden hoặc 404 Not Found.
- **Resource Boundary (Cách ly Cá nhân):** Trẻ em A không được phép thực hiện (nộp minh chứng) thay cho nhiệm vụ được giao riêng cho Trẻ em B (để tránh gian lận thành tích).

## 3. Ý tưởng Triển khai kỹ thuật tại NestJS

Trong tương lai, Backend NestJS sẽ được trang bị hệ thống Bảo vệ (Guards) ở mức API Gateway / Controller.

1. **Giải mã JWT lấy Định danh (Tenant & User):** Khi user gọi API, Token gửi lên chứa `userId` và `familyId` (Tuyệt đối không chứa `role`). Việc nhúng sẵn `familyId` (Tenant ID) vào Token giúp Backend không phải tốn thêm một nhịp Query Database để tìm xem user thuộc nhà nào, giúp tăng tốc độ xử lý API (Performance). Đồng thời, Client không bao giờ phải gửi `familyId` trong Body (ngăn chặn Hacker truyền ID giả mạo).
2. **Xây dựng `RolesGuard`:** Một lớp bảo vệ can thiệp vào vòng đời của Request. Tại đây, hệ thống sẽ dùng `userId` để query Role từ CSDL (hoặc Redis Cache) để đảm bảo Role luôn là bản cập nhật mới nhất (ngăn chặn tình trạng bị tước quyền nhưng token cũ vẫn còn hiệu lực).
3. **Sử dụng Custom Decorator:**

```typescript
// Chỉ Phụ Huynh mới được quyền gọi API này
@Roles('PARENT')
@UseGuards(JwtAuthGuard, RolesGuard)
@Post('chores')
async createChore(@Body() data: CreateChoreDto) {
  // Logic tạo việc nhà...
}

// Bất kỳ ai trong gia đình (Cả bố mẹ và con cái) đều xem được
@Roles('PARENT', 'KID')
@UseGuards(JwtAuthGuard, RolesGuard)
@Get('chores')
async getChores() {
  // Lấy dữ liệu việc nhà...
}
```

## 4. Giá trị cốt lõi mang lại

Việc áp dụng cơ chế này sẽ nâng tầm **FindKids Chore** từ một ứng dụng To-Do List thông thường trở thành một nền tảng **Quản trị Nhân sự thu nhỏ (Micro-HRM)** dành cho mô hình Gia đình số, cực kỳ chuyên nghiệp và bảo mật!
