# Giải thích Luồng Code: Gamification & Cửa Hàng (Shop / Ledger)

Tài liệu này giúp bạn ôn tập để trả lời Hội đồng Bảo vệ khi bị hỏi: *"Code xử lý mua hàng và cộng điểm nằm ở đâu? Tránh xung đột dữ liệu (Race Condition) như thế nào?"*

## 1. Tính năng Đổi quà (Shop)
- **Vị trí file:** `apps/nestjs-core/src/modules/shop/shop.service.ts` (Xem [shop.service.ts](../../apps/nestjs-core/src/modules/shop/shop.service.ts#L71-L100))
- **Hàm xử lý:** `buyItem(kidId, familyId, itemId)`

### Luồng gọi (Call Flow):
1. User gọi API `POST /shop/:itemId/buy`. `ShopController` tiếp nhận và gọi sang `ShopService.buyItem()`.
2. Hệ thống kiểm tra: Bé có tồn tại không? Vật phẩm có tồn tại không? Cấp độ (Level) có đủ không?
3. Nếu bé chưa đủ sao (`kid.starBalance < item.priceStars`), ném lỗi `BadRequestException`.
4. **Mở Transaction:** `this.prisma.$transaction(...)`.
5. **Khóa bi quan (Pessimistic Lock):**
   ```ts
   const lockedUsers = await tx.$queryRaw`SELECT "starBalance" FROM "User" WHERE id = ${kidId} FOR UPDATE`;
   ```
   *Giải thích cho hội đồng:* Lệnh `FOR UPDATE` ép PostgreSQL khóa cứng (lock) dòng dữ liệu của User này. Nếu lúc đó bé dùng điện thoại khác bấm mua liên tục, các luồng sau phải **chờ** luồng đầu tiên chạy xong. Nhờ vậy, không bao giờ bị âm sao (Overdraft).
6. Trừ sao của bé (Decrement), thêm vật phẩm vào kho đồ (Inventory).
7. Ghi lại lịch sử giao dịch (Transaction).
8. Hoàn tất (Commit).

## 2. Tính năng Chuyển sao (Ledger)
- **Vị trí file:** `apps/nestjs-core/src/modules/ledger/ledger.service.ts` (Xem [ledger.service.ts](../../apps/nestjs-core/src/modules/ledger/ledger.service.ts#L191-L215))
- **Hàm xử lý:** `transferStars(familyId, senderId, receiverId, amount)`

### Luồng gọi (Call Flow) & Kỹ thuật chống Deadlock:
1. User gọi API `POST /ledger/transfer`.
2. Kiểm tra logic cơ bản: số lượng > 0, không tự chuyển cho mình.
3. Bắt đầu Transaction.
4. **Tuyệt chiêu chống Deadlock:**
   ```ts
   const sortedIds = [senderId, receiverId].sort();
   ```
   *Giải thích cho hội đồng:* Nếu A chuyển cho B và B chuyển cho A cùng một phần ngàn giây. Luồng 1 sẽ khóa A rồi chờ khóa B. Luồng 2 khóa B rồi chờ khóa A => Sinh ra Deadlock. Việc **sắp xếp mảng ID (sort)** trước khi gọi lệnh `SELECT ... FOR UPDATE` đảm bảo cả 2 luồng đều khóa theo cùng một thứ tự (VD: luôn khóa A trước rồi khóa B), triệt tiêu hoàn toàn Deadlock.
5. Cập nhật số dư (A trừ tiền, B cộng tiền).
6. Ghi log `Transaction` cho cả A và B.
