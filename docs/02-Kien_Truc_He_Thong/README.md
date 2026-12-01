# CHƯƠNG 02: KIẾN TRÚC HỆ THỐNG & CƠ SỞ DỮ LIỆU (SYSTEM ARCHITECTURE & DATABASE ERD)

Thư mục này lưu trữ bộ tài liệu quy hoạch kiến trúc tổng thể, mô hình microservices, sơ đồ quan hệ cơ sở dữ liệu (ERD) và các giải pháp bảo mật, tối ưu hóa chi phí cho hệ thống **FindKids Chore**.

## Danh sách Tài liệu Kiến trúc:

1. **[01-system-deployment-topology.md](./01-system-deployment-topology.md)**
   - **Chủ đề:** Sơ đồ cấu trúc vật lý và phân bố triển khai hệ thống (Deployment Topology).
   - **Nội dung:** Mô hình hóa các container Docker, kết nối mạng giữa NestJS Gateway, FastAPI AI, PostgreSQL, MongoDB và Redis.

2. **[02-KIEN_TRUC_HE_THONG.md](./02-KIEN_TRUC_HE_THONG.md)**
   - **Chủ đề:** Kiến trúc Microservices phân tán & Quy ước giao tiếp Client - Server.
   - **Nội dung:** Phân định rõ vai trò API Gateway của `nestjs-core`, AI Service của `fastapi-ai`, hệ thống Realtime Socket.io Phát kép (Dual-Emit) và chuẩn hóa API chi tiết nhiệm vụ (đáp ứng trải nghiệm xem chi tiết task PENDING bên màn hình Nhiệm vụ của Phụ huynh trước khi edit).

3. **[02-database-erd.md](./02-database-erd.md)**
   - **Chủ đề:** Sơ đồ quan hệ thực thể (Entity-Relationship Diagram) và quy ước các bảng Core DB.
   - **Nội dung:** Chi tiết về ràng buộc khóa ngoại, quan hệ 1-N, N-N giữa User, Family, Task, Chore, Reward và Ledger.

4. **[03-CO_SO_DU_LIEU.md](./03-CO_SO_DU_LIEU.md)**
   - **Chủ đề:** Chiến lược Đa cơ sở dữ liệu (Polyglot Persistence Strategy).
   - **Nội dung:** Giải thích lý do lựa chọn PostgreSQL cho Core ACID, MongoDB cho Locket/Chat và Redis cho Caching & BullMQ Queue.

5. **[cost_optimization.md](./cost_optimization.md)**
   - **Chủ đề:** Chiến lược tối ưu chi phí hạ tầng (Cloud Cost Optimization).
   - **Nội dung:** Kỹ thuật sử dụng AWS S3/CloudFront, tối ưu dung lượng DB, xử lý ảnh client-side trước khi tải lên.

6. **[database_security_plan.md](./database_security_plan.md)**
   - **Chủ đề:** Kế hoạch bảo mật Cơ sở dữ liệu và chống gian lận.
   - **Nội dung:** Bảo vệ quyền riêng tư của Trẻ em (COPPA), mã hóa dữ liệu nhạy cảm, chống SQL Injection và NoSQL Injection.

7. **[global-exception-handling-i18n.md](./global-exception-handling-i18n.md)**
   - **Chủ đề:** Xử lý ngoại lệ toàn cục (Global Exception Filter) & Đa ngôn ngữ (i18n).
   - **Nội dung:** Chuẩn hóa mã lỗi HTTP phản hồi về Client, hỗ trợ hiển thị thông báo lỗi bằng tiếng Việt/Anh.

## Sơ đồ Tổng thể (PlantUML):

- `overall_usecase.puml`: Sơ đồ Use Case tổng thể toàn hệ thống.
- `overall_class_diagram.puml`: Sơ đồ Lớp (Class Diagram) tổng thể.
- `overall_database_erd.puml`: Sơ đồ ERD toàn bộ các bảng trong PostgreSQL và MongoDB.
