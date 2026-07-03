# TIÊU CHUẨN THIẾT KẾ SƠ ĐỒ CHO TÍNH NĂNG (FEATURE DIAGRAMS)

Mỗi khi hoàn thành code một tính năng (feature) mới, AI **BẮT BUỘC** phải tuân thủ nghiêm ngặt quy trình sinh sơ đồ tài liệu học thuật vào thư mục `docs/03-Thiet_Ke_Tinh_Nang/UC_<Tên_Usecase>/`.

## 1. Thành phần bắt buộc

Tính năng nào cũng phải sinh ra một thư mục con riêng biệt (đặt tên theo tính năng) và chứa đúng 3 file mã nguồn PlantUML (`.puml`):

- `activity_diagram.puml`
- `sequence_diagram.puml`
- `class_diagram.puml`

## 2. Ghi chú liên kết Usecase (Traceability)

Để đảm bảo tính logic xuyên suốt từ tài liệu Phân tích yêu cầu (Usecase) đến khâu Thiết kế, trong TẤT CẢ các file PlantUML trên, AI **BẮT BUỘC** phải gắn thêm thẻ `title` và `header` ghi rõ sơ đồ này phục vụ cho **Usecase** (Ca sử dụng) cụ thể nào.

**Cú pháp ví dụ:**

```plantuml
@startuml
title Sơ đồ Tuần tự (Sequence Diagram)
header Tham chiếu Usecase: Đổi sao lấy phần thưởng (UC_BuyReward)
...
@enduml
```

## 3. Tiêu chuẩn Nội dung Chi tiết

- **Sơ đồ Lớp (Class Diagram)**: Chỉ trích xuất các Class/Model liên quan trực tiếp đến tính năng đó. **BẮT BUỘC** phải mô tả cực kỳ chi tiết các trường thuộc tính, kiểu dữ liệu, phương thức. **BẮT BUỘC** phải chỉ rõ bản chất các mối quan hệ (như 1-n, 1-1, Composition, Inheritance, Association, Aggregation).
- Toàn bộ cú pháp và ký hiệu **BẮT BUỘC** tuân thủ tuyệt đối chuẩn học thuật tại file `plantuml-diagram-standards.md`.
