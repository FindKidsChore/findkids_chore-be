# WORKFLOW: QUY TRÌNH GHI CHÚ BỐI CẢNH API & MODULE (FEATURE CONTEXT)

Để đảm bảo AI và các Lập trình viên khác không bị "mất não" (mất bối cảnh) khi quay lại bảo trì hoặc nâng cấp một Module Microservice cũ, hệ thống bắt buộc phải thực hiện quy trình ghi chú (Context Documentation) sau mỗi lần hoàn thành API hoặc Module.

## 1. Khi Nào Cần Ghi Chú?

- Ngay sau khi hoàn thành code xong một Module hoặc một luồng API phức tạp (Ví dụ: `LedgerModule`, `AuthModule`, `YoloVisionService`).
- Khi thiết lập xong một quy trình giao tiếp gRPC giữa các services.

## 2. Vị trí Lưu trữ

- File ghi chú phải được đặt tên là `context.md`.
- File này nằm ngay bên trong thư mục gốc của Module đó.
  - Ví dụ: `apps/nestjs-core/src/modules/ledger/context.md`
  - Ví dụ: `apps/fastapi-ai/app/services/vision/context.md`

## 3. Nội dung bắt buộc trong `context.md`

Mỗi file `context.md` phải bao gồm các mục sau:

- **Mô tả Module:** Nhiệm vụ chính của Module này là gì?
- **Luồng Dữ liệu (Data Flow):** Nhận dữ liệu từ đâu? Ghi vào Database nào (Postgres/Mongo)? Trả về qua REST hay gRPC?
- **Những lưu ý kỹ thuật (Gotchas/Security):** (VD: "API cộng sao bắt buộc phải chạy qua Transaction SQL", "Chỉ User role Parent mới qua được Guard này").
- **Tình trạng (TODOs):** Các tính năng còn thiếu, nợ kỹ thuật (Technical Debt) hoặc các lỗi cần tối ưu trong tương lai.

## 4. Hành vi của AI khi sửa code

- BẤT CỨ KHI NÀO người dùng yêu cầu AI sửa đổi hoặc thêm một API vào Module cũ, AI **BẮT BUỘC** phải tự động tìm kiếm và đọc file `context.md` trong thư mục Module đó trước khi bắt tay vào sửa code. Điều này ngăn chặn việc AI phá hỏng Transaction hoặc đụng chạm sai Database trong hệ thống phân tán.
