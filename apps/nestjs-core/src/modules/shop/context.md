# SHOP MODULE CONTEXT

## 1. Mô tả Module

Quản lý các nghiệp vụ liên quan đến Cửa hàng Đổi thưởng (Shop) và Túi đồ (Inventory) của bé trong ứng dụng FindKids Chore.

## 2. Luồng Dữ liệu (Data Flow)

### 2.1. Cấu trúc Prisma Schema (Model `ShopItem` & `Inventory`)

- `RewardTemplate` là danh mục 24 gợi ý toàn hệ thống, tách khỏi `ShopItem`: bé không thể mua một gợi ý trước khi phụ huynh tạo quà thật. `GET /api/v1/reward-templates` trả `id`, `name`, `iconUrl`, `defaultPoints` cho form phụ huynh. `npm run seed:reward-templates --workspace=apps/nestjs-core` upsert theo ID cố định, không xóa quà đang bán.
- Bảng `ShopItem`: Lưu danh mục vật phẩm.
  - `type`: `ItemType` (`REAL_REWARD`, `AVATAR_HEAD`, v.v.).
  - `priceStars`: Giá bán tính bằng sao.
  - `targetKidId`: Nếu vật phẩm được tạo riêng cho 1 bé cụ thể, chỉ bé đó mới thấy.
  - `renewalType` (Mới): Cấu hình thời gian gia hạn của phần thưởng (hỗ trợ `NONE`, `ANYTIME`, `DAILY`, `WEEKLY`, `CUSTOM`).
  - `customRenewalDays`: Số ngày gia hạn cụ thể khi chọn loại `CUSTOM`.

- Phụ huynh tạo phần thưởng `REAL_REWARD` (Đi xem phim, mua đồ chơi) thông qua `POST /api/v1/shop`. Dữ liệu ghi vào bảng `ShopItem` với `familyId` tương ứng.
  - **MỚI**: Hỗ trợ truyền `targetKidId` để gán phần thưởng cho 1 bé cụ thể thay vì chung cả nhà. Phát sự kiện `reward_created` và Push Notification cho bé (hoặc tất cả các bé nếu null).
- Phụ huynh cập nhật/xóa phần thưởng thông qua `PUT /api/v1/shop/:id` và `DELETE /api/v1/shop/:id`. MỚI: Hệ thống sẽ phát sự kiện `reward_updated` và `reward_deleted` qua Socket để đồng bộ UI theo thời gian thực.
- Bé mua vật phẩm qua `POST /api/v1/shop/:itemId/buy`.
  - Hệ thống sử dụng **Prisma Transaction** để:
    1. Trừ `starBalance` của bé trong bảng `User`.
    2. Tạo một dòng trong `Inventory` gán cho bé.
    3. Ghi một bản ghi vào `Transaction` với type là `SPEND` và `amount` là số âm (`-priceStars`) để nhất quán với Sổ cái (Ledger).
  - **MỚI**: Sau khi đổi thưởng thành công, hệ thống phát sự kiện `reward_redeemed` và Push Notification báo cho tất cả Phụ huynh trong nhà biết để chuẩn bị trao quà.
- Phụ huynh đánh dấu đã sử dụng phần thưởng thực tế qua `PUT /api/v1/shop/inventory/:inventoryId/deliver`. Trạng thái `rewardStatus` trong `Inventory` sẽ chuyển thành `DELIVERED`. Hệ thống phát sự kiện `reward_delivered` và Push Notification về cho bé.
- **Luật Mutually Exclusive (Độc quyền khe cắm):** Khi bé trang bị (`equipItem`) một vật phẩm kỹ thuật số (như `AVATAR_HEAD`), hệ thống sẽ tự động tìm kiếm các vật phẩm cùng loại (`ItemType`) đang được trang bị và tháo chúng ra (`isEquipped = false`), đảm bảo bé chỉ đội 1 chiếc mũ tại 1 thời điểm.

## 3. Những lưu ý kỹ thuật (Gotchas/Security)

- Khi lấy danh sách `ShopItem`, hệ thống query với điều kiện `familyId: null` (vật phẩm Global) HOẶC `familyId` của Bố/Mẹ (vật phẩm tự tạo) kết hợp với `targetKidId` (`null` hoặc `kidId`).
- Quá trình trừ sao bắt buộc phải dùng **Transaction SQL** để tránh Race Condition.
- `REAL_REWARD` không thể được `equip` (Trang bị lên Avatar) mà chỉ có thể được `consume/deliver`.

## 4. Tình trạng (TODOs)

- Các tính năng liên quan đến việc mặc trang phục lên Avatar 2D/3D (gọi API Unity/Engine) chưa được tích hợp. Hiện tại chỉ dừng ở mức đổi trạng thái `isEquipped = true`.
