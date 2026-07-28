# CHƯƠNG 04: BÁO CÁO CHUYÊN SÂU & GIẢI PHÁP KỸ THUẬT (DEEP-DIVE TECHNICAL REPORTS)

Thư mục này tổng hợp các bài viết báo cáo chuyên sâu, giải đáp bài toán khó và thiết kế giải pháp kỹ thuật cao cấp cho hệ thống **FindKids Chore**.

## Danh sách 12 Chuyên đề Kỹ thuật Chuyên sâu:

1. **[01-module-auth-security.md](./01-module-auth-security.md)**
   - Bảo mật xác thực Asymmetric JWT, Sliding Session và tích hợp Redis chống lộ Token.
2. **[02-module-family-management.md](./02-module-family-management.md)**
   - Quản lý thành viên gia đình, mã mời tham gia và xử lý ACID khi thành viên rời gia đình.
3. **[03-module-chore-management.md](./03-module-chore-management.md)**
   - Quản lý việc nhà, Cronjob Just-in-time cho nhiệm vụ lặp lại và quy ước UX/UI chi tiết nhiệm vụ (Task PENDING trên màn hình Nhiệm vụ của Phụ huynh).
4. **[04a-module-ai-integration.md](./04a-module-ai-integration.md)**
   - Tích hợp gRPC giữa NestJS Core và FastAPI AI để kiểm tra minh chứng việc nhà.
5. **[04b-module-fastapi-ai.md](./04b-module-fastapi-ai.md)**
   - Thiết kế Service Python YOLOv8 & NLP Sentiment Analysis độc lập.
6. **[05-module-gamification-rewards.md](./05-module-gamification-rewards.md)**
   - Trò chơi hóa (Gamification): cơ chế điểm thưởng, huy hiệu và chuỗi ngày chăm chỉ (Streaks).
7. **[06-module-shop-economy.md](./06-module-shop-economy.md)**
   - Hệ thống cửa hàng đổi quà trong gia đình và quy trình xét duyệt phần thưởng.
8. **[07-module-ledger-transaction.md](./07-module-ledger-transaction.md)**
   - Sổ cái giao dịch (Ledger) sử dụng Prisma Transaction ACID chống Double-Spending.
9. **[08-module-realtime-events.md](./08-module-realtime-events.md)**
   - Kênh giao tiếp thời gian thực Socket.io Phát kép (Dual-Emit) và đồng bộ trạng thái App.
10. **[09-module-push-notifications.md](./09-module-push-notifications.md)**
    - Hệ thống đẩy thông báo Firebase Cloud Messaging (FCM) qua hàng đợi BullMQ.
11. **[10-module-analytics-dashboard.md](./10-module-analytics-dashboard.md)**
    - Tổng hợp báo cáo thống kê tiến độ làm việc nhà theo tuần/tháng.
12. **[11-module-exception-handling-i18n.md](./11-module-exception-handling-i18n.md)**
    - Bộ lọc xử lý ngoại lệ toàn cục (Global Exception Filter) và đa ngôn ngữ (i18n).
