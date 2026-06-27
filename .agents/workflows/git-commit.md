# WORKFLOW: QUY TRÌNH QUẢN LÝ MÃ NGUỒN BACKEND (GIT COMMIT & PR)

Để giữ cho lịch sử mã nguồn của hệ thống Backend Microservices luôn sạch sẽ, dễ bảo trì và dò lỗi, AI và Lập trình viên phải tuân thủ chuẩn Conventional Commits.

## 1. Cấu trúc Commit Message

Bắt buộc dùng định dạng: `<type>(<scope>): <mô tả tiếng Anh/Việt>`

### Các `type` hợp lệ:

- `feat`: Thêm tính năng/API mới (Ví dụ: `feat(api): Thêm API nhận diện ảnh YOLO`).
- `fix`: Sửa lỗi (Ví dụ: `fix(ledger): Sửa lỗi trừ sai số sao khi mua vật phẩm`).
- `refactor`: Tái cấu trúc code nhưng không đổi logic (Ví dụ: `refactor(auth): Áp dụng Dependency Injection cho AuthGuard`).
- `chore`: Cập nhật cấu hình, Docker, thư viện (Ví dụ: `chore(docker): Cập nhật version PostgreSQL lên 16`).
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
