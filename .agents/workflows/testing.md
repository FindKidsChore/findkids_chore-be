# WORKFLOW: QUY TRÌNH VIẾT TEST & KIỂM THỬ API (BE TESTING)

Kiến trúc Microservices cực kỳ nhạy cảm với các thay đổi (Breaking Changes) giữa các API. Để đảm bảo Tiền/Sao (Ledger) của gia đình không bao giờ bị tính toán sai, AI và Lập trình viên phải tuân thủ nghiêm ngặt quy trình kiểm thử hệ thống Backend.

## 1. Công Nghệ Kiểm Thử (Testing Stack)

- **NestJS Core:** Bắt buộc dùng **Jest** cho Unit Test và **Supertest** cho End-to-End (E2E) Test API.
- **FastAPI (Python AI):** Dùng **PyTest** để kiểm thử các Model AI hoặc xử lý logic NLP.
- **Quy tắc đặt tên file:** File test phải kết thúc bằng `.spec.ts` (Unit Test) hoặc `.e2e-spec.ts` (E2E Test).

## 2. Các Khu Vực BẮT BUỘC Phải Có Test (Critical Areas)

- **Logic Tài chính (Ledger):** Mọi Service liên quan đến cộng trừ số Sao (`star_balance`), Mua vật phẩm (Shop), Tính lãi suất (Interest) BẮT BUỘC phải đạt 100% Test Coverage. Phải viết test cho mọi luồng ngoại lệ (Edge cases): Mua đồ khi thiếu sao, Trừ sao số âm, v.v.
- **Bảo mật (Guards):** Phải viết Test giả lập (Mock) JWT Token của tài khoản Kid để đảm bảo chúng không bao giờ lách luật gọi được API dành cho Parent.
- **Giao tiếp gRPC:** Viết integration test để đảm bảo NestJS gửi và nhận dữ liệu chính xác từ FastAPI.

## 3. Quy tắc Mocking Database

- TRONG UNIT TEST, tuyệt đối không được kết nối (Hit) vào CSDL thật. Bắt buộc phải dùng cơ chế Dependency Injection của NestJS để **Mock Prisma Service** hoặc **Mongoose Models**. Việc này giúp Test chạy siêu tốc (< 1s).
- Trong E2E TEST (Test API tổng thể), có thể dùng một Database trống cục bộ (Test DB trong Docker) để insert dữ liệu mẫu, gọi API và kiểm tra dữ liệu đầu ra có vào DB chuẩn không. Sau mỗi lần test xong phải có lệnh xóa sạch (Teardown) DB.

## 4. Quy trình chạy Test (CI/CD Rule)

- Trước khi tạo Pull Request (PR), lệnh `npm run test` và `npm run test:e2e` phải báo Xanh (Pass) toàn bộ. Nếu AI tự code hỏng Test, AI phải tự tìm ra file Test đó và sửa lại cho đúng logic mới.
