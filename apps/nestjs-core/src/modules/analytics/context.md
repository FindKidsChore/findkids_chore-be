# Analytics Module Context

## Mô tả Module

Module Analytics chịu trách nhiệm xử lý các API thống kê và phân tích dữ liệu (Phase 6), chuyên dụng phục vụ cho giao diện Bảng điều khiển (Dashboard) của Phụ huynh.
Các chức năng chính:

- **Thống kê Năng suất (Productivity):** Tính tỷ lệ hoàn thành việc nhà của trẻ (có tính Trend so với kỳ trước).
- **Thống kê Dòng tiền (Cashflow):** Tính tổng Sao thu/chi, Top người tiêu xài và xuất dữ liệu biểu đồ.
- **Thống kê từng bé:** `ChildStatisticsModule` được đăng ký trong `AppModule`. API `GET /analytics/children/:kidId/summary?from=YYYY-MM-DD&to=YYYY-MM-DD` phục vụ nút **Xem thống kê** trong Hồ sơ bé. Phụ huynh chỉ truy cập được hồ sơ thuộc gia đình của mình. API giới hạn 366 ngày, dùng múi giờ gia đình và tính đến hôm nay.
- **AI Insights:** Một Cronjob chạy ngầm lúc 2:00 sáng tự động gửi dữ liệu 7 ngày qua sang AI để sinh ra các nhận xét (Khen ngợi, Cảnh báo, Gợi ý) và lưu trữ lại.

### Dữ liệu báo cáo theo bé

- Báo cáo nhóm các lượt giao đã được ghi nhận theo ngày hạn và ID chuỗi lặp. Sao được đếm từ Ledger theo thời điểm ghi giao dịch. Nhiệm vụ đã nộp chờ duyệt có số đếm riêng.
- Migration `20261203190000_archive_overdue_chore_occurrences` lưu thông tin tối thiểu của các lượt quá hạn chưa hoàn thành khi bị xóa hoặc chuyển hạn. Trigger hoạt động trong cùng giao dịch, bỏ qua template lặp, các lượt chưa đến hạn và thao tác xóa dây chuyền hồ sơ. Lượt thay thế tồn tại cùng ngày được ưu tiên khi tổng hợp. Cần triển khai migration trước khi chạy báo cáo mới.
- Các lượt đã xóa trước migration hoặc chưa từng được worker tạo không thể khôi phục từ lịch hiện tại. API cung cấp ngày đầu có dữ liệu xác nhận được trong phạm vi đến cuối kỳ. Giữ bảng lưu trữ khi quay về phiên bản API cũ để bảo toàn lịch sử đã ghi.
- Xuất lại hợp đồng Mobile sau khi build Backend bằng `node apps/nestjs-core/scripts/export-child-statistics-openapi.cjs`, rồi chạy `npx orval --config orval.child-statistics.config.js` từ repo Mobile.

## Luồng Dữ liệu (Data Flow)

1. **API Thống kê (Năng suất / Dòng tiền):**
   - Nhận Request từ Client (`timeframe` qua Query params).
   - Truy vấn CSDL PostgreSQL thông qua `PrismaService` (Bảng `AssignedChore`, `Transaction`, `User`).
   - Xử lý mảng (tính phần trăm, gom nhóm theo ngày).
   - Trả về JSON qua REST API.
2. **Cronjob AI Insights:**
   - Kích hoạt nội bộ qua `@nestjs/schedule` vào mỗi 2:00 sáng.
   - Truy vấn `AssignedChore` để gom dữ liệu JSON.
   - Gửi dữ liệu thô sang FastAPI (Python) qua giao thức **gRPC** (`AiService`).
   - Nhận phản hồi là mảng JSON nhận xét.
   - Ghi lưu xuống PostgreSQL (bảng `Insight`).

## Những lưu ý kỹ thuật (Gotchas/Security)

- **Role Guard:** Toàn bộ API của module này bắt buộc chỉ cho phép Role `PARENT` truy cập thông qua `@Roles(Role.PARENT)`.
- **Trend Calculation:** Trend được tính toán ở tầng Application (Node.js) thay vì bằng SQL raw phức tạp để tránh over-engineering, bằng cách query data của 2 khoảng thời gian `currentBounds` và `previousBounds` sau đó tính tỷ lệ chênh lệch.
- **Fallback Cơ Chế gRPC:** Nếu AI Service (gRPC server) bị sập hoặc time-out, hàm `generateDashboardInsights` sẽ không làm crash tiến trình cronjob mà sẽ catch lỗi và trả về một dữ liệu mốc dạng Fallback (Nhận xét tự động cảnh báo lỗi).

## Tình trạng (TODOs)

- **Technical Debt:** Hiện tại Cronjob đang quét qua toàn bộ các gia đình (fetch mảng `Family` một lần). Trong tương lai khi hệ thống scale lên hàng ngàn gia đình, cần phải thay thế vòng lặp này bằng `BullMQ` (nhét các Job tính toán vào Queue để xử lý bất đồng bộ tránh làm block main thread hoặc timeout).
- **Feature:** Bổ sung tính năng phân tích dữ liệu theo Quý (Quarter) hoặc Dự đoán hành vi của trẻ (Predictive Analytics) ở Phase sau.

## Tiêu chuẩn Code (JSDoc)

- Bắt buộc phải có bình luận JSDoc cho tất cả các Controller và Service.
- Chú thích rõ ràng tham số (@param), kết quả trả về (@returns) và ngoại lệ (@throws) để đảm bảo chất lượng tài liệu nội bộ và quá trình sinh Swagger tự động.
