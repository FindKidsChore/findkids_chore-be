# 04. Giao tiếp giữa các Dịch vụ (gRPC & BullMQ) 🔌

Khi chia hệ thống thành Microservices, câu hỏi đau đầu nhất là: _Làm sao để chúng nói chuyện với nhau hiệu quả?_

## 1. Giao tiếp ĐỒNG BỘ bằng gRPC

_Dùng khi: NestJS cần lấy kết quả ngay lập tức từ FastAPI để trả về cho người dùng._

- **Tại sao không dùng REST API (JSON)?**: Vì JSON là dạng chữ (text), rất nặng và chậm khi phải dịch qua dịch lại. Hơn nữa, gọi REST API rất dễ sai kiểu dữ liệu do không kiểm soát chặt.
- **gRPC giải quyết thế nào?**: Nó nén dữ liệu thành mã nhị phân siêu nhỏ.
- **Định nghĩa giao thức (.proto) là gì?**: Vì NestJS (nói tiếng TypeScript) còn FastAPI (nói tiếng Python), nên chúng cần một "Bản hợp đồng dịch thuật chung".
  - Thư mục `packages/grpc-protos` chứa các file `.proto`.
  - Nhìn vào file này, cả 2 bên đều biết: Hàm này tên gì, biến truyền vào là chữ hay số, trả về kiểu gì.
  - Lập trình viên gọi hàm của service khác giống hệt như gọi một hàm cục bộ, có gợi ý code (Intellisense) đàng hoàng!

## 2. Giao tiếp BẤT ĐỒNG BỘ bằng BullMQ

_Dùng khi: Tác vụ quá nặng/lâu, người dùng không cần kết quả ngay, cứ cho chạy ngầm._

Ví dụ: Gửi 10,000 Push Notification, Gửi Email báo cáo cuối tháng.

- **Vấn đề**: Nếu dùng gRPC hay REST, Mobile App sẽ xoay mòng mòng (loading) chờ 10 phút, người dùng sẽ tức giận thoát App.
- **BullMQ giải quyết thế nào?**:
  1. NestJS lấy thông tin, nặn thành 1 gói hàng (Job).
  2. Ném gói hàng đó vào kho **Redis**.
  3. Báo ngay cho người dùng: "Đã nhận lệnh, cứ đi chơi đi".
  4. Ở dưới nền, các Worker (công nhân) của BullMQ cứ rảnh rỗi là vào kho Redis lôi từng gói hàng ra xử lý từ từ cho đến hết. Máy chủ không bao giờ bị quá tải.
- **Theo dõi**: Dự án có tích hợp sẵn giao diện **Bull-Board** (`/api/queues`) để bạn có thể xem trực quan có bao nhiêu gói hàng đang chờ, gói nào bị lỗi, và bấm nút chạy lại (retry).

👉 Chuyển sang đọc tiếp phần hay nhất: `05-LUONG_CHAY_THUC_TE.md`
