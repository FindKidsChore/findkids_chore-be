# Luồng Code: Gamification (UC_Badge)

Tài liệu này giải thích chi tiết luồng cấp phát huy hiệu.

## 1. Gamification (Badges & Streak)

- **Tên tính năng / Tên hàm xử lý chính**: Cấp phát huy hiệu khi duy trì chuỗi làm việc. Hàm xử lý chính là `handleChoreApproved`.
- **Vị trí file**: [gamification.service.ts: L97-L138](../../../apps/nestjs-core/src/modules/gamification/gamification.service.ts#L97-L138)
- **Giải thích thuật toán / Kỹ thuật khó**:
  - **Kiến trúc Hướng Sự Kiện (Event-Driven)**: Tách logic cấp Huy hiệu khỏi `ChoreService` bằng cách sử dụng `EventEmitter2`. Khi việc nhà được duyệt, sự kiện `chore.approved` được bắn ra và `GamificationService` tự xử lý ngầm, giảm tight-coupling.
- **Luồng gọi (Call Flow)**:
  1. Sự kiện `chore.approved` được kích hoạt.
  2. `GamificationService` bắt sự kiện thông qua `@OnEvent('chore.approved')`.
  3. Kiểm tra mốc `currentStreak` (7, 14, 30 ngày) của bé.
  4. Nếu đạt mốc, lưu thông tin vào bảng `Achievement`.
  5. Gọi `NotificationService` để bắn thông báo.

## Thư viện sử dụng (NPM Packages)

- **`@prisma/client`**: Truy vấn và đếm sự kiện (số lần Check-in, số việc hoàn thành) để cấp huy hiệu.
- **`@nestjs/event-emitter`**: Triển khai mẫu thiết kế Observer Pattern. Giúp giảm độ gắn kết (Decoupling): Khi một sự kiện duyệt việc nhà xảy ra, BadgeService lắng nghe nội bộ và tính toán huy hiệu hoàn toàn độc lập mà không làm tắc nghẽn luồng xử lý chính.
