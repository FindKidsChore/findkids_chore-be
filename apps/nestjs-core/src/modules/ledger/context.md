# Ledger Module Context

## 🎯 Mô tả Module

Module đóng vai trò là "Sổ cái" quản lý toàn bộ giao dịch và tài sản số (Sao) của các bé trong hệ thống. Module này cung cấp các phương thức an toàn để cộng điểm, trừ điểm, và đảm bảo tính nhất quán dữ liệu bằng Database Transaction.

## 🔄 Luồng Dữ liệu (Data Flow)

- Giao tiếp chủ yếu với bảng `User` (để cập nhật `starBalance`, `totalStarsEarned`) và bảng `Transaction` (để lưu vết giao dịch).
- Cung cấp hàm `awardStars` và `spendStars` để các module khác (`ChoreModule`, `ShopModule`) có thể sử dụng (Internal Service).
- Hỗ trợ Parent gọi trực tiếp qua API `POST /ledger/manual-transaction` để thưởng hoặc phạt bé.
- Khách hàng (Client) lấy lịch sử giao dịch qua API `GET /ledger/history/:childId`.

### 4. `LedgerController`
- `GET /ledger/history/:childId`: Xem lịch sử giao dịch của bé (có phân trang `page`, `limit` và bộ lọc `type`).
- `POST /ledger/transfer`: Bé chủ động chuyển sao cho bé khác.
- `POST /ledger/manual-transaction`: Phụ huynh điều chỉnh số dư của bé (thêm hoặc trừ).
- `POST /ledger/reset/:childId`: Phụ huynh đặt lại số dư sao của bé về 0 (tạo giao dịch phạt bằng số dư hiện tại).
- `DELETE /ledger/history/:childId`: Phụ huynh xóa sạch toàn bộ lịch sử giao dịch của bé.

## ⚠️ Những lưu ý kỹ thuật (Gotchas/Security)

- Mọi thao tác cập nhật số dư sao đều phải sử dụng `Prisma.$transaction` để tránh Race Condition hoặc mạng chập chờn.
- **Quan trọng**: Các tham số URL Query (`page`, `limit`) khi nhận về từ Controller thường mang kiểu chuỗi (String). Khi đưa vào các truy vấn `skip`, `take` của Prisma bắt buộc phải ép kiểu thành số (ví dụ `Number(limit)`), nếu không sẽ dẫn đến lỗi hệ thống 500 `PrismaClientValidationError`.
- Trong hàm `spendStars`, luôn kiểm tra số dư hiện tại của bé (`user.starBalance >= amount`) trước khi trừ điểm, nghiêm cấm việc bé bị âm sao.
- API `manual-transaction` được bảo vệ bằng `@Roles(Role.PARENT)`, nghĩa là trẻ em không thể tự tạo giao dịch ảo cho mình.
- Dữ liệu luôn bị cô lập theo `familyId`. Parent chỉ có thể tặng sao cho bé trong cùng nhà.

## 1. Mở rộng (Phase 2)

- Đã áp dụng `Pessimistic Locking` (SELECT ... FOR UPDATE) trong ShopModule và API `transferStars` để triệt tiêu hoàn toàn Race Condition khi chịu tải đồng thời.
- Hỗ trợ API `POST /ledger/transfer` để trẻ em chuyển sao cho nhau một cách an toàn.

## 📝 Tình trạng (TODOs)

- Mở rộng thêm tính năng cho vay hoặc tính lãi suất định kỳ.
- **ĐÃ XONG**: Hoàn thiện tài liệu API (Swagger Exceptions) - Cập nhật chi tiết các ngoại lệ HTTP (`400`, `401`, `404`) cho API tạo giao dịch thủ công, xem lịch sử và chuyển sao.

## Tiêu chuẩn Code (JSDoc)

- Bắt buộc phải có bình luận JSDoc cho tất cả các Controller và Service.
- Chú thích rõ ràng tham số (@param), kết quả trả về (@returns) và ngoại lệ (@throws) để đảm bảo chất lượng tài liệu nội bộ và quá trình sinh Swagger tự động.
