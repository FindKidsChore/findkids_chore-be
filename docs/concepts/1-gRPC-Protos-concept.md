# GIẢI THÍCH VỀ gRPC VÀ GÓI `grpc-protos` MỘT CÁCH BÌNH DÂN NHẤT

Để hiểu được tại sao chúng ta lại có thư mục `packages/grpc-protos`, hãy tưởng tượng **NestJS** và **FastAPI (Python)** là hai công ty làm việc với nhau.

- **Công ty NestJS (Node.js)**: Chuyên giao tiếp với khách hàng (Phụ huynh, Trẻ em) và quản lý cơ sở dữ liệu chính. (Nói tiếng Việt)
- **Công ty FastAPI (Python)**: Chuyên môn sâu về AI, xử lý và nhận diện hình ảnh. (Nói tiếng Anh)

---

## 1. Vấn đề của REST API (Cách cũ)

Bình thường, nếu NestJS muốn nhờ FastAPI chấm điểm một bức ảnh, NestJS sẽ đóng gói dữ liệu vào một bức thư JSON (REST API) rồi gửi đi.

- **Nhược điểm 1 (Bất đồng ngôn ngữ):** NestJS gửi `{"image_url": "abc.jpg", "taskId": 123}` nhưng lỡ đánh vần sai thành `{"imageURL": "abc.jpg", "task_id": "123"}`. Python nhận được, không hiểu gì cả -> **Sập hệ thống (Crash)**.
- **Nhược điểm 2 (Chậm chạp):** File JSON là file text văn bản thuần. Nếu gửi 10.000 bức thư cùng lúc, nó rất nặng và tốn thời gian phân tích (Parse).

---

## 2. Giải pháp mang tên gRPC và file `.proto`

Google đã phát minh ra **gRPC** (Google Remote Procedure Call) để giải quyết vấn đề trên. Và "Trái tim" của gRPC chính là file `.proto`.

Hãy tưởng tượng file `.proto` là **Một Bản Hợp Đồng Pháp Lý Ràng Buộc (Contract)** giữa 2 công ty.

Trong bản hợp đồng `.proto` đó sẽ ghi rõ mười mươi:

```protobuf
// Hợp đồng gửi ảnh
message ImageRequest {
  string image_url = 1; // Bắt buộc phải có chữ image_url, kiểu chữ (string)
  int32 task_id = 2;    // Bắt buộc phải có task_id, kiểu số (int)
}
```

- **NestJS** phải ký vào hợp đồng này. Nếu NestJS code sai (ví dụ đưa `task_id` thành chữ), hệ thống sẽ **báo lỗi đỏ lòm ngay lúc đang gõ code** (nhờ TypeScript) chứ không đợi đến lúc chạy mới lỗi.
- **Python** cũng ký vào hợp đồng này. Nó biết chắc chắn 100% sẽ nhận được 2 biến là `image_url` và `task_id` đúng định dạng, không cần phải dò xét hay lo sợ.

Ngoài ra, gRPC không gửi dữ liệu dạng Text JSON lề mề, mà nó **nén dữ liệu thành mã Nhị phân (Binary 010101)**. Tốc độ truyền tải giữa 2 service có thể **nhanh gấp 7-10 lần** so với REST API thông thường!

---

## 3. Vậy tại sao lại sinh ra thư mục `packages/grpc-protos`?

Nếu NestJS cầm một bản hợp đồng, Python cầm một bản hợp đồng, lỡ mai mốt chúng ta sửa hợp đồng (thêm trường `user_id`) thì ta phải đi sửa ở cả 2 nơi à? Quá cực!

Vì vậy, trong kiến trúc Monorepo (Turborepo), chúng ta tạo ra một "Két Sắt Chung" nằm ở giữa, đó chính là thư mục **`packages/grpc-protos`**.

- **Cách hoạt động:**
  1. Ta chỉ viết duy nhất 1 file `.proto` (bản gốc) đặt trong `packages/grpc-protos`.
  2. Ứng dụng **NestJS** sẽ chọc vào két sắt này để lấy bản sao hợp đồng về đọc.
  3. Ứng dụng **Python** cũng chọc vào két sắt này để lấy bản sao hợp đồng về đọc.

Nhờ vậy, **chỉ cần sửa file `.proto` một lần ở một nơi duy nhất**, ngay lập tức cả Node.js và Python đều được tự động cập nhật luật chơi mới. Mọi thứ đồng bộ hoàn hảo 100% không bao giờ bị lệch pha!

---

**Tóm gọn lại:**

> `packages/grpc-protos` là nơi chứa các **"Bản Hợp Đồng"** quy định cách nói chuyện giữa Node.js và Python. Nhờ có nó, 2 ngôn ngữ khác nhau có thể truyền dữ liệu cho nhau với tốc độ siêu nhanh (nhị phân) và không bao giờ lo bị sai sót, thiếu hụt dữ liệu (vì đã được hợp đồng bảo kê).
