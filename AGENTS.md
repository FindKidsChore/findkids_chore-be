# 🤖 AI Assistant Entrypoint

Welcome to the **FindKids Chore Backend (BE)** workspace!

This is a Turborepo Monorepo containing Microservices:

- `apps/nestjs-core` (Node.js - API, Socket.io, & Ledger)
- `apps/fastapi-ai` (Python - YOLO & NLP)

## 📌 Bắt Buộc (Critical Instructions for AI)

Trước khi viết hoặc sửa đổi bất cứ dòng code nào trong dự án này, AI **BẮT BUỘC** phải đọc và tuân thủ các tài liệu chỉ dẫn nằm trong thư mục `.agents/`:

1. **[Kỹ năng Cốt lõi - BẮT BUỘC ĐỌC](file://./.agents/skills/FINDKIDS_BE_SKILL.md)**
   Tài liệu cực kỳ quan trọng về thiết lập Microservices (gRPC), Đa cơ sở dữ liệu (Prisma, Mongoose) và Background Jobs (BullMQ).
2. **Quy tắc Kiểm thử**: Xem `file://./.agents/rules/testing-standards.md`.
3. **Quy trình Code (Workflows)**: Xem các file trong `file://./.agents/workflows/` (NestJS Test, K6 Load Test).
4. **Quy tắc Mã nguồn (Git Flow)**: Xem `file://./.agents/rules/git-standards.md`.
5. **Quy tắc API & Tài liệu (Swagger, Zod)**: Đọc các file SKILL trong thư mục `file://./.agents/skills/api-and-interface-design/` và `file://./.agents/skills/swagger-documentation/` khi viết APIs.

Tuyệt đối tuân thủ **Polyglot Persistence** (chia để trị CSDL) và không code theo kiến trúc Monolithic. Mọi thiết kế phải dựa vào `.agents/`.
