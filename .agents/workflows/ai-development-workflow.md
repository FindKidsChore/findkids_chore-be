---
description: 
---

# WORKFLOW: QUY TRÌNH PHÁT TRIỂN TÍNH NĂNG MỚI DÀNH CHO AI (AI DEVELOPMENT WORKFLOW)

Để đảm bảo tính tổ chức, tránh sai sót và quản lý mã nguồn chặt chẽ, AI **BẮT BUỘC** phải tuân thủ quy trình sau mỗi khi nhận yêu cầu code một tính năng (feature) hoặc sửa lỗi (bug/fix) mới:

## 1. Đọc Bối Cảnh và Lập Kế Hoạch (Context & Planning)

- Đối với các tính năng hoặc module đã từng được phát triển trước đó, AI **BẮT BUỘC** phải tìm và đọc kỹ file `context.md` của module đó để hiểu rõ kiến trúc và logic hiện tại trước khi suy nghĩ phương án.
- Sau khi nắm rõ bối cảnh, AI **BẮT BUỘC** phải phân tích yêu cầu của User và tạo một **Bản Kế Hoạch Triển Khai (Implementation Plan)** chi tiết.
- Trình bày kế hoạch này và đợi User xem xét. AI **KHÔNG ĐƯỢC PHÉP** tự ý viết code, sửa file hay thực thi lệnh khi kế hoạch chưa được User chốt (approve).

## 2. Tạo và Chuyển Nhánh (Git Branching)

- **Chỉ sau khi User đã chốt bản kế hoạch**, AI mới được tiến hành bước tiếp theo.
- Trước khi thực hiện viết hoặc sửa bất kỳ dòng code nào, AI **BẮT BUỘC** phải tạo và chuyển sang một nhánh Git mới tương ứng với tính năng/lỗi đó.
- Tên nhánh phải tuân thủ quy tắc quy định tại file `git-standards.md` (Ví dụ: `git checkout -b feature/auth-login` hoặc `git checkout -b bugfix/fix-jwt-error`).

## 3. Thực Thi Code (Execution)

- Sau khi đã chắc chắn đang ở đúng nhánh (branch) mới tạo và có kế hoạch đã được duyệt, AI mới chính thức bắt đầu thực thi việc sinh code, sửa file và áp dụng các thay đổi vào hệ thống.
- **Kiểm tra Hậu kiểm (Post-validation) với Script:** Nếu AI sử dụng các đoạn Script tự động để sửa đổi file hàng loạt (Mass Edit/Regex), AI **BẮT BUỘC** phải kiểm tra kỹ các trường hợp ngoại lệ (Edge cases) hoặc dùng công cụ View File kiểm tra ngẫu nhiên để đảm bảo script không bỏ sót. Tuyệt đối không tự tin 100% vào Script.
- **Kiểm tra Kỹ năng (Skill Checks):** Trước khi bắt tay vào viết code, AI **BẮT BUỘC** phải rà soát qua thư mục `.agents/skills/` (Ví dụ: `swagger-documentation`) để xem dự án có yêu cầu bắt buộc nào về mặt kỹ thuật không. AI phải áp dụng chính xác các thư viện, decorator và kiến trúc đã được quy định trong các file SKILL này.
- **Quy tắc Comment Code:** Trong quá trình viết code, AI **BẮT BUỘC** phải thêm các comment (chú thích) rõ ràng cho các dòng code xử lý logic phức tạp, đồng thời phải viết comment chuẩn (như JSDoc/Docstring) để giải thích chi tiết mục đích và chức năng của các hàm. Điều này đảm bảo User hoặc các AI khác khi đọc lại code sau này sẽ hiểu ngay lập tức.

## 4. Cập Nhật Kho Tài Liệu Học Thuật & Bối Cảnh (Documentation Updates)

