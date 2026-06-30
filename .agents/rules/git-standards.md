---
trigger: always_on
---

# 🐙 Quy Tắc Quản Lý Mã Nguồn (Git Standards & Flow)

Tài liệu này quy định cách AI (và lập trình viên) thao tác với Git trong dự án Backend.

## 1. Luồng Nhánh (Git Flow Branching Model)

Tuyệt đối tuân thủ luồng phân nhánh sau:
`feature/*` ➔ `develop` ➔ `release/*` ➔ `main`

- **`main`**: Nhánh Production (Live API). KHÔNG BAO GIỜ commit trực tiếp vào nhánh này.
- **`release/*`**: Nhánh chuẩn bị đẩy lên Live. (Ví dụ: `release/v1.0.0`).
- **`develop`**: Nhánh tích hợp (Staging/Test). Nơi gom các tính năng lại để test chung.
- **`feature/*`**: Nhánh tạo ra từ `develop` để code tính năng mới (Ví dụ: `feature/socket-chat`).
- **`bugfix/*`**: Sửa lỗi trên nhánh `develop`.
- **`hotfix/*`**: Sửa lỗi khẩn cấp, rẽ nhánh từ `main`.

## 2. Tiêu Chuẩn Viết Commit (Conventional Commits)

AI **BẮT BUỘC** phải viết Commit Message bằng **Tiếng Anh (English)** theo cấu trúc Conventional Commits.

**Cấu trúc:** `<type>(<scope>): <subject>`

**Các `<type>` được phép dùng:**

- `feat`: Tính năng API mới (New feature)
- `fix`: Sửa lỗi Logic, sửa lỗi API (Bug fix)
- `chore`: Cấu hình hệ thống, Docker, thư viện lặt vặt
- `refactor`: Tối ưu hóa code (VD: chuyển sang BullMQ, viết lại logic gRPC)
- `docs`: Cập nhật tài liệu (Swagger, AGENTS.md, README)
- `style`: Format lại code (Prettier, Eslint)
- `test`: Thêm Unit Test / K6 Load Test

**Ví dụ Commit Chuẩn:**

- `feat(auth): implement otp email verification`
- `fix(grpc): resolve timeout issue with yolo ai`
- `refactor(ledger): apply prisma transaction for stars`

## 3. Tiêu Chuẩn Khi Gộp Nhánh (Merge / Pull Request)

Khi thực hiện gộp nhánh (Merge PR) trên Github hoặc thông qua Git CLI, AI và Lập trình viên **BẮT BUỘC** phải tuân thủ quy tắc sau để giữ gìn lịch sử Git không bị rác và dễ dàng tra cứu (Traceability):

- **Commit Message (Tiêu đề):** BẮT BUỘC giữ nguyên tiêu đề tự động của hệ thống hoặc tiêu đề Pull Request. (Ví dụ: `Merge pull request #1 from FindKidsChoreSpace/feature/database-schema`). Tuyệt đối không được xóa hoặc sửa đổi tiêu đề này thành các nội dung khó hiểu.
- **Extended Description (Mô tả mở rộng):** BẮT BUỘC phải điền rõ nội dung của nhánh vừa gộp vào phần mô tả. Nội dung này **BẮT BUỘC PHẢI VIẾT BẰNG TIẾNG ANH (ENGLISH)**. (Ví dụ: `Feature/database schema: Initialize User, Family, Chore database schemas. Apply Zod validation and ConfigModule.`). Điều này giúp người review code và CI/CD nhận diện được toàn bộ nội dung của cụm Commit vừa được gộp theo chuẩn quốc tế.
