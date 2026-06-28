# SHOP MODULE CONTEXT

## 1. Mô tả Module

Quản lý các nghiệp vụ liên quan đến Cửa hàng Đổi thưởng (Shop) và Túi đồ (Inventory) của bé trong ứng dụng FindKids Chore.

## 2. Luồng Dữ liệu (Data Flow)

- Phụ huynh tạo phần thưởng `REAL_REWARD` (Đi xem phim, mua đồ chơi) thông qua `POST /shop`. Dữ liệu ghi vào bảng `ShopItem` với `familyId` tương ứng.
- Bé mua vật phẩm qua `POST /shop/:itemId/buy`.
  - Hệ thống sử dụng **Prisma Transaction** để:
    1. Trừ `starBalance` của bé trong bảng `User`.
    2. Tạo một dòng trong `Inventory` gán cho bé.
    3. Ghi một bản ghi vào `Transaction` với type là `SPEND`.
- Phụ huynh đánh dấu đã sử dụng phần thưởng thực tế qua `PUT /shop/inventory/:inventoryId/consume`. Trạng thái `isConsumed` trong `Inventory` sẽ chuyển thành `true`.
- **Luật Mutually Exclusive (Độc quyền khe cắm):** Khi bé trang bị (`equipItem`) một vật phẩm kỹ thuật số (như `AVATAR_HEAD`), hệ thống sẽ tự động tìm kiếm các vật phẩm cùng loại (`ItemType`) đang được trang bị và tháo chúng ra (`isEquipped = false`), đảm bảo bé chỉ đội 1 chiếc mũ tại 1 thời điểm.

## 3. Những lưu ý kỹ thuật (Gotchas/Security)

- Khi lấy danh sách `ShopItem`, hệ thống phải query với điều kiện `familyId: null` (vật phẩm Global từ hệ thống) HOẶC `familyId` của Bố/Mẹ (vật phẩm tự tạo).
- Quá trình trừ sao bắt buộc phải dùng **Transaction SQL** để tránh Race Condition dẫn đến việc số sao của bé bị âm (Overdraft).
- `REAL_REWARD` không thể được `equip` (Trang bị lên Avatar) mà chỉ có thể được `consume` (Đánh dấu đã sử dụng bởi Parent).

## 4. Tình trạng (TODOs)

- Các tính năng liên quan đến việc mặc trang phục lên Avatar 2D/3D (gọi API Unity/Engine) chưa được tích hợp. Hiện tại chỉ dừng ở mức đổi trạng thái `isEquipped = true`.
