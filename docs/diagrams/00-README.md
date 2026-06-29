# HỆ THỐNG SƠ ĐỒ CHUẨN PLANTUML (PLANTUML DIAGRAMS)

Thư mục này sinh ra để chứa các mã nguồn vẽ sơ đồ chuẩn học thuật 100% bằng ngôn ngữ **PlantUML** (`.puml`). 

Khác với thư mục `docs/` chứa mã Mermaid (được nhúng thẳng vào file Markdown để xem nhanh trên GitHub), các file `.puml` ở đây được dùng chuyên biệt để xuất (export) ra ảnh chất lượng cực cao (PNG/SVG) dán vào **Tài liệu Khóa luận (Thesis/Word)**.

## 1. Cấu trúc thư mục
Mỗi tính năng lõi (Core Feature) phải có một thư mục riêng biệt. Ví dụ:
```
docs/diagrams/
├── system-overview/
│   ├── overall_usecase.puml
│   ├── overall_class_diagram.puml
│   └── overall_database_erd.puml
├── auth/
│   ├── auth_sequence.puml
│   └── auth_activity.puml
├── chore/
│   ├── create_chore_sequence.puml
│   └── cronjob_activity.puml
```

## 2. Cách xem và xuất ảnh (How to view/export)
- Cài đặt Extension **PlantUML** trên VSCode (Bởi Jebbs).
- Mở file `.puml` bất kỳ, bấm `Alt + D` (hoặc `Option + D` trên Mac) để Preview.
- Để xuất ảnh: Bấm `Ctrl + Shift + P` -> Gõ `PlantUML: Export Current Diagram` -> Chọn định dạng `png` hoặc `svg`.

## 3. Tiêu chuẩn bắt buộc (Dành cho AI)
Mọi file `.puml` trong này phải tuân thủ nghiêm ngặt chuẩn kiến trúc theo file quy định tại `.agents/rules/plantuml-diagram-standards.md`.
