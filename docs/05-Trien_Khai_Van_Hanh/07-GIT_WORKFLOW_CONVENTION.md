# 07. QUY TRÌNH GIT VÀ TIÊU CHUẨN CODE (GIT WORKFLOW & CONVENTIONS)

Để tránh xung đột (Conflict) code dẫn đến "cháy" server hoặc đánh nhau trong team, mọi thành viên BẮT BUỘC phải tuân thủ quy trình dưới đây.

## 1. Tiêu chuẩn Commit Message (Conventional Commits)

Tuyệt đối KHÔNG viết commit kiểu: `fix loi`, `update database`, `done task`.
Phải sử dụng chuẩn Tiếng Anh (hoặc quy ước rõ ràng) theo cấu trúc: `type(scope): subject`

Các Type cho phép:

- `feat`: Tính năng mới (VD: `feat(auth): add OTP verification flow`)
- `fix`: Sửa lỗi (VD: `fix(chore): resolve date timezone issue`)
- `refactor`: Tối ưu code, không thêm tính năng mới (VD: `refactor(database): optimize Prisma queries`)
- `docs`: Cập nhật tài liệu (VD: `docs: update setup guide`)
- `test`: Thêm/sửa Unit Test (VD: `test(auth): add jest cases for login`)
- `chore`: Cập nhật thư viện, config, linh tinh (VD: `chore: update dependencies`)

## 2. Quy trình Rẽ nhánh (Git Flow)

Mã nguồn chính nằm ở nhánh `main` (Luôn phải ở trạng thái sống và deploy được). Tuyệt đối KHÔNG đẩy code (Push) trực tiếp vào `main`.

**Các bước làm việc:**

1. **Kéo code mới nhất về:**
   `git checkout main` -> `git pull origin main`
2. **Tạo nhánh mới cho Tính năng/Bug của bạn:**
   Tên nhánh phải tuân thủ format: `feature/ten-tinh-nang` hoặc `bugfix/ten-loi`.
   `git checkout -b feature/chore-cronjob`
3. **Làm việc, Commit code thường xuyên:**
   `git add .` -> `git commit -m "feat(chore): implement cron module"`
4. **Đẩy nhánh lên Remote:**
   `git push origin feature/chore-cronjob`
5. **Tạo Pull Request (PR / MR):** Lên GitHub tạo PR yêu cầu gộp nhánh của bạn vào `main`.
6. **Code Review:** Chờ ít nhất 1 thành viên khác (hoặc Lead) đọc code của bạn và bấm `Approve`. Khi đó code mới được merge.

## 3. Tiêu chuẩn Code (Coding Standards)

- **TypeScript Strict Mode:** Không dùng `any` bừa bãi. Phải định nghĩa Interfaces, DTOs đầy đủ.
- **Linting & Formatting:** Luôn chạy `npm run lint` và `npm run format` (Prettier) trước khi commit để đảm bảo code đẹp đồng nhất. (Hệ thống đã có Husky chặn commit nếu code lỗi Lint).
- **Nguyên tắc SOLID:** Controller chỉ để nhận request/response. Toàn bộ logic nghiệp vụ (Business Logic) phải nằm ở Service. Không viết SQL/Prisma query thẳng trong Controller.

Tuân thủ nghiêm ngặt các quy tắc trên sẽ giúp CV của bạn đẹp hơn rất nhiều trong mắt nhà tuyển dụng tương lai!
