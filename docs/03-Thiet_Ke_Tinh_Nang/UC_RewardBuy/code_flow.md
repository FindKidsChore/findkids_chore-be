# Giải thích Luồng Code: Tính năng Đổi quà (UC_BuyReward)

Tài liệu này giúp bạn ôn tập để trả lời Hội đồng Bảo vệ khi bị hỏi: _"Code xử lý mua hàng và cộng điểm nằm ở đâu? Tránh xung đột dữ liệu (Race Condition) như thế nào?"_

## 1. Tính năng Đổi quà (Shop)

- **Tên tính năng / Tên hàm xử lý chính**: Tính năng mua vật phẩm trong Shop. Hàm xử lý chính là `buyItem`.
- **Vị trí file**: [shop.service.ts: L172-L310](../../../apps/nestjs-core/src/modules/shop/shop.service.ts#L172-L310)
- **Giải thích thuật toán / Kỹ thuật khó**:
  - **Khóa bi quan (Pessimistic Lock)**: Lệnh `FOR UPDATE` ép PostgreSQL khóa cứng (lock) dòng dữ liệu của User này. Nếu lúc đó bé dùng điện thoại khác bấm mua liên tục, các luồng sau phải **chờ** luồng đầu tiên chạy xong. Nhờ vậy, không bao giờ bị âm sao (Overdraft).
- **Luồng gọi (Call Flow)**:
  1. User gọi API `POST /shop/:itemId/buy`. `ShopController` tiếp nhận và gọi sang `ShopService.buyItem()`.
  2. Hệ thống kiểm tra: Bé có tồn tại không? Vật phẩm có tồn tại không? Cấp độ (Level) có đủ không?
  3. Nếu bé chưa đủ sao (`kid.starBalance < item.priceStars`), ném lỗi `BadRequestException`.
  4. Mở Transaction: `this.prisma.$transaction(...)`.
  5. Thực thi lệnh Khóa bi quan.
  6. Trừ sao của bé (Decrement), thêm vật phẩm vào kho đồ (Inventory). Tất cả phần thưởng (bao gồm cả phần thưởng thực tế) đều được lưu vào kho đồ, với phần thưởng thực tế sẽ ở trạng thái chờ duyệt (PENDING).
  7. Ghi lại lịch sử giao dịch (Transaction) với `type: SPEND` và `amount` lưu dưới dạng số âm (ví dụ: `-50`) để nhất quán dữ liệu cho Sổ cái (Ledger).
  8. Hoàn tất (Commit).

## Thư viện sử dụng (NPM Packages)

- **`@prisma/client`**: Đóng vai trò là ORM cốt lõi của toàn bộ dự án. Cung cấp API tương tác với CSDL PostgreSQL cực kỳ an toàn về kiểu dữ liệu (Type-Safe). Được thiết kế riêng để tận dụng cơ chế Giao dịch (Transaction - ACID) của DB, giúp rollback toàn bộ quá trình nếu xảy ra lỗi giữa chừng. Tích hợp sẵn Connection Pooling tối ưu kết nối.
