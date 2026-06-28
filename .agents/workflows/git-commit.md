# WORKFLOW: QUY TRÌNH QUẢN LÝ MÃ NGUỒN BACKEND (GIT COMMIT & PR)

Để giữ cho lịch sử mã nguồn của hệ thống Backend Microservices luôn sạch sẽ, dễ bảo trì và dò lỗi, AI và Lập trình viên phải tuân thủ chuẩn Conventional Commits.

**⚠️ QUAN TRỌNG: Workflow này BẮT BUỘC PHẢI TUÂN THỦ NGHIÊM NGẶT các quy tắc được định nghĩa trong file `../rules/git-standards.md` (bao gồm Git Flow, Tiêu chuẩn Commit bằng tiếng Anh, và Tiêu chuẩn Merge/PR). Bất cứ khi nào áp dụng quy trình này, AI và lập trình viên phải đọc và đối chiếu với `.agents/rules/git-standards.md`.**

## 1. Cấu trúc Commit Message

Bắt buộc dùng định dạng: `<type>(<scope>): <mô tả hoàn toàn bằng tiếng Anh và viết thường (lowercase)>`

### Các `type` hợp lệ:

- `feat`: Thêm tính năng/API mới (Ví dụ: `feat(api): add YOLO image recognition API`).
- `fix`: Sửa lỗi (Ví dụ: `fix(ledger): fix incorrect star deduction when buying items`).
- `refactor`: Tái cấu trúc code nhưng không đổi logic (Ví dụ: `refactor(auth): apply dependency injection for AuthGuard`).
- `chore`: Cập nhật cấu hình, Docker, thư viện (Ví dụ: `chore(docker): update PostgreSQL version to 16`).
- `test`: Viết Unit Test / E2E Test.
- `docs`: Cập nhật tài liệu API (Swagger).

### Cờ `<scope>` (Phạm vi):

Cần xác định rõ thay đổi đang thuộc Microservice nào:

- `(core)`: Thay đổi ở NestJS (API chính, Sổ cái, Tài khoản).
- `(ai)`: Thay đổi ở FastAPI (YOLO, NLP).
- `(media)`: Thay đổi ở máy chủ LiveKit (Gọi Video).
- `(database)`: Sửa đổi Prisma schema hoặc Mongoose models.

## 2. Quy trình Pull Request (PR)

- Tuyệt đối không Push code thẳng vào nhánh `main` hoặc `master`.
- Phải tạo nhánh tính năng theo cú pháp: `feat/ten-api` hoặc `fix/ten-loi-backend`.
- Trước khi tạo PR, bắt buộc chạy lệnh Test (`npm run test`) và Lint (`npm run lint`) để đảm bảo không gãy bất kỳ Unit Test nào của các logic giao dịch tài chính.
