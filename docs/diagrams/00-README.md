# HỆ THỐNG SƠ ĐỒ CHUẨN PLANTUML (PLANTUML DIAGRAMS)

Thư mục này sinh ra để chứa các mã nguồn vẽ sơ đồ chuẩn học thuật 100% bằng ngôn ngữ **PlantUML** (`.puml`). 

Khác với thư mục `docs/` chứa mã Mermaid (được nhúng thẳng vào file Markdown để xem nhanh trên GitHub), các file `.puml` ở đây được dùng chuyên biệt để xuất (export) ra ảnh chất lượng cực cao (PNG/SVG) dán vào **Tài liệu Khóa luận (Thesis/Word)**.

## 1. Cấu trúc thư mục
Mỗi Usecase (Tính năng cụ thể) phải có một thư mục riêng biệt đặt tên theo định dạng `UC_<Tên_Usecase>`. Bắt buộc phân tách từng Usecase để dễ dàng quản lý sơ đồ. Ngoại lệ duy nhất là thư mục `system-overview`. Ví dụ:
```
docs/diagrams/
├── system-overview/
│   ├── overall_usecase.puml
│   ├── overall_class_diagram.puml
│   └── overall_database_erd.puml
├── UC_BuyReward/
│   ├── activity_diagram.puml
│   ├── class_diagram.puml
│   └── sequence_diagram.puml
├── UC_Badge/
│   ├── activity_diagram.puml
│   └── class_diagram.puml
```

## 2. Cách xem và xuất ảnh (How to view/export)
- Cài đặt Extension **PlantUML** trên VSCode (Bởi Jebbs).
- Mở file `.puml` bất kỳ, bấm `Alt + D` (hoặc `Option + D` trên Mac) để Preview.
- Để xuất ảnh: Bấm `Ctrl + Shift + P` -> Gõ `PlantUML: Export Current Diagram` -> Chọn định dạng `png` hoặc `svg`.

## 3. Tiêu chuẩn bắt buộc (Dành cho AI)
Mọi file `.puml` trong này phải tuân thủ nghiêm ngặt chuẩn kiến trúc theo file quy định tại `.agents/rules/plantuml-diagram-standards.md`.
