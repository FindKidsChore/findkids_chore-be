# Thesis Documentation

Tài liệu và sơ đồ phục vụ khóa luận phải chính xác với code, nhưng không bắt buộc tạo ba sơ đồ và một `code_flow.md` cho mọi bugfix/refactor nhỏ.

## Khi cần cập nhật

- Tính năng/use case mới có giá trị trình bày trước hội đồng.
- Thay đổi kiến trúc, database, transaction, queue, realtime, call hoặc AI flow làm tài liệu hiện tại sai.
- Người dùng yêu cầu tài liệu khóa luận cụ thể.

## Vị trí và nội dung

- Đặt trong `docs/03-Thiet_Ke_Tinh_Nang/UC_<Tên_Usecase>/` khi use case tương ứng đã tồn tại hoặc được bổ sung có chủ đích.
- `code_flow.md` mô tả entry point, controller/service, persistence/external dependency, error path và kỹ thuật đáng giải thích.
- Chỉ liệt kê package thực sự xuất hiện trong luồng. Liên kết code dùng đường dẫn tương đối; line anchor có thể dùng khi tài liệu cần snapshot chính xác nhưng phải cập nhật khi code dịch chuyển.
- Chọn activity, sequence hoặc class diagram theo điều cần truyền đạt; không tạo sơ đồ không có giá trị chỉ để đủ số lượng.
- Nếu dùng Mermaid/PlantUML, tuân theo file chuẩn tương ứng trong thư mục này và kiểm tra render.
