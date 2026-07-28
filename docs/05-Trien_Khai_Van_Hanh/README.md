# CHƯƠNG 05: TRIỂN KHAI, VẬN HÀNH & DEVOPS (DEPLOYMENT & OPERATIONS)

Thư mục này cung cấp các hướng dẫn cấu hình môi trường, triển khai ứng dụng bằng Docker, quản lý Monorepo bằng Turborepo và quy trình làm việc chuẩn DevOps cho dự án **FindKids Chore**.

## Danh sách Tài liệu Hướng dẫn Triển khai & Vận hành:

1. **[00-SETUP_MOI_TRUONG.md](./00-SETUP_MOI_TRUONG.md)**
   - Hướng dẫn cài đặt các công cụ nền tảng (Node.js, Python, Docker, PostgreSQL, MongoDB, Redis) trên môi trường Local.

2. **[01-TONG_QUAN_DU_AN.md](./01-TONG_QUAN_DU_AN.md)**
   - Tổng quan về cấu trúc Monorepo, các apps (`nestjs-core`, `fastapi-ai`) và packages chia sẻ (`ts-types`, `database`).

3. **[04-GIAO_TIEP_GRPC_BULLMQ.md](./04-GIAO_TIEP_GRPC_BULLMQ.md)**
   - Cấu hình mạng Docker và giao thức kết nối giữa các microservices qua gRPC và Redis BullMQ.

4. **[05-LUONG_CHAY_THUC_TE.md](./05-LUONG_CHAY_THUC_TE.md)**
   - Hướng dẫn khởi chạy thực tế, theo dõi log bằng `--ui=tui` và kiểm thử End-to-End từ Client đến AI Service.

5. **[06-TURBOREPO_MONOREPO.md](./06-TURBOREPO_MONOREPO.md)**
   - Cấu hình chuyên sâu Turborepo giúp chạy đồng thời cả Node.js (NestJS) và Python (FastAPI) mà không cần PM2 local.

6. **[07-GIT_WORKFLOW_CONVENTION.md](./07-GIT_WORKFLOW_CONVENTION.md)**
   - Quy tắc quản lý nhánh (Git Flow) và quy chuẩn viết Commit (Conventional Commits).

7. **[08-QUY_TRINH_XU_LY_SU_CO_ROLLBACK.md](./08-QUY_TRINH_XU_LY_SU_CO_ROLLBACK.md)**
   - Quy trình xử lý sự cố sản xuất, khôi phục dữ liệu và Rollback nhanh khi gặp sự cố trên Production.
