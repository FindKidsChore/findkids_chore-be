# Bé Bông

- `GET /api/v1/pet-streak`, `PATCH /api/v1/pet-streak/name` và `POST /api/v1/pet-streak/restore` lấy Bé và gia đình từ JWT đã xác thực. Các endpoint yêu cầu vai trò Bé thuộc một gia đình.
- `PetStreak.name` lưu tên dùng chung giữa các thiết bị. API đổi tên cắt khoảng trắng đầu cuối, giới hạn 24 ký tự và có thể ghi tên khi chưa mở khóa thú cưng. `null` là hồ sơ chưa từng đổi tên trên server, chuỗi rỗng là tên mặc định **Thú cưng**. Đọc trạng thái và khôi phục đều trả về tên. Tùy chọn ẩn và vị trí kéo thả thuộc thiết bị.
- Ngày streak lấy theo `Family.settings.timeZone` hoặc mặc định `Asia/Ho_Chi_Minh`. Mỗi Bé có một ngày hợp lệ khi bất kỳ nhiệm vụ nào nộp trong ngày được duyệt. Mốc mở giai đoạn là 3, 30 và 101. Giai đoạn được suy ra từ kỷ lục có lưu trong DB.
- Nhận bài nộp mới làm mới đồng hồ hoạt động trước khi cộng ngày streak. Từ 24 giờ, Bông đóng băng. Từ 72 giờ, Bông rời giao diện. Trạng thái rời đi được giữ khi có bài nộp mới; chỉ thao tác khôi phục mới xóa trạng thái này.
- Nộp, duyệt và khôi phục tuần tự hóa theo khóa dòng PostgreSQL của từng Bé. Khôi phục dùng tối đa 3 lượt mỗi tháng địa phương và đặt lại đồng hồ hoạt động. Khôi phục không tạo bản ghi ngày streak.
- Migration thêm cột có thể rỗng và hai bảng riêng. Có thể quay lại phiên bản app cũ và giữ nguyên dữ liệu bổ sung. Xóa các bảng khi rollback schema sẽ mất kỷ lục, lịch sử ngày và lượt khôi phục; cần sao lưu nếu muốn giữ chúng.
- Migration `20261130130000_pet_streak_name` chỉ thêm cột tên có thể rỗng. Có thể quay lại backend và app cũ mà vẫn giữ cột. Sao lưu tên trước khi xóa cột nếu cần rollback schema.
