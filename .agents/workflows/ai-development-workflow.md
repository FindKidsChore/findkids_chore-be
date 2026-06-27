# WORKFLOW: QUY TRÌNH PHÁT TRIỂN TÍNH NĂNG MỚI DÀNH CHO AI (AI DEVELOPMENT WORKFLOW)

Để đảm bảo tính tổ chức, tránh sai sót và quản lý mã nguồn chặt chẽ, AI **BẮT BUỘC** phải tuân thủ quy trình sau mỗi khi nhận yêu cầu code một tính năng (feature) hoặc sửa lỗi (bug/fix) mới:

## 1. Lập Kế Hoạch (Planning)

- AI **BẮT BUỘC** phải phân tích yêu cầu của User và tạo một **Bản Kế Hoạch Triển Khai (Implementation Plan)** chi tiết.
- Trình bày kế hoạch này và đợi User xem xét. AI **KHÔNG ĐƯỢC PHÉP** tự ý viết code, sửa file hay thực thi lệnh khi kế hoạch chưa được User chốt (approve).

## 2. Tạo và Chuyển Nhánh (Git Branching)

- **Chỉ sau khi User đã chốt bản kế hoạch**, AI mới được tiến hành bước tiếp theo.
- Trước khi thực hiện viết hoặc sửa bất kỳ dòng code nào, AI **BẮT BUỘC** phải tạo và chuyển sang một nhánh Git mới tương ứng với tính năng/lỗi đó.
- Tên nhánh phải tuân thủ quy tắc quy định tại file `git-standards.md` (Ví dụ: `git checkout -b feature/auth-login` hoặc `git checkout -b bugfix/fix-jwt-error`).

## 3. Thực Thi Code (Execution)

- Sau khi đã chắc chắn đang ở đúng nhánh (branch) mới tạo và có kế hoạch đã được duyệt, AI mới chính thức bắt đầu thực thi việc sinh code, sửa file và áp dụng các thay đổi vào hệ thống.
