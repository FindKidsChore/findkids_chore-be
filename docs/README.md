# HỆ THỐNG TÀI LIỆU DỰ ÁN FINDKIDS CHORE (DOCUMENTATION)

Chào mừng bạn đến với Kho tài liệu (Documentation Repository) của dự án **FINDKIDS CHORE Backend**.

Hệ thống tài liệu này được thiết kế và quy hoạch một cách chuẩn mực, bài bản theo tiêu chuẩn của các dự án Enterprise. Nó không chỉ phục vụ cho việc phát triển phần mềm (Development) mà còn được thiết kế tối ưu hóa cho mục đích **Nghiên cứu Khoa học (NCKH)** và viết **Khóa luận Tốt nghiệp**.

## 📂 Sơ đồ Cấu trúc Thư mục

Dưới đây là bản đồ hướng dẫn sử dụng các thư mục trong `docs/`. Hãy truy cập vào từng thư mục tương ứng với mục đích của bạn:

### 1. Dành cho Nghiên cứu & Khóa luận

- **[`/01-Co_So_Ly_Thuyet`](./01-Co_So_Ly_Thuyet/) (Cơ sở Lý thuyết):** Nơi giải thích lý thuyết công nghệ lõi như Microservices, gRPC, BullMQ, Redis, Polyglot Persistence... dùng làm tư liệu cho chương _Cơ sở Lý thuyết_.
- **[`/02-Kien_Truc_He_Thong`](./02-Kien_Truc_He_Thong/) (Kiến trúc Hệ thống):** Chứa các bản vẽ kiến trúc cấp cao, sơ đồ ERD Database (Postgres & MongoDB), Class diagram tổng thể, Usecase tổng thể, kế hoạch bảo mật và tối ưu chi phí.
- **[`/03-Thiet_Ke_Tinh_Nang`](./03-Thiet_Ke_Tinh_Nang/) (Thiết kế Tính năng & Usecases):** Bộ thư mục chi tiết cho từng nghiệp vụ (như `UC_Login`, `UC_ChoreAdd`, `UC_ChoreApprove`, `UC_ChoreUpdate`, `UC_AiScoring`,...). Mỗi Usecase chứa đủ 3 sơ đồ chuẩn học thuật PlantUML (`activity_diagram.puml`, `sequence_diagram.puml`, `class_diagram.puml`) và file `code_flow.md` truy vết luồng code theo từng dòng.
- **[`/04-Bao_Cao_Chuyen_Sau`](./04-Bao_Cao_Chuyen_Sau/) (Báo cáo Chuyên sâu):** Phân tích các giải pháp kỹ thuật nâng cao (xử lý ngoại lệ toàn cục, Realtime Socket.io events, i18n,...).
- **[`/05-Trien_Khai_Van_Hanh`](./05-Trien_Khai_Van_Hanh/) (Triển khai & Vận hành):** Tài liệu cấu hình Docker, CI/CD, DevOps trên các môi trường.

### 2. Dành cho Quản lý Dự án & Phát triển (Dev Team)

- **Nghiệp vụ đang chạy** gồm [giao nhiệm vụ](./03-Thiet_Ke_Tinh_Nang/UC_ChoreAdd/code_flow.md), [duyệt và xác nhận hoàn thành](./03-Thiet_Ke_Tinh_Nang/UC_ChoreApprove/code_flow.md), [thống kê từng bé](./03-Thiet_Ke_Tinh_Nang/UC_Analytics/code_flow.md) và [lịch sử sao](./03-Thiet_Ke_Tinh_Nang/UC_Ledger_Management/code_flow.md).
- **[`/api-specs`](./api-specs/) (Đặc tả API):** Nơi lưu trữ Swagger/OpenAPI Spec, Postman Collection và các file gRPC `.proto`.
- **[`/archive`](./archive/) (Lưu trữ):** Các tài liệu thiết kế hoặc kế hoạch cũ được lưu trữ lại để phục vụ tra cứu lịch sử mà không làm rác thư mục chính.

## 📌 Quy tắc Đóng góp (Contribution Rules)

- **Tính toàn vẹn:** Không được phép xóa hoặc ghi đè các tài liệu lịch sử. Nếu có thay đổi kiến trúc, hãy tạo phiên bản mới (Ví dụ: `v2-xxx.md`) hoặc cập nhật thêm ở phần dưới của file cũ.
- **Sử dụng Markdown:** Mọi tài liệu phải được viết bằng định dạng Markdown (`.md`), sử dụng Mermaid Diagram cho các sơ đồ luồng (Sequence/Flowchart) để đảm bảo hiển thị đồng nhất trên GitHub/GitLab.

---

_“Good code is its own best documentation. As you're about to add a comment, ask yourself, 'How can I improve the code so that this comment isn't needed?' But architecture and decisions... those must be written down.”_
