# TỔNG KẾT VÀ THUYẾT TRÌNH TÍNH NĂNG: SHOP & INVENTORY MODULE

## Phần 1: Danh sách các File đã tạo/chỉnh sửa

- `[NEW] src/modules/shop/shop.controller.ts`: API cửa hàng, mua vật phẩm, xem balo (inventory), trang bị avatar.
- `[NEW] src/modules/shop/shop.service.ts`: Xử lý giao dịch mua bán, trừ tiền, thêm đồ vào Inventory.
- `[NEW] src/modules/shop/dto/shop.dto.ts`: Định nghĩa schema cho việc tạo vật phẩm và trang bị.

## Phần 2: Luồng tương tác (Flow & Architecture)

1. **Tạo phần thưởng:** `POST /shop` (Parent). Tạo `ShopItem` với loại `REAL_REWARD` (VD: Đi xem phim).
2. **Mua vật phẩm:** `POST /shop/:itemId/buy` (Kid).
   - Kiểm tra cấp độ (`level`) và số dư sao (`starBalance`) của bé.
   - Nếu đủ điều kiện, chạy **Database Transaction**:
     - Trừ sao (`starBalance - price`).
     - Tạo bản ghi `Inventory` chứa `itemId` và `userId`.
     - Ghi lịch sử `Transaction` (type `SPEND`).
3. **Quản lý Balo:**
   - `PUT /shop/inventory/:id/equip`: Bé mặc trang phục lên Avatar (Đổi `isEquipped = true`, đồng thời cởi bỏ đồ cũ cùng loại).
   - `PUT /shop/inventory/:id/consume`: Phụ huynh xác nhận bé đã sử dụng phần thưởng ngoài đời thực (Đổi `isConsumed = true`).

```mermaid
sequenceDiagram
    participant P as Parent
    participant K as Kid
    participant S as ShopController & Service
    participant DB as PostgreSQL

    %% Parent tạo item
    P->>S: POST /shop (Tạo REAL_REWARD)
    S->>DB: Lưu ShopItem mới

    %% Kid mua item
    K->>S: POST /shop/:itemId/buy
    S->>DB: Kiểm tra số dư (starBalance) và Cấp độ
    alt Đủ điều kiện
        S->>DB: Bắt đầu Transaction (All-or-Nothing)
        DB->>DB: Trừ starBalance
        DB->>DB: Thêm item vào bảng Inventory
        DB->>DB: Ghi log bảng Transaction (SPEND)
        DB-->>S: Commit Transaction thành công
        S-->>K: 200 OK (Mua thành công)
    else Không đủ điều kiện
        S-->>K: 400 Bad Request (Không đủ sao/cấp)
    end

    %% Mặc trang bị (Mutually Exclusive)
    K->>S: PUT /shop/inventory/:id/equip
    S->>DB: Tìm đồ cũ đang mặc cùng loại và set isEquipped = false
    S->>DB: Set đồ mới isEquipped = true
```

## Phần 3: Kịch bản Thuyết trình trước Hội đồng (Presentation Pitch)

**Kính thưa Hội đồng,**
Để đóng lại vòng lặp Gamification hoàn hảo, em xin trình bày về module **Shop & Inventory (Cửa hàng & Kho đồ)**.

**1. Vấn đề đặt ra (Problem):**
Nếu trẻ chỉ làm việc nhà và nhận sao một cách vô nghĩa, động lực sẽ nhanh chóng biến mất. Hệ thống Gamification cần một "Đầu ra" (Sink) để đốt số sao đó, tạo ra giá trị thực tiễn và kích thích vòng lặp mong muốn (Desire Loop) làm việc nhà tiếp theo.

**2. Cách giải quyết (Solution):**
Chúng em xây dựng một hệ thống Cửa hàng hỗn hợp.

- Thứ nhất là mua các vật phẩm kỹ thuật số (Trang phục cho Avatar) để thể hiện cá tính.
- Thứ hai là "Phần thưởng đời thực" (Real Reward) do chính bố mẹ tự định nghĩa (Ví dụ: 500 sao đổi 1 giờ chơi game, 2000 sao đổi 1 chuyến đi chơi). Trẻ em dùng sao mua phần thưởng này, sau đó bố mẹ sẽ "Duyệt sử dụng" (Consume) ngoài đời thực.

**3. Điểm nhấn Công nghệ (Technical Highlights):**

- **Kiến trúc ACID Transaction:** Giao dịch mua sắm trên mạng là nơi dễ xảy ra lỗi Data Inconsistency (Bất đồng bộ dữ liệu) nhất. Ví dụ trừ tiền thành công nhưng mạng rớt nên không nhận được đồ. Chúng em áp dụng chặt chẽ `Prisma $transaction`. Chỉ khi cả 3 bước (Trừ sao, Sinh đồ, Lưu lịch sử) thành công hoàn toàn thì mới Commit Database.
- **Thuật toán Mutually Exclusive (Loại trừ tương hỗ) khi trang bị Avatar:** Khi bé trang bị một chiếc mũ (Head), backend tự động query tìm chiếc mũ cũ đang đội (`isEquipped = true`) và update nó về `false` trong cùng một phiên xử lý, đảm bảo bé không bao giờ "đội 2 mũ" cùng một lúc, tiết kiệm hàng loạt các vòng lặp xử lý logic ở Frontend.

**4. Kết quả (Outcome):**
Module Shop đã biến đổi ứng dụng từ một công cụ nhắc việc khô khan thành một Mini-game hấp dẫn, giúp rèn luyện tư duy tài chính sớm cho trẻ (Kiếm tiền -> Tích lũy -> Tiêu dùng hợp lý).
Em xin cảm ơn!
