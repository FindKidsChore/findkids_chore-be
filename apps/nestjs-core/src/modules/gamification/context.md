# GAMIFICATION MODULE CONTEXT

## 1. Mô tả Module

Chịu trách nhiệm về Hệ thống Game hóa (Gamification) để tạo động lực cho các bé (Kids) thông qua cơ chế Điểm danh (Check-in), Lộ trình Cấp độ (Level/Titles) và nhận đặc quyền (Perks).

## 2. Luồng Dữ liệu (Data Flow)

- **Check-in:** API `POST /checkin`. Tăng `activeDays` và `currentStreak`. Nếu truyền `isRetroactive = true`, hệ thống sẽ trừ 1 vé `retroTickets` để điểm danh bù.
- **Thăng Cấp (Level Up):** Sau khi điểm danh, hệ thống gọi hàm nội bộ `checkLevel()` để duyệt qua danh sách Lộ trình Danh hiệu (Titles Roadmap). Nếu số sao `totalStarsEarned` và ngày hoạt động `activeDays` đạt ngưỡng, bé sẽ được nâng `level`.
- **Realtime Event:** Nếu thăng cấp, `gamification.service.ts` gọi `EventsGateway.emitToFamily()` để thông báo sự kiện `leveled_up` cho cả gia đình (bố mẹ và con cái) theo thời gian thực.

## 3. Những lưu ý kỹ thuật (Gotchas/Security)

- `TITLES_ROADMAP` được hardcode trong Service vì đây là luật cố định của game. Nếu sau này cần cấu hình động, phải đưa vào Database hoặc Redis.
- Lượt điểm danh bù (`retroTickets`) phải được kiểm tra (>= 0) chặt chẽ bằng `BadRequestException` để chống spam API.
- Chỉ User role `KID` mới được phép check-in. Sử dụng `RolesGuard` với decorator `@Roles('KID')`.

## 4. Tình trạng (TODOs)

- **Hệ thống Badges (Huy hiệu):** Hiện tại chưa Code logic phát sinh Huy hiệu (Achivements) theo dạng Event-driven (ví dụ: Bé quét nhà 10 lần liên tục thưởng huy hiệu Vàng). Sẽ mở rộng trong tương lai.
