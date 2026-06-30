# TỔNG KẾT VÀ THUYẾT TRÌNH: GAMIFICATION & REWARDS

## Phần 1: Danh sách các File đã tạo/chỉnh sửa

- **[NEW] `apps/nestjs-core/src/modules/gamification/gamification.module.ts`**: Đóng gói các tính năng Game hóa thành một Module độc lập, nhúng `PrismaModule` và `EventsModule`.
- **[NEW] `apps/nestjs-core/src/modules/gamification/gamification.controller.ts`**: Cung cấp API `checkin`, `check-level` và `titles` cho Frontend Mobile gọi.
- **[NEW] `apps/nestjs-core/src/modules/gamification/gamification.service.ts`**: Chứa Core Logic về cách tính điểm, nâng chuỗi (streak) và tự động xét duyệt thăng cấp (Level up).
- **[MODIFY] `apps/nestjs-core/src/modules/gamification/gamification.service.ts`**: Bổ sung `@OnEvent('chore.approved')` để lắng nghe sự kiện, cấp phát Huy hiệu (Badges) và gửi Push Notification.
- **[NEW] `apps/nestjs-core/prisma/seed.ts`**: Kịch bản (Script) khởi tạo các vật phẩm Avatar mặc định cho Cửa hàng (Mũ, Kính, Áo choàng...).
- **[MODIFY] `apps/nestjs-core/src/modules/shop/shop.service.ts`**: Bổ sung luật Mutually Exclusive vào hàm `equipItem` (tự động cởi đồ cũ khi mặc đồ mới).
- **[NEW] `apps/nestjs-core/src/modules/shop/shop.service.spec.ts`**: File Unit Test kiểm tra toàn bộ luồng Transaction.

## Phần 2: Luồng tương tác (Flow & Architecture)

Luồng hoạt động khi trẻ em thực hiện "Điểm danh hàng ngày" hoặc "Mua vật phẩm" được mô tả như sau:

```mermaid
sequenceDiagram
    actor MobileApp as App Của Bé
    
    box "API Gateway Layer"
        participant Gateway as API Gateway (NestJS)
    end
    
    box "Business Logic Layer"
        participant Gamification as Gamification Service
        participant Shop as Shop Service
        participant Chore as Chore Service
    end
    
    box "Data Layer"
        participant DB as Postgres (Prisma)
    end
    
    box "Events Layer"
        participant Events as Websocket (Events)
    end

    Note over MobileApp, Events: Luồng 1: Điểm danh và Thăng cấp
    MobileApp->>Gateway: POST /gamification/checkin
    Gateway->>Gamification: checkIn(kidId)
    Gamification->>DB: UPDATE User (sao, streak, activeDays)
    Gamification->>Gamification: checkLevel(kidId)
    Gamification->>Events: (Nếu thăng cấp) emit('leveled_up')
    Events-->>MobileApp: Nhận thông báo Realtime!
    Gamification-->>MobileApp: Trả về {awardedStars, newLevel}

    Note over MobileApp, Events: Luồng 2: Sự kiện Cấp phát Huy hiệu (Badges)
    Chore->>Events: (Event Emitter) emit('chore.approved')
    Gamification->>Events: @OnEvent('chore.approved')
    Gamification->>DB: Tính Streak & Cấp phát Achievement
    Gamification->>Events: Push Notification (Huy hiệu mới)

    Note over MobileApp, Events: Luồng 3: Bé mua quà trong Cửa hàng
    MobileApp->>Gateway: POST /shop/:itemId/buy
    Gateway->>Shop: buyItem(kidId, itemId)
    Shop->>DB: Bắt đầu Transaction (BEGIN)
    Shop->>DB: SELECT ... FOR UPDATE (Lock dòng)
    Shop->>DB: Trừ tiền (starBalance - price)
    Shop->>DB: Thêm vào Túi đồ (INSERT Inventory)
    Shop->>DB: Lưu Log (INSERT Transaction)
    Shop->>DB: Kết thúc (COMMIT)
    Shop-->>MobileApp: Trả về túi đồ mới (200 OK)
```

