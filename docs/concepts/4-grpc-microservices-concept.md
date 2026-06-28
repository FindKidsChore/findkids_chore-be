# KIẾN TRÚC MICROSERVICES VÀ GIAO TIẾP gRPC

## 1. Bài toán: Tại sao không viết chung mọi thứ vào một cục (Monolith)?

Dự án FindKids Chore ngoài việc cung cấp API xử lý logic thông thường (Tạo việc nhà, Cộng sao, Đăng nhập) thì còn có một tính năng rất nặng: **AI nhận diện hình ảnh**.
Việc nhận diện hình ảnh (AI Vision) đòi hỏi phải tải các thư viện của Python (như PyTorch, OpenCV, YOLO) và tiêu tốn rất nhiều RAM/CPU khi xử lý ảnh.
Nếu ta nhét chung phần AI này vào trong Backend NestJS (NodeJS):

- NodeJS không mạnh về xử lý AI.
- Quá trình phân tích ảnh sẽ làm "đứng hình" (block) toàn bộ Server. Các User khác đang gọi API đăng nhập sẽ phải xếp hàng đứng đợi cho đến khi cái ảnh kia được phân tích xong.

## 2. Giải pháp: Kiến trúc Microservices

Ta chia hệ thống thành 2 Server độc lập (Microservices):

1. **NestJS Core (NodeJS):** Chuyên lo việc nhẹ nhàng, xử lý hàng ngàn request cùng lúc (Đăng nhập, CRUD dữ liệu, Gửi thông báo).
2. **FastAPI AI (Python):** Chuyên lo việc nặng nhọc, tính toán ma trận, nhận diện hình ảnh AI. Cứ có ảnh là vứt sang đây xử lý.

Lợi ích: Nếu phần AI bị quá tải hay sập, hệ thống NestJS vẫn sống nhăn răng, bé và ba mẹ vẫn thao tác được các tính năng khác bình thường.

## 3. Giao tiếp giữa 2 Microservices bằng gRPC

Khi đã tách làm 2 Server, làm sao để NestJS nói chuyện được với FastAPI?

- **Cách cũ (REST API):** NestJS gọi HTTP sang FastAPI dưới dạng chuỗi JSON. Dữ liệu truyền đi rất to, parse JSON tốn thời gian, và phải quản lý URL lằng nhằng.
- **Cách hiện đại (gRPC):** Do Google phát triển.

### gRPC là gì và tại sao nó siêu tốc?

- **gRPC (gRPC Remote Procedure Calls):** Cho phép Server này (NestJS) gọi một hàm nằm trên Server khác (FastAPI) y hệt như đang gọi một hàm cục bộ trong chính code của nó.
- **Protobuf (Protocol Buffers):** Thay vì truyền dữ liệu bằng chữ (JSON) như REST, gRPC mã hóa dữ liệu thành các đoạn mã Nhị phân (Binary) siêu nhỏ nén lại.
- **Tốc độ:** Tốc độ truyền tải nhanh gấp 7 đến 10 lần so với REST API thông thường. Đặc biệt hoàn hảo để truyền các file dữ liệu lớn như Hình ảnh (Base64/Binary).

### Luồng hoạt động gRPC trong dự án:

Hai bên (NestJS và FastAPI) cùng ký kết một bản "Hợp đồng giao kèo" gọi là file `.proto`.
Trong file này định nghĩa rõ: _"Tao sẽ gửi cho mày một cái tên `image_base64`, mày phải trả về cho tao cái `is_valid` (true/false) và `confidence` (độ chính xác)"_.

```mermaid
sequenceDiagram
    participant App as Mobile App
    participant Nest as NestJS (Client gRPC)
    participant Fast as FastAPI (Server gRPC)

    App->>Nest: Nộp ảnh làm việc nhà (REST API)
    Note over Nest: NestJS gọi hàm analyzeImage()
    Nest->>Fast: Truyền Binary Ảnh (Qua kênh gRPC tốc độ cao)
    Note over Fast: YOLOv8 quét ảnh
    Fast-->>Nest: Trả về kết quả (is_valid: true)
    Nest-->>App: Báo kết quả nộp bài cho User
```

## 4. Ứng dụng thực tế để báo cáo

Kiến trúc Microservices + gRPC này là điểm nhấn cực mạnh về kỹ thuật của dự án. Nó chứng minh khả năng thiết kế hệ thống chịu tải cao (High Availability), có khả năng mở rộng độc lập (Scalability) và giải quyết triệt để nút thắt cổ chai về mặt hiệu năng (Performance Bottleneck) khi làm việc với AI.
