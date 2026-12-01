# Triển khai & Vận hành: Hệ thống DynamoDB & LiveKit

Tài liệu này cung cấp hướng dẫn triển khai môi trường (Dev/Prod) cho các dịch vụ bên thứ 3 phục vụ tính năng Nhắn tin & Gọi điện.

## 1. Cấu hình Amazon DynamoDB

### 1.1 Môi trường Phát triển (Local Development)

Để không tốn chi phí AWS khi code ở máy cá nhân, dự án sử dụng **DynamoDB Local** thông qua Docker.
Chỉ cần đảm bảo file `docker-compose.yml` có chứa:

```yaml
dynamodb-local:
  image: amazon/dynamodb-local
  ports:
    - "8000:8000"
  command: "-jar DynamoDBLocal.jar -sharedDb"
```

Thư viện `nestjs-dynamoose` trong code sẽ được cấu hình trỏ tới `http://localhost:8000` thông qua biến môi trường.

### 1.2 Môi trường Production (AWS)

Khi lên Production, cần:

1. Tạo một IAM User với quyền `AmazonDynamoDBFullAccess` (Hoặc cấp quyền chi tiết CreateTable, PutItem, GetItem, Query).
2. Lấy `AWS_ACCESS_KEY_ID` và `AWS_SECRET_ACCESS_KEY` gắn vào file `.env` của Production.
3. Không tự tạo bảng bằng tay. Nhờ cờ `create: true` trong `nestjs-dynamoose`, bảng `FindKids_Chat` sẽ tự động được tạo ở lần khởi động đầu tiên (cần cẩn trọng khi scaling nhiều instance, nên để 1 instance chạy trước tạo bảng rồi mới bật các instance sau để tránh Race Condition).

---

## 2. Cấu hình Máy chủ LiveKit (Video Call SFU)

### 2.1 Môi trường Phát triển (Local Development)

Sử dụng Docker để chạy LiveKit nội bộ:

```yaml
livekit:
  image: livekit/livekit-server
  ports:
    - "7880:7880"
  command: --dev
```

Chế độ `--dev` tự động sinh ra Key và Secret mặc định:

- API Key: `devkey`
- API Secret: `secret`

### 2.2 Môi trường Production

Việc tự host một cụm Server WebRTC đòi hỏi cực kỳ nhiều băng thông (Bandwidth) và khả năng cấu hình STUN/TURN Server để xuyên NAT. Do vậy, khuyến nghị sử dụng **LiveKit Cloud**.

1. Đăng ký tài khoản tại `cloud.livekit.io`.
2. Tạo một Project mới.
3. Lấy `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, và `LIVEKIT_URL` nhập vào file `.env`.
4. Backend NestJS sẽ sử dụng các thông số này để sinh ra chuỗi JWT cho Mobile App kết nối thẳng tới hệ thống lưới mạng của LiveKit Cloud trên toàn thế giới.
