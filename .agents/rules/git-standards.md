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
