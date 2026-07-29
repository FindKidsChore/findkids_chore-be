# CHƯƠNG 04: BÁO CÁO CHUYÊN SÂU & GIẢI PHÁP KỸ THUẬT (DEEP-DIVE TECHNICAL REPORTS)

Thư mục này tổng hợp các bài viết báo cáo chuyên sâu, giải đáp bài toán khó và thiết kế giải pháp kỹ thuật cao cấp cho hệ thống **FindKids Chore**.

## Danh sách 11 Chuyên đề Kỹ thuật Chuyên sâu:

1. **[01-module-auth-security.md](./01-module-auth-security.md)**
   - Bảo mật xác thực Asymmetric JWT, Sliding Session và tích hợp Redis chống lộ Token.
2. **[02-module-family-management.md](./02-module-family-management.md)**
   - Quản lý thành viên gia đình, mã mời tham gia và xử lý ACID khi thành viên rời gia đình.
3. **[03-module-chore-management.md](./03-module-chore-management.md)**
   - Quản lý việc nhà, Cronjob Just-in-time cho nhiệm vụ lặp lại và kiến trúc nộp ảnh **AWS S3 Direct Upload**.
4. **[04-module-ai-vision.md](./04-module-ai-vision.md)**
   - Kiến trúc Polyglot Microservices: Tích hợp gRPC giữa NestJS Core và FastAPI AI (YOLOv8) để chấm điểm tự động.
5. **[05-module-gamification-rewards.md](./05-module-gamification-rewards.md)**
   - Trò chơi hóa (Gamification): cơ chế điểm thưởng, huy hiệu và chuỗi ngày chăm chỉ (Streaks).
6. **[06-module-shop-economy.md](./06-module-shop-economy.md)**
   - Hệ thống cửa hàng đổi quà trong gia đình và quy trình xét duyệt phần thưởng.
7. **[07-module-ledger-transaction.md](./07-module-ledger-transaction.md)**
   - Sổ cái giao dịch (Ledger) sử dụng Prisma Transaction ACID chống Double-Spending.
8. **[08-module-realtime-events.md](./08-module-realtime-events.md)**
   - Kênh giao tiếp thời gian thực Socket.io Phát kép (Dual-Emit) và đồng bộ trạng thái App.
9. **[09-module-push-notifications.md](./09-module-push-notifications.md)**
   - Tách biệt Worker chạy ngầm, đẩy thông báo Firebase Cloud Messaging (FCM) qua hàng đợi BullMQ.
10. **[10-module-analytics-dashboard.md](./10-module-analytics-dashboard.md)**
    - Tổng hợp báo cáo thống kê tiến độ làm việc nhà theo tuần/tháng.
11. **[11-module-exception-handling-i18n.md](./11-module-exception-handling-i18n.md)**
    - Bộ lọc xử lý ngoại lệ toàn cục (Global Exception Filter) và đa ngôn ngữ (i18n).
