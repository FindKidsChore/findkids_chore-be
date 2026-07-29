# 🤖 AI Assistant Entrypoint

Welcome to the **FindKids Chore Backend (BE)** workspace!

This is a Turborepo Monorepo containing Microservices:

- `apps/nestjs-core` (Node.js - API, Socket.io, & Ledger)
- `apps/fastapi-ai` (Python - YOLO & NLP)

## 📌 Bắt Buộc (Critical Instructions for AI)

Trước khi viết hoặc sửa đổi bất cứ dòng code nào trong dự án này, AI **BẮT BUỘC** phải đọc và tuân thủ các tài liệu chỉ dẫn nằm trong thư mục `.agents/`:

1. **[Kỹ năng Cốt lõi - BẮT BUỘC ĐỌC](file://./.agents/skills/FINDKIDS_BE_SKILL.md)**
   Tài liệu cực kỳ quan trọng về thiết lập Microservices (gRPC), Đa cơ sở dữ liệu (Prisma, Mongoose) và Background Jobs (BullMQ).
2. **Quy tắc Lập Trình & API**: Xem các file trong thư mục `file://./.agents/rules/` (bao gồm `coding-standards.md`, `api-standards.md`, `env-standards.md`).
3. **Quy tắc Kiểm thử**: Xem `file://./.agents/rules/testing-standards.md`.
4. **Quy trình Phát triển (AI Workflow)**: ĐỌC KỸ `file://./.agents/workflows/ai-development-workflow.md` về quy trình lập kế hoạch và chuyển nhánh trước khi code.
5. **Quy trình Code & Sửa Lỗi (Workflows & Troubleshooting)**: Xem các file trong `file://./.agents/workflows/` (NestJS Test, K6 Load Test). **ĐẶC BIỆT CHÚ Ý** đọc `file://./.agents/workflows/monorepo-management.md` khi sửa code trong thư mục packages và đọc `file://./.agents/workflows/troubleshooting-guidelines.md` khi gặp lỗi Prisma/Terminal.
6. **Quy tắc & Quy trình Mã nguồn (Git Flow & Commit)**: Bắt buộc tuân thủ `file://./.agents/rules/git-standards.md` và thực hiện theo `file://./.agents/workflows/git-commit.md`.
7. **Quy tắc API & Tài liệu (Swagger, Zod)**: Đọc các file SKILL trong thư mục `file://./.agents/skills/api-and-interface-design/` và `file://./.agents/skills/swagger-documentation/` khi viết APIs.

Tuyệt đối tuân thủ **Polyglot Persistence** (chia để trị CSDL) và không code theo kiến trúc Monolithic. Mọi thiết kế phải dựa vào `.agents/`.

---

## 🚀 Strict Workflow Enforcement (Bắt buộc tuân thủ Quy trình)

Mỗi khi nhận yêu cầu phát triển tính năng mới hoặc sửa lỗi, AI **BẮT BUỘC** phải tuân thủ nghiêm ngặt file `.agents/workflows/ai-development-workflow.md`.
Để đảm bảo không bỏ sót yêu cầu, AI **BẮT BUỘC** phải:

1. Ngay lập tức tạo hoặc cập nhật file Artifact `task.md` chứa một Checklist 6 bước tương ứng với file quy trình (Lên kế hoạch, Nhánh Git, Thực thi code, Cập nhật tài liệu, Tổng kết thuyết trình, Commit).
2. Khi tới **Bước 3 (Thực thi code)**, AI BẮT BUỘC phải cẩn thận với các Script sửa file hàng loạt. Luôn có bước **Hậu kiểm (Post-validation)** để đảm bảo script không bỏ sót các trường hợp ngoại lệ.
3. Khi tới **Bước 4 (Cập nhật tài liệu)**, AI BẮT BUỘC phải tạo một thư mục riêng cho Usecase tại `docs/03-Thiet_Ke_Tinh_Nang/UC_<Tên_Usecase>/` (ví dụ: `docs/03-Thiet_Ke_Tinh_Nang/UC_BuyReward/`) và sinh ra đủ 3 file sơ đồ chuẩn học thuật: `activity_diagram.puml`, `sequence_diagram.puml`, `class_diagram.puml` nếu áp dụng.
4. Khi tới **Bước 4**, AI BẮT BUỘC phải update các file sơ đồ tổng thể trong `docs/02-Kien_Truc_He_Thong/`.
5. Khi tới **Bước 4**, AI BẮT BUỘC phải tạo thêm file Code Flow tại `docs/03-Thiet_Ke_Tinh_Nang/UC_<Tên_Usecase>/code_flow.md` (nằm chung thư mục với sơ đồ) và tuân thủ tuyệt đối việc dùng đường dẫn tương đối (Relative path) trỏ đến dòng mã nguồn, **đồng thời phải liệt kê và giải thích các thư viện NPM được sử dụng**.
6. Khi tới **Bước 4**, nếu tạo/xóa/gộp file trong một thư mục, AI **BẮT BUỘC** phải cập nhật lại file `README.md` hoặc Mục lục của thư mục đó.
7. Không bao giờ được báo cáo hoàn thành công việc nếu checklist trong `task.md` chưa được đánh dấu `[x]` đầy đủ.
