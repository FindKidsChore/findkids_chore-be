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
- **I18n Exception Handling**: Các ngoại lệ ném ra (VD: `NotFoundException`, `BadRequestException`) sử dụng các key dịch thuật (như `NOT_FOUND_KID`, `BAD_REQUEST_NOT_ENOUGH_RETRO_TICKETS`) thay vì chuỗi tiếng Anh cứng, để Global Exception Filter có thể xử lý đa ngôn ngữ.

## 4. Tình trạng (TODOs)

- **ĐÃ XONG**: Hệ thống Event Listener (`@nestjs/event-emitter`) để lắng nghe sự kiện `chore.approved`.
- **ĐÃ XONG**: Cấp phát Badge dựa theo Streak (7 ngày, 30 ngày) kèm lưu vào bảng `Achievement`.
- **ĐÃ XONG**: Tích hợp Push Notifications khi nhận Badge mới.
- **ĐÃ XONG**: Tích hợp Swagger (ApiTags, ApiOperation, ApiResponse) và Zod schema cho Controller.

## Tiêu chuẩn Code (JSDoc)

- Bắt buộc phải có bình luận JSDoc cho tất cả các Controller và Service.
- Chú thích rõ ràng tham số (@param), kết quả trả về (@returns) và ngoại lệ (@throws) để đảm bảo chất lượng tài liệu nội bộ và quá trình sinh Swagger tự động.
