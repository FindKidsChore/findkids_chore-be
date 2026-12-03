---
description:
---

# WORKFLOW: QUY TRÌNH VIẾT TEST & KIỂM THỬ API (BE TESTING)

Kiến trúc Microservices cực kỳ nhạy cảm với các thay đổi (Breaking Changes) giữa các API. Để đảm bảo Tiền/Sao (Ledger) của gia đình không bao giờ bị tính toán sai, AI và Lập trình viên phải tuân thủ nghiêm ngặt quy trình kiểm thử hệ thống Backend dựa trên chuẩn mực đã đề ra.

## 1. Công Nghệ Kiểm Thử (Testing Stack)

- **NestJS Core:**
  - **Unit Test (Kiểm thử mức hàm/lớp):** Bắt buộc dùng **Jest**.
  - **Integration/E2E Test (Kiểm thử toàn luồng HTTP):** Bắt buộc dùng **Supertest** kết hợp với **Jest**.
- **FastAPI (Python AI):** Dùng **PyTest** để kiểm thử các Model AI hoặc xử lý logic NLP.

## 2. Quy Ước Đặt Tên & Vị Trí File (Naming Conventions)

- **Unit Test:** File test phải nằm **cùng thư mục** với file logic mà nó kiểm thử. File test phải kết thúc bằng `.spec.ts`.
  - _Ví dụ:_ `chores.service.ts` -> File test phải là `chores.service.spec.ts`.
- **E2E Test:** File test phải được đặt trong thư mục `test/` ở gốc của service. File test phải kết thúc bằng `.e2e-spec.ts`.
  - _Ví dụ:_ `chores.e2e-spec.ts`.

## 3. Độ Phủ Mã (Test Coverage) & Các Khu Vực Trọng Yếu

- Không tuyên bố ngưỡng coverage cứng nếu CI chưa cấu hình enforce. Ưu tiên test theo rủi ro.
- **Core (Ledger, Auth, Call, Upload):** Phải bao phủ các invariant quan trọng, quyền truy cập, retry/idempotency và các edge case liên quan đến sao hoặc dữ liệu trẻ em.
- **Các tính năng khác:** Bao phủ các nhánh nghiệp vụ bị thay đổi và regression có khả năng xảy ra.
- **Giao tiếp gRPC:** Viết integration test để đảm bảo NestJS gửi và nhận dữ liệu chính xác từ FastAPI.
- **Bảo mật (Guards):** Phải viết Test giả lập (Mock) JWT Token của tài khoản Kid để đảm bảo chúng không bao giờ lách luật gọi được API dành cho Parent.

## 4. Bắt Buộc: Xử Lý Lỗi (Error Cases)

- Bất cứ khi nào viết một Unit Test cho luồng "Thành công" (Happy path), BẮT BUỘC phải viết ít nhất một luồng "Thất bại" (Sad path) đi kèm.
- _Ví dụ:_ Trẻ em mua đồ không đủ sao, gửi ảnh không đúng định dạng.

## 5. Quy Tắc Mocking Database

- **TRONG UNIT TEST:** Tuyệt đối không được kết nối (Hit) vào CSDL thật. Bắt buộc phải dùng cơ chế Dependency Injection của NestJS để **Mock Prisma Service** hoặc **Mongoose Models**. Việc này giúp Test chạy siêu tốc (< 1s).
- **Trong E2E TEST:** Dùng một Database trống cục bộ (Test DB) để insert dữ liệu mẫu, gọi API và kiểm tra dữ liệu đầu ra. Sau mỗi lần test xong phải có lệnh xóa sạch (Teardown) DB.

## 6. Quy Trình Chạy Test (CI/CD Rule)

- Trước khi tạo Pull Request (PR) hay gộp code, lệnh `npm run test` và `npm run test:e2e` phải báo Xanh (Pass) toàn bộ.
- Nếu AI tự code hỏng Test, AI phải tự tìm ra file Test đó và sửa lại cho đúng logic mới trước khi được yêu cầu người dùng nghiệm thu.
