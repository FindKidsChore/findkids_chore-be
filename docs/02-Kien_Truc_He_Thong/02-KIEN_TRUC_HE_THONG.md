# 02. Kiến trúc Lai thực dụng (Pragmatic Hybrid Architecture)

FindKids Chore tổ chức nghiệp vụ chính theo mô hình nguyên khối theo module (Modular Monolith). Hệ thống tách tiến trình xử lý nền và dịch vụ phân tích ảnh AI để phù hợp với thời gian xử lý và công nghệ của từng nhóm công việc.

## Sơ đồ kiến trúc

```mermaid
flowchart LR
    Mobile[FindKids Chore Mobile] -->|REST API và Socket.IO| Core[NestJS Core<br/>Modular Monolith]
    Core -->|Prisma| PG[(PostgreSQL)]
    Core -->|Phiên đăng nhập| Redis[(Redis)]
    Core -->|Gửi tác vụ| BullMQ[Hàng đợi BullMQ]
    BullMQ --- Redis
    BullMQ -->|Nhận tác vụ| Worker[NestJS Worker]
    Worker -->|Đọc và ghi dữ liệu nghiệp vụ| PG
    Core -->|gRPC| AI[FastAPI AI]
    Mobile -->|Tải ảnh minh chứng trực tiếp| S3[AWS S3]
    Mobile <-->|Thoại và video| LiveKit[LiveKit SFU]
```

## Ba thành phần

| Thành phần      | Vai trò                                                                                                                                                                                                                                                        |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nestjs-core`   | Các module xác thực, gia đình, nhiệm vụ, phần thưởng, Ledger và thống kê chạy trong một tiến trình. Chúng dùng chung PostgreSQL để cập nhật dữ liệu liên quan trong cùng giao dịch ACID. Ví dụ, duyệt nhiệm vụ, cập nhật số dư và ghi Ledger là một giao dịch. |
| `nestjs-worker` | Tiến trình riêng cho tác vụ bất đồng bộ theo Worker Pattern. Worker xử lý công việc nền qua BullMQ và Redis, gồm email OTP, thông báo đẩy và tác vụ lịch lặp.                                                                                                  |
| `fastapi-ai`    | Dịch vụ Python phân tích ảnh minh chứng. NestJS Core gọi qua gRPC khi nhiệm vụ đủ điều kiện đánh giá AI.                                                                                                                                                       |

Ứng dụng Mobile dùng REST API và Socket.IO của Core. Ảnh minh chứng tải lên S3 qua URL có chữ ký do Core cấp. Cuộc gọi dùng LiveKit SFU. Tính năng chat dùng DynamoDB hiện đang khóa.

Kiến trúc này giữ các nghiệp vụ cần nhất quán dữ liệu trong cùng Core và PostgreSQL. Worker và AI chạy riêng để các tác vụ nền hoặc phân tích ảnh có thể triển khai, vận hành và mở rộng riêng theo nhu cầu.