## Phần 3: Kịch bản Thuyết trình trước Hội đồng (Presentation Pitch)

Xin chào Hội đồng đánh giá, hôm nay tôi xin trình bày về Module **Gamification & Rewards Engine** (Động cơ Trò chơi hóa và Cửa hàng phần thưởng). Đây là Module quan trọng nhất để trả lời cho câu hỏi hóc búa của ứng dụng FindKids Chore: _"Làm sao để giữ chân trẻ em làm việc nhà mỗi ngày mà không bị nhàm chán?"_

**1. Vấn đề đặt ra (Problem):**
Trẻ em thường nhanh chán. Nếu chỉ giao việc và đưa tiền một cách máy móc, ứng dụng sẽ giống như một công cụ ra lệnh. Chúng ta cần tạo ra cảm giác "Nghiện" lành mạnh, biến làm việc nhà thành một tựa Game nhập vai.

**2. Cách giải quyết (Solution):**
Ở góc độ người dùng (trẻ em), ứng dụng cung cấp 2 tính năng gây nghiện cao:

- **Chuỗi điểm danh & Danh hiệu:** Trẻ được điểm danh hàng ngày. Nếu liên tục, chúng sẽ giữ được ngọn lửa (Streak) của mình. Bằng cách tích luỹ sao, chúng sẽ thăng cấp từ "Người mới bắt đầu" lên "Siêu nhân việc nhà", mở khóa các đặc quyền khoe khoang như Khung Avatar Vàng, Tên phát sáng. Đặc biệt có cả vé "điểm danh bù" (Retroactive Tickets).
- **Cửa hàng Đổi Quà & Thời trang:** Trẻ em mang số sao đã kiếm được vào Shop. Ở đây có cả "Quà thực tế" (như Mẹ dẫn đi xem phim) và "Đồ ảo" (như Mũ, Áo choàng) để trang bị cho Avatar 2D.

**3. Điểm nhấn Công nghệ (Technical Highlights):**
Về mặt Kiến trúc Hệ thống, chúng tôi đã áp dụng các kỹ thuật rất khắt khe:

- **Transaction ACID cho Cửa hàng:** Tiền (Sao) của bé là một loại tiền tệ. Để chống lại các hành vi gian lận (ấn mua 2 lần cùng 1 giây), mọi luồng mua hàng đều được đặt trong Database Transaction với cơ chế khóa bi quan (Pessimistic Locking `SELECT ... FOR UPDATE`), đảm bảo không bao giờ bị âm sao (Overdraft).
- **Thuật toán Trang bị Độc quyền (Mutually Exclusive):** Khi khoác áo mới, code tự động truy xuất và tháo bỏ áo cũ trong Database để đảm bảo tính hợp lý của Avatar (1 khe cắm / 1 đồ vật).
- **Websocket Realtime & Event-Driven:** Ngay khi bé điểm danh đủ số điểm, hàm nội bộ kích hoạt thăng cấp và lập tức đẩy (Push) một Broadcast Event qua Websocket về máy của cả Bố, Mẹ và Bé, tạo cảm giác ăn mừng tức thời (Instant Gratification). Hệ thống cũng sử dụng `@nestjs/event-emitter` tách rời logic cấp huy hiệu khỏi luồng xử lý việc nhà.

**4. Kết quả & Tương lai (Outcome & Future work):**
Module này đã giúp FindKids Chore hoàn thiện vòng lặp Cốt lõi: **Giao việc -> Làm -> AI Chấm -> Có Tiền -> Đổi Quà**. Trong tương lai, chúng ta có thể Scale (mở rộng) hệ thống bằng cách áp dụng Kafka để hứng các Event thăng cấp nếu lượng tải cực kỳ lớn, hoặc tích hợp các thuật toán rớt đồ ngẫu nhiên (Gacha Box) để tăng thêm phần kịch tính cho ứng dụng.

Xin cảm ơn hội đồng đã lắng nghe!
