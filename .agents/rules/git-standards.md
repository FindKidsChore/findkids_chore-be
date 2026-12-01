# Git Standards

- Kiểm tra `git status` và diff, bảo toàn thay đổi chưa commit của người dùng.
- Không tự tạo branch, commit, push, merge, rebase, reset hoặc sửa `task.md` nếu người dùng chưa yêu cầu trong tác vụ hiện tại.
- Không commit trực tiếp lên `main`/`master`; theo branch và quy trình repository thực tế thay vì giả định Git Flow cứng.
- Commit dùng Conventional Commits bằng tiếng Anh: `type(scope): subject`.
- Mỗi commit nên chứa một thay đổi logic có thể review/build. Migration đi cùng code cần nó; tài liệu độc lập có thể tách riêng.
- Trước khi push, kiểm tra history, upstream, secret vô tình được stage, trạng thái working tree và kết quả build/test phù hợp.
