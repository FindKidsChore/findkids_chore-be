# CHƯƠNG 03: THIẾT KẾ TÍNH NĂNG CHI TIẾT (USE CASES & MODULE DESIGN)

Thư mục này lưu trữ bản thiết kế nghiệp vụ chi tiết cho từng Usecase trong hệ thống **FindKids Chore**. Mỗi Usecase được tổ chức thành một thư mục độc lập và bắt buộc tuân thủ tiêu chuẩn học thuật cao nhất của Đồ án/Khóa luận.

## Tiêu chuẩn 4 Tài liệu cho mỗi Usecase:

Mỗi thư mục UC_<Tên_Usecase>/ bao gồm đủ 4 file:

1. ctivity_diagram.puml: Sơ đồ hoạt động (Activity Diagram) thể hiện luồng thao tác của người dùng và hệ thống.
2. sequence_diagram.puml: Sơ đồ tuần tự (Sequence Diagram) mô tả giao tiếp giữa Client, NestJS Core, FastAPI AI, Database và Redis BullMQ.
3. class_diagram.puml: Sơ đồ lớp (Class Diagram) thể hiện quan hệ giữa DTO, Controller, Service và Prisma/Mongoose Schemas.
4. code_flow.md: Tài liệu truy vết mã nguồn chi tiết từng dòng (Line-by-line Traceability) sử dụng đường dẫn tương đối (Relative paths).

---

## Danh sách 25 Usecase trong Dự án:

### I. Nhóm Xác thực & Quản lý Người dùng (Auth & Account)

1. **[UC_Register](./UC_Register/)**: Đăng ký tài khoản Phụ huynh & xác thực OTP Email qua BullMQ.
2. **[UC_Login](./UC_Login/)**: Đăng nhập hệ thống bằng JWT Asymmetric Guard & Sliding Session.
3. **[UC_DynamicJWT](./UC_DynamicJWT/)**: Cơ chế cấp phát và xác thực Token động bảo mật cao.

### II. Nhóm Quản lý Gia đình & Cộng đồng (Family & Community)

4. **[UC_FamilyJoin](./UC_FamilyJoin/)**: Tham gia gia đình bằng Mã mời (Invite Code) hoặc QR Code.
5. **[UC_FamilyLeave](./UC_FamilyLeave/)**: Rời gia đình & xử lý an toàn dữ liệu mồ côi (Prisma ACID Transaction).
6. **[UC_LocationTracking](./UC_LocationTracking/)**: Theo dõi vị trí an toàn của Trẻ em trong gia đình.

### III. Nhóm Nhiệm vụ & Việc nhà (Chore & Task Management)

7. **[UC_ChoreAdd](./UC_ChoreAdd/code_flow.md)** — Phụ huynh giao nhiệm vụ một lần hoặc lặp lại cho một hay nhiều bé.
8. **[UC_ChoreUpdate](./UC_ChoreUpdate/)**: Cập nhật thông tin, thay đổi hạn chót hoặc chỉnh sửa nhiệm vụ việc nhà.
9. **[UC_ChoreSubmit](./UC_ChoreSubmit/)** — Bé nộp nhiệm vụ, kèm ảnh minh chứng khi được yêu cầu.
10. **[UC_ChoreApprove](./UC_ChoreApprove/code_flow.md)** — Phụ huynh kiểm tra bài đã nộp hoặc trực tiếp xác nhận hoàn thành từ danh sách hay màn Chi tiết.

### IV. Nhóm Trí tuệ Nhân tạo & Minh chứng (AI & Proof Verification)

11. **[UC_AiScoring](./UC_AiScoring/)**: Chấm điểm minh chứng ảnh việc nhà tự động bằng YOLOv8 qua gRPC Microservices.
12. **[UC_DirectUploadS3](./UC_DirectUploadS3/)**: Tải ảnh minh chứng trực tiếp lên Cloud S3 bằng Presigned URL.

### V. Nhóm Kinh tế Gia đình & Thống kê (Economy, Rewards & Analytics)

13. **[UC_Ledger_Transfer](./UC_Ledger_Transfer/)**: Giao dịch điểm/sao (Ledger) đảm bảo tính toàn vẹn ACID chống Double-Spending.
14. **[UC_RewardBuy](./UC_RewardBuy/)** — Trẻ đổi sao lấy phần thưởng và phụ huynh duyệt đổi quà.
15. **[UC_RewardAdd](./UC_RewardAdd/)**: Phụ huynh tạo phần thưởng mới, chỉ định cho gia đình hoặc bé cụ thể.
16. **[UC_RewardUpdate](./UC_RewardUpdate/)**: Phụ huynh cập nhật thông tin phần thưởng.
17. **[UC_RewardDelete](./UC_RewardDelete/)**: Phụ huynh xóa phần thưởng khỏi hệ thống.
18. **[UC_Badge](./UC_Badge/)**: Hệ thống danh hiệu, huy hiệu & chuỗi ngày chăm chỉ (Streaks).
19. **[UC_Analytics](./UC_Analytics/code_flow.md)** — Báo cáo nhiệm vụ và sao theo từng bé, theo tuần, kỳ 30 ngày, năm hoặc khoảng tự chọn.
20. **[UC_Ledger_Management](./UC_Ledger_Management/)**: Quản lý Sổ cái (Ledger): Phụ huynh cộng trừ thủ công, đặt lại số dư, xóa lịch sử và xem biến động sao.

### VI. Nhóm Giao tiếp & Tương tác (Chat & Real-time)

21. **[UC_Chat_SendMessage](./UC_Chat_SendMessage/)**: Gửi và Nhận tin nhắn (Text, Image) qua Socket.io và lưu trữ DynamoDB Single-Table.
22. **[UC_Chat_VideoCall](./UC_Chat_VideoCall/)**: Thực hiện Cuộc gọi thoại và Video nhóm bằng WebRTC (LiveKit SFU).
23. **[UC_Chat_Gamify](./UC_Chat_Gamify/)**: Tương tác Gamification trong chat: Vòng lặp xã hội, Lời Hứa Gia Đình, Bản Tin 21h.
24. **[UC_Chat_ProtectChild](./UC_Chat_ProtectChild/)**: Bảo vệ An toàn Trẻ em: AI Moderation (gRPC), SOS Khẩn cấp, Giờ giới nghiêm.
25. **[UC_Chat_AdvancedUX](./UC_Chat_AdvancedUX/)**: Tương tác cảm xúc mở rộng: Trả lời (Reply), Ghim tin nhắn (Pin), Thả Reaction.
26. **[UC_ChatMessagePromise](./UC_ChatMessagePromise/)**: Tạo và Tracking Khế ước (Lời hứa gia đình) trong nhóm chat kết hợp nhận diện AI.
