# Luồng thống kê theo từng bé

Phụ huynh mở **Hồ sơ bé → Xem thống kê**. Mobile gửi `GET /analytics/children/:kidId/summary?from=YYYY-MM-DD&to=YYYY-MM-DD` và nhận dữ liệu ngay trong phản hồi HTTP. [Đặc tả OpenAPI](../../api-specs/child-statistics.openapi.json)

1. [ChildStatisticsController](../../../apps/nestjs-core/src/modules/analytics/child-statistics.controller.ts) xác thực JWT và vai trò phụ huynh. [ChildStatisticsService](../../../apps/nestjs-core/src/modules/analytics/child-statistics.service.ts) kiểm tra bé thuộc gia đình của tài khoản.
2. API nhận tối đa 366 ngày và giới hạn số liệu đến hôm nay theo múi giờ gia đình. Khi gia đình chưa cấu hình múi giờ, dùng `Asia/Ho_Chi_Minh`.
3. Thống kê nhiệm vụ dựa trên ngày hạn của từng lượt giao. Nhiệm vụ `APPROVED` được tính hoàn thành. Lượt quá hạn `PENDING` hoặc `REJECTED` được tính bỏ lỡ. Lượt `WAITING_APPROVAL` có số đếm riêng.
4. Phản hồi trả nhóm theo thứ trong tuần, tiến độ theo nhiệm vụ và biến động sao. Biến động sao dựa trên thời điểm ghi giao dịch trong Ledger, có chi tiết đổi thưởng khi tra được phần thưởng tham chiếu.

[Migration lưu lịch sử](../../../apps/nestjs-core/prisma/migrations/20261203190000_archive_overdue_chore_occurrences/migration.sql) giữ các lượt quá hạn chưa hoàn thành khi bị xóa hoặc chuyển hạn. Lượt đang tồn tại cùng chuỗi và ngày được ưu tiên. Dữ liệu đã mất trước migration và những lượt worker chưa từng tạo không thể khôi phục từ lịch hiện tại.

Các tác vụ tổng hợp nền thuộc luồng riêng của [AnalyticsCron](../../../apps/nestjs-worker/src/modules/analytics-cron/analytics-cron.service.ts).
