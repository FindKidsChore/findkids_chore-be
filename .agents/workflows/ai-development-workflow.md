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
- **Quy tắc Comment Code:** Trong quá trình viết code, AI **BẮT BUỘC** phải thêm các comment (chú thích) rõ ràng cho các dòng code xử lý logic phức tạp, đồng thời phải viết comment chuẩn (như JSDoc/Docstring) để giải thích chi tiết mục đích và chức năng của các hàm. Điều này đảm bảo User hoặc các AI khác khi đọc lại code sau này sẽ hiểu ngay lập tức.

## 4. Ghi Chú Bối Cảnh (Context Documentation)

- Ngay sau khi hoàn thành code, AI **BẮT BUỘC** phải thực thi quy trình tại file `feature-context.md` để tạo hoặc cập nhật file `context.md` cho module vừa xử lý, giúp bảo toàn bối cảnh kỹ thuật cho các lần làm việc sau.

## 5. Tổng Kết và Thuyết Trình (Feature Presentation)

- Cuối cùng, AI **BẮT BUỘC** phải thực thi quy trình tại file `feature-presentation.md` để tạo báo cáo tổng kết và kịch bản thuyết trình bảo vệ trước hội đồng.

## 6. Quy Tắc Chặt Chẽ Về Lưu Trữ (Commit & Push)

- AI **TUYỆT ĐỐI KHÔNG ĐƯỢC TỰ ĐỘNG** thực hiện lệnh `git commit` hay `git push` sau khi code xong.
- Các lệnh lưu lịch sử mã nguồn (commit/push) chỉ được phép thực thi **KHI VÀ CHỈ KHI** User có yêu cầu rõ ràng. Mặc định AI chỉ được viết code và dừng lại chờ User đánh giá.
