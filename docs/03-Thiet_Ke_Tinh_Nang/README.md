# CHƯƠNG 03: THIẾT KẾ TÍNH NĂNG CHI TIẾT (USE CASES & MODULE DESIGN)

Thư mục này lưu trữ bản thiết kế nghiệp vụ chi tiết cho từng Usecase trong hệ thống **FindKids Chore**. Mỗi Usecase được tổ chức thành một thư mục độc lập và bắt buộc tuân thủ tiêu chuẩn học thuật cao nhất của Đồ án/Khóa luận.

## Tiêu chuẩn 4 Tài liệu cho mỗi Usecase:

Mỗi thư mục `UC_<Tên_Usecase>/` bao gồm đủ 4 file:

1. `activity_diagram.puml`: Sơ đồ hoạt động (Activity Diagram) thể hiện luồng thao tác của người dùng và hệ thống.
2. `sequence_diagram.puml`: Sơ đồ tuần tự (Sequence Diagram) mô tả giao tiếp giữa Client, NestJS Core, FastAPI AI, Database và Redis BullMQ.
3. `class_diagram.puml`: Sơ đồ lớp (Class Diagram) thể hiện quan hệ giữa DTO, Controller, Service và Prisma/Mongoose Schemas.
4. `code_flow.md`: Tài liệu truy vết mã nguồn chi tiết từng dòng (Line-by-line Traceability) sử dụng đường dẫn tương đối (Relative paths).

---

## Danh sách 17 Usecase trong Dự án:

### I. Nhóm Xác thực & Quản lý Người dùng (Auth & Account)

1. **[UC_Register](./UC_Register/)**: Đăng ký tài khoản Phụ huynh & xác thực OTP Email qua BullMQ.
2. **[UC_Login](./UC_Login/)**: Đăng nhập hệ thống bằng JWT Asymmetric Guard & Sliding Session.
3. **[UC_DynamicJWT](./UC_DynamicJWT/)**: Cơ chế cấp phát và xác thực Token động bảo mật cao.

### II. Nhóm Quản lý Gia đình & Cộng đồng (Family & Community)

4. **[UC_FamilyJoin](./UC_FamilyJoin/)**: Tham gia gia đình bằng Mã mời (Invite Code) hoặc QR Code.
5. **[UC_FamilyLeave](./UC_FamilyLeave/)**: Rời gia đình & xử lý an toàn dữ liệu mồ côi (Prisma ACID Transaction).
6. **[UC_FamilyChat](./UC_FamilyChat/)**: Trò chuyện thời gian thực trong gia đình (Socket.io + MongoDB).
7. **[UC_LocationTracking](./UC_LocationTracking/)**: Theo dõi vị trí an toàn của Trẻ em trong gia đình.

### III. Nhóm Nhiệm vụ & Việc nhà (Chore & Task Management)

8. **[UC_ChoreAdd](./UC_ChoreAdd/)**: Phụ huynh giao việc nhà mới (Một lần hoặc Lặp lại theo lịch Cronjob Just-in-time).
9. **[UC_ChoreUpdate](./UC_ChoreUpdate/)**: Cập nhật thông tin, thay đổi hạn chót hoặc chỉnh sửa nhiệm vụ việc nhà.
10. **[UC_ChoreSubmit](./UC_ChoreSubmit/)**: Bé nộp bài làm việc nhà (yêu cầu minh chứng hoặc không) & Phát sự kiện thời gian thực Dual-Emit (`WAITING_APPROVAL`).
11. **[UC_ChoreApprove](./UC_ChoreApprove/)**: Phụ huynh kiểm tra minh chứng, phê duyệt hoặc từ chối nhiệm vụ đã nộp (`WAITING_APPROVAL`).

> [!IMPORTANT]
> **Ghi chú Chuẩn hóa UX/UI cho Màn hình "Nhiệm vụ" (Phụ huynh - Trạng thái PENDING):**
>
> - **Vấn đề ghi nhận:** Bên màn hình "Nhiệm vụ" của Phụ huynh, tại tab "Nhiệm vụ" với các task đang ở trạng thái `PENDING` (chờ làm), khi người dùng nhấn vào một task hiện tại đang hiển thị trực tiếp form Chỉnh sửa (Edit Task) thay vì xem chi tiết.
> - **Quy ước API & UX/UI:** Backend cung cấp đầy đủ endpoint truy xuất chi tiết nhiệm vụ (`GET /chores/:id` và `GET /tasks/:id`) cho tất cả các trạng thái (`PENDING`, `WAITING_APPROVAL`, `APPROVED`, `REJECTED`). Khi tích hợp FE-BE, luồng UX chuẩn của Phụ huynh khi bấm vào một task `PENDING` là **Mở màn hình Xem chi tiết (Task Details)** trước (để xem mô tả, số điểm thưởng, hạn chót, ảnh mẫu...), kèm nút "Chỉnh sửa" để mở form Edit khi cần thay đổi.

### IV. Nhóm Trí tuệ Nhân tạo & Minh chứng (AI & Proof Verification)

12. **[UC_AiScoring](./UC_AiScoring/)**: Chấm điểm minh chứng ảnh việc nhà tự động bằng YOLOv8 qua gRPC Microservices.
13. **[UC_DirectUploadS3](./UC_DirectUploadS3/)**: Tải ảnh minh chứng trực tiếp lên Cloud S3 bằng Presigned URL.

### V. Nhóm Kinh tế Gia đình & Thống kê (Economy, Rewards & Analytics)

14. **[UC_Ledger_Transfer](./UC_Ledger_Transfer/)**: Giao dịch điểm/sao (Ledger) đảm bảo tính toàn vẹn ACID chống Double-Spending.
15. **[UC_BuyReward](./UC_BuyReward/)**: Trẻ đổi sao lấy phần thưởng & Phụ huynh duyệt đổi quà.
16. **[UC_RewardAdd](./UC_RewardAdd/)**: Phụ huynh tạo phần thưởng mới, chỉ định cho gia đình hoặc bé cụ thể.
17. **[UC_RewardUpdate](./UC_RewardUpdate/)**: Phụ huynh cập nhật thông tin phần thưởng.
18. **[UC_RewardDelete](./UC_RewardDelete/)**: Phụ huynh xóa phần thưởng khỏi hệ thống.
19. **[UC_Badge](./UC_Badge/)**: Hệ thống danh hiệu, huy hiệu & chuỗi ngày chăm chỉ (Streaks).
20. **[UC_Analytics](./UC_Analytics/)**: Thống kê báo cáo tiến độ và hiệu suất làm việc nhà hàng tuần/tháng.
21. **[UC_Ledger_Management](./UC_Ledger_Management/)**: Quản lý Sổ cái (Ledger): Phụ huynh cộng trừ thủ công, đặt lại số dư, xóa lịch sử và xem biến động sao.
