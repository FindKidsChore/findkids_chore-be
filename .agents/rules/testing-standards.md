# QUY ĐỊNH KIỂM THỬ (TESTING STANDARDS) - BACKEND

Đây là quy định cứng (Hard Rules) về việc kiểm thử hệ thống Backend Microservices (NestJS). Không một mã nguồn nào được gộp (merge) nếu vi phạm tiêu chuẩn này.

## 1. Công nghệ & Thư viện (Tech Stack)

- **Unit Test (Kiểm thử mức hàm/lớp):** Bắt buộc sử dụng `Jest`.
- **Integration/E2E Test (Kiểm thử tích hợp/toàn luồng):** Bắt buộc sử dụng `Supertest` kết hợp với `Jest`.

## 2. Quy ước đặt tên file (Naming Conventions)

- File Unit Test phải nằm cùng thư mục với file logic mà nó kiểm thử.
  - Ví dụ: `chores.service.ts` -> File test phải là `chores.service.spec.ts`.
- File E2E Test (kiểm thử toàn luồng HTTP) phải được đặt trong thư mục `test/` ở thư mục gốc của service.
  - Tên file phải kết thúc bằng `.e2e-spec.ts` (Ví dụ: `chores.e2e-spec.ts`).

## 3. Độ Phủ Mã (Test Coverage)

- **Core (Ledger, Auth, Yolo):** Các nghiệp vụ liên quan đến cộng/trừ tiền tệ (Sao) và bảo mật dữ liệu trẻ em yêu cầu độ phủ **100%**.
- Các tính năng khác (Locket, Chat) yêu cầu độ phủ tối thiểu **80%**.

## 4. Xử lý Lỗi (Error Cases)

- Bất cứ khi nào viết một Unit Test cho luồng "Thành công" (Happy path), AI bắt buộc phải viết ít nhất một luồng "Thất bại" (Sad path) đi kèm (Ví dụ: Trẻ em mua đồ không đủ sao, gửi ảnh không đúng định dạng).
