# HỆ THỐNG TÀI LIỆU DỰ ÁN FINDKIDS CHORE (DOCUMENTATION)

Chào mừng bạn đến với Kho tài liệu (Documentation Repository) của dự án **FINDKIDS CHORE Backend**.

Hệ thống tài liệu này được thiết kế và quy hoạch một cách chuẩn mực, bài bản theo tiêu chuẩn của các dự án Enterprise. Nó không chỉ phục vụ cho việc phát triển phần mềm (Development) mà còn được thiết kế tối ưu hóa cho mục đích **Nghiên cứu Khoa học (NCKH)** và viết **Khóa luận Tốt nghiệp**.

## 📂 Sơ đồ Cấu trúc Thư mục

Dưới đây là bản đồ hướng dẫn sử dụng các thư mục trong `docs/`. Hãy truy cập vào từng thư mục tương ứng với mục đích của bạn:

### 1. Dành cho Nghiên cứu & Khóa luận

- **[`/diagrams`](./diagrams/) (Sơ đồ Học thuật):** Kho chứa mã nguồn PlantUML (`.puml`) chuyên biệt để vẽ các sơ đồ hệ thống (Use Case, Class, Activity, ERD) với chất lượng cao nhất, chuẩn bị sẵn sàng để copy ảnh dán vào tài liệu Word/PDF Khóa luận.
- **[`/code-flows`](./code-flows/) (Luồng Mã nguồn):** Kho lưu trữ các tài liệu "hỏi - đáp" hướng dẫn truy vết luồng chạy của code (Traceability). Vô cùng hữu ích để sinh viên ôn tập và bảo vệ Khóa luận trước những câu hỏi truy vấn mã nguồn từ Hội đồng.
  - [Gamification & Ledger Flow](./code-flows/gamification-ledger-flow.md): Nghiệp vụ cộng/trừ sao, cấp huy hiệu, giao dịch Transaction ACID.
  - [Events & Socket.io Flow](./code-flows/events-socket-flow.md): Kênh truyền thông thời gian thực cho Push Notification và App Sync.
  - [Analytics & BullMQ Flow](./code-flows/analytics-bullmq-flow.md): Background Job tính toán Report hàng tuần/tháng.
  - [Phase 3 Optimization Flow](./code-flows/phase3-optimization-flow.md): Tối ưu hóa API duyệt việc nhà, phần thưởng, Live tracking và Chat.
- **[`/algorithms-and-mechanisms`](./algorithms-and-mechanisms/) (Thuật toán & Cơ chế):** Nơi giải thích _TẠI SAO_ chúng ta lại code như vậy. Phân tích sâu về các giải thuật chống Double-Spending, cơ chế State Lifecycle, Cronjob Just-in-time, và cấu trúc ACID Transaction. Dùng làm tư liệu cho chương _Phân tích & Thiết kế Giải pháp_.
- **[`/concepts`](./concepts/) (Cơ sở Lý thuyết):** Nơi giải thích _NÓ LÀ GÌ_. Các bài viết về lý thuyết công nghệ lõi như gRPC, BullMQ, Firebase FCM, YOLOv8. Dùng làm tư liệu cho chương _Cơ sở Lý thuyết_.
- **[`/architecture`](./architecture/) (Kiến trúc Hệ thống):** Chứa các bản vẽ kiến trúc cấp cao (High-level Design), C4 Models, chiến lược tối ưu chi phí (Cost Optimization) và kế hoạch bảo mật CSDL.
- **[`/research-papers`](./research-papers/) (Tài liệu NCKH):** Kho lưu trữ các bài báo khoa học (Papers), báo cáo nghiên cứu về Tâm lý học Trò chơi (Gamification Psychology) và Trí tuệ nhân tạo (Computer Vision) dùng làm _Tổng quan tài liệu (Literature Review)_.

### 2. Dành cho Quản lý Dự án & Phát triển (Dev Team)

- **[`/api-specs`](./api-specs/) (Đặc tả API):** Nơi lưu trữ bộ Postman Collection, Swagger/OpenAPI Spec, và các file gRPC `.proto`. Cực kỳ quan trọng để Frontend/Mobile Team biết cách gọi API.
- **[`/plans`](./plans/) (Bản thiết kế tính năng):** Toàn bộ các bản thiết kế luồng Database (PostgreSQL & MongoDB Schemas) và lộ trình triển khai tính năng (Todo Lists) trong quá trình code.
- **[`/onboarding`](./onboarding/) (Tài liệu Đào tạo):** Bộ tài liệu cầm tay chỉ việc dành cho lập trình viên mới gia nhập dự án. Bao gồm quy trình Git Flow, Coding Convention, và luồng chạy thực tế của dự án.
- **[`/presentations`](./presentations/) (Kịch bản Thuyết trình):** Các kịch bản có sẵn (Pitching scripts) được văn bản hóa theo chuẩn _Vấn đề - Giải pháp - Điểm nhấn Công nghệ_, sẵn sàng để copy/paste vào Slide bảo vệ trước Hội đồng.

## 📌 Quy tắc Đóng góp (Contribution Rules)

- **Tính toàn vẹn:** Không được phép xóa hoặc ghi đè các tài liệu lịch sử. Nếu có thay đổi kiến trúc, hãy tạo phiên bản mới (Ví dụ: `v2-xxx.md`) hoặc cập nhật thêm ở phần dưới của file cũ.
- **Sử dụng Markdown:** Mọi tài liệu phải được viết bằng định dạng Markdown (`.md`), sử dụng Mermaid Diagram cho các sơ đồ luồng (Sequence/Flowchart) để đảm bảo hiển thị đồng nhất trên GitHub/GitLab.

---

_“Good code is its own best documentation. As you're about to add a comment, ask yourself, 'How can I improve the code so that this comment isn't needed?' But architecture and decisions... those must be written down.”_
