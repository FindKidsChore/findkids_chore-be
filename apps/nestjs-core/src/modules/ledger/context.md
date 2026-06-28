# Ledger Module Context

## 1. Mô tả ngắn (Summary)
Module đóng vai trò là "Sổ cái" quản lý toàn bộ giao dịch và tài sản số (Sao) của các bé trong hệ thống. Module này cung cấp các phương thức an toàn để cộng điểm, trừ điểm, và đảm bảo tính nhất quán dữ liệu bằng Database Transaction.

## 2. Liên kết dữ liệu (Data Flow)
- Giao tiếp chủ yếu với bảng `User` (để cập nhật `starBalance`, `totalStarsEarned`) và bảng `Transaction` (để lưu vết giao dịch).
- Cung cấp hàm `awardStars` và `spendStars` để các module khác (`ChoreModule`, `ShopModule`) có thể sử dụng (Internal Service).
- Hỗ trợ Parent gọi trực tiếp qua API `POST /ledger/manual-transaction` để thưởng hoặc phạt bé.
- Khách hàng (Client) lấy lịch sử giao dịch qua API `GET /ledger/history/:childId`.

## 3. Quy tắc Bảo mật (Security/Rules)
- Mọi thao tác cập nhật số dư sao đều phải sử dụng `Prisma.$transaction` để tránh Race Condition hoặc mạng chập chờn.
- Trong hàm `spendStars`, luôn kiểm tra số dư hiện tại của bé (`user.starBalance >= amount`) trước khi trừ điểm, nghiêm cấm việc bé bị âm sao.
- API `manual-transaction` được bảo vệ bằng `@Roles(Role.PARENT)`, nghĩa là trẻ em không thể tự tạo giao dịch ảo cho mình.
- Dữ liệu luôn bị cô lập theo `familyId`. Parent chỉ có thể tặng sao cho bé trong cùng nhà.

## 4. Các điểm cần lưu ý (TODO / Tech Debt)
- (Tùy chọn) Có thể áp dụng Lock Database (SELECT ... FOR UPDATE) nếu hệ thống có quá nhiều request mua hàng đồng thời trong ShopModule. Hiện tại xử lý ở mức ứng dụng và Prisma Transaction cơ bản.
- Có thể thêm các API chuyển sao giữa các bé (TRANSFER) sau này.
