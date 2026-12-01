---
description: Quy trình phát triển backend phù hợp với repository hiện tại
---

# Backend Development Workflow

Root `AGENTS.md` và `.agents/skills/findkids-backend-development/SKILL.md` là hướng dẫn ưu tiên. Workflow này không tự cấp quyền tạo branch, commit, push hoặc deployment.

## 1. Hiểu phạm vi

- Đọc module, `context.md` nếu có, DTO/schema, caller, test và migration liên quan.
- Xác định database/infrastructure thật được dùng trong luồng: Prisma, MongoDB, DynamoDB, Redis, BullMQ, Socket.IO, LiveKit hoặc gRPC.
- Với thay đổi API Mobile-facing, kiểm tra tác động Swagger và Orval.
- Lập kế hoạch nội bộ phù hợp độ phức tạp; chỉ cần chờ phê duyệt riêng khi người dùng yêu cầu plan trước hoặc quyết định còn thiếu làm thay đổi đáng kể kết quả.

## 2. Thực thi

- Giữ controller mỏng, đặt nghiệp vụ trong service và bảo toàn ranh giới authorization/transaction/idempotency.
- Không tạo branch hoặc thay đổi Git history nếu chưa được yêu cầu.
- Không sửa migration đã áp dụng hoặc generated client bằng tay.
- Nếu dùng mass edit, kiểm tra diff và các trường hợp ngoại lệ sau khi chạy.
- Comment/JSDoc cho invariant, concurrency, retry hoặc public contract phức tạp; không bắt buộc comment mọi hàm.

## 3. Xác minh

- Chạy build, unit test và E2E theo phạm vi/rủi ro và theo dependency sẵn có.
- Script lint có `--fix`; kiểm tra diff sau khi chạy.
- Không tuyên bố đã kiểm thử integration nếu service phụ thuộc không khả dụng.
- Kiểm tra Swagger/contract khi endpoint thay đổi và regenerate Mobile Orval khi có artifact phù hợp.

## 4. Tài liệu khóa luận

- Áp dụng `.agents/rules/thesis-documentation.md` khi thay đổi là use case mới, thay đổi kiến trúc hoặc làm tài liệu hiện tại sai.
- Mermaid và PlantUML phải theo các rule render tương ứng.
- Cập nhật `context.md`, ERD, API spec hoặc mục lục khi thay đổi thực sự ảnh hưởng nội dung đó; không tạo tài liệu/sơ đồ hình thức cho bugfix nhỏ.

## 5. Bàn giao

- Báo cáo file đã đổi, hành vi, migration/contract impact và lệnh kiểm tra đã chạy.
- Nêu rõ kiểm thử nào chưa chạy và lý do.
- Chỉ commit/push khi người dùng yêu cầu rõ ràng.
