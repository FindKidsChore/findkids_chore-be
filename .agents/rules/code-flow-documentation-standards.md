# TIÊU CHUẨN TÀI LIỆU LUỒNG CODE (CODE FLOW DOCUMENTATION)

Mỗi khi hoàn thành code một tính năng (feature) hoặc module phức tạp, AI **BẮT BUỘC** phải tạo một tài liệu giải thích luồng code (Code Flow) để giúp User (Sinh viên) dễ dàng ôn tập, theo dõi mã nguồn và bảo vệ Khóa luận trước hội đồng.

## 1. Vị trí lưu trữ bắt buộc

Tất cả tài liệu giải thích luồng code phải được lưu tại thư mục: `docs/03-Thiet_Ke_Tinh_Nang/UC_<Tên_Usecase>/code_flow.md`

## 2. Tiêu chuẩn Nội dung

Tài liệu Code Flow BẮT BUỘC phải bao gồm các yếu tố sau:

- **Tên tính năng / Tên hàm xử lý chính**: Trình bày rõ ràng hàm/phương thức nào chịu trách nhiệm chính.
- **Thư viện sử dụng (NPM Packages)**: AI **BẮT BUỘC** phải rà soát file `package.json`, liệt kê chính xác các thư viện (ví dụ: `bcrypt`, `bullmq`, `nestjs-zod`) được dùng trong luồng này và giải thích chi tiết thư viện đó dùng làm gì.
- **Giải thích thuật toán / Kỹ thuật khó**: Giải thích chi tiết các đoạn code phức tạp (VD: Pessimistic Locking, BullMQ Worker, Socket.io, JWT Auth, Event-Driven) dưới góc độ "trả lời câu hỏi của Hội đồng".
- **Luồng gọi (Call Flow)**: Liệt kê từng bước (Step-by-step) cách Client gọi lên Controller, Controller gọi xuống Service, Service giao tiếp với Database.

## 3. Siêu liên kết Code (Relative Code Linking) - BẮT BUỘC CHẤP HÀNH

Để User có thể click trực tiếp từ file Markdown và trình duyệt (VSCode/Github) tự động chuyển đến đúng dòng code, AI **BẮT BUỘC** phải gắn **Đường dẫn tương đối (Relative Path)** kèm số dòng (Line number) cụ thể.
Tuyệt đối **KHÔNG ĐƯỢC** dùng đường dẫn tuyệt đối (Absolute Path) như `file:///C:/...` hoặc `file:///e:/...` vì nó sẽ phá vỡ tính di động (Portability) của dự án.

**Cú pháp Markdown bắt buộc:**
`[tên-file.ts: L<start>-L<end>](../../apps/đường-dẫn-tương-đối/tên-file.ts#L<start>-L<end>)`

**Ví dụ đúng:**

- **Vị trí file:** (Xem [shop.service.ts: L71-L100](../../apps/nestjs-core/src/modules/shop/shop.service.ts#L71-L100))