- Ngay sau khi hoàn thành code, AI **BẮT BUỘC** phải cập nhật lại file `context.md` của module vừa xử lý để bảo toàn "bộ não" kỹ thuật cho các lần làm việc sau (tham khảo `feature-context.md`).
- **Cập nhật Mục lục (README/Index):** BẤT CỨ KHI NÀO AI thêm mới, xóa bỏ, hoặc gộp (merge) các file trong một thư mục (đặc biệt là `docs/`), AI **BẮT BUỘC** phải rà soát và cập nhật file `README.md` hoặc file Mục lục của thư mục đó (nếu có) để đảm bảo đồng bộ.
- Đặc biệt chú ý hệ thống thư mục `docs/`. Vì dự án phục vụ cho việc học tập, nghiên cứu khoa học và bảo vệ Khóa luận, AI **BẮT BUỘC** phải rà soát và tự động sinh thêm/cập nhật tài liệu vào các thư mục sau (nếu tính năng có liên quan):
  - **LƯU Ý VỀ MERMAID:** Mọi sơ đồ sinh ra trong các file Markdown (`.md`) thuộc thư mục `docs/` **BẮT BUỘC** phải tuân thủ quy tắc tại `rules/mermaid-diagram-standards.md`.
  - **`docs/03-Thiet_Ke_Tinh_Nang/UC_<Tên_Usecase>/`**: [QUAN TRỌNG TỐI CAO] AI **BẮT BUỘC** phải đọc và tuân thủ tuyệt đối bộ luật tại `rules/feature-diagram-standards.md` để sinh ra bộ 3 sơ đồ PlantUML (Activity, Sequence, Class) vào thư mục riêng biệt, trong đó bắt buộc phải có thẻ Header ghi chú tính năng tham chiếu tới Usecase nào.
  - **`docs/03-Thiet_Ke_Tinh_Nang/`**: [QUAN TRỌNG] AI **BẮT BUỘC** phải tuân thủ luật tại `rules/code-flow-documentation-standards.md` để sinh ra tài liệu giải thích luồng code (Code Flow) phục vụ ôn tập, trong đó BẮT BUỘC phải có siêu liên kết tương đối (Relative Path) trỏ trực tiếp đến số dòng code.
  - **`docs/02-Kien_Truc_He_Thong/`**: [QUAN TRỌNG] Nếu tính năng mới sinh ra thêm Actor mới, Use Case mới, hoặc Table/Model mới, AI **BẮT BUỘC** phải mò vào thư mục này để nối thêm/sửa đổi các file sơ đồ tổng quan của toàn bộ hệ thống (`overall_usecase.puml`, `overall_class_diagram.puml`, `overall_database_erd.puml`) để đảm bảo tính nhất quán của hệ thống tài liệu.
  - `docs/03-Thiet_Ke_Tinh_Nang/`: Viết tài liệu giải thích các quyết định thiết kế kiến trúc, thuật toán lõi, hoặc cách giải quyết vấn đề khó (ví dụ: gRPC vs REST, Race Condition, Cronjob Pattern).
  - `docs/02-Kien_Truc_He_Thong/`: Nếu có cập nhật về cấu trúc CSDL (thêm/sửa bảng) hoặc mô hình mạng lưới, phải cập nhật file ERD/Topology tại đây.
  - `docs/api-specs/`: Nếu có REST API hoặc gRPC Contract mới, phải cập nhật tài liệu đặc tả tương ứng.
  - `docs/01-Co_So_Ly_Thuyet/`: Nếu dùng công nghệ/thư viện mới, sinh file giải thích lý thuyết (tuân thủ `concept-documentation.md`).

## 5. Tổng Kết và Thuyết Trình (Feature Presentation)

- Cuối cùng, AI **BẮT BUỘC** phải thực thi quy trình tại file `feature-presentation.md` để tạo báo cáo tổng kết và kịch bản thuyết trình bảo vệ trước hội đồng (lưu vào `docs/04-Bao_Cao_Chuyen_Sau/`).

## 6. Quy Tắc Chặt Chẽ Về Lưu Trữ (Commit & Push)

- AI **TUYỆT ĐỐI KHÔNG ĐƯỢC TỰ ĐỘNG** thực hiện lệnh `git commit` hay `git push` sau khi code xong.
- Các lệnh lưu lịch sử mã nguồn (commit/push) chỉ được phép thực thi **KHI VÀ CHỈ KHI** User có yêu cầu rõ ràng. Mặc định AI chỉ được viết code và dừng lại chờ User đánh giá.

## 7. Quy trình Đóng Phiên Làm Việc (Session Wrap-up)

- BẤT CỨ KHI NÀO User thông báo đi vắng, đi ngủ, hoặc sử dụng từ khóa **"Nghỉ ngơi"**, AI **BẮT BUỘC** phải chủ động tổng hợp toàn bộ các công việc (code, fix bug, docs, tối ưu hóa) đã làm được trong phiên đó và sinh ra một **Mẫu Task GitHub (GitHub Issue/Task Markdown)**.
- Mẫu này phải chứa đầy đủ: Tiêu đề, Story Points, Sprint (đã được cài đặt 2 tuần, bắt đầu từ 20/6/2026), Status (Done), Start date, Target date, Mô tả chi tiết, Danh sách công việc (Checklist), và Tiêu chí nghiệm thu (Acceptance Criteria).
- Mục đích là để User có sẵn nội dung chuẩn mực dán ngay lên Project/Kanban Board để báo cáo tiến độ.
