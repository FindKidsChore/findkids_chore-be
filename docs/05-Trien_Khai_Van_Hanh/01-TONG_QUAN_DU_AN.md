# 01. Tổng quan Dự án (Project Overview) 🌟

Chào mừng bạn đến với **FindKids Chore** - Hệ thống ứng dụng giúp phụ huynh quản lý và giáo dục trẻ em thông qua việc giao và hoàn thành việc nhà (chores), tích hợp AI để tự động chấm điểm và đánh giá!

Tài liệu trong thư mục này được thiết kế để giúp bất kỳ Developer nào mới tham gia (Onboarding) có thể nắm bắt toàn bộ dự án chỉ trong vòng 30 phút.

Vui lòng đọc theo thứ tự từ `01` đến `05`.

---

## 1. Bài toán giải quyết

- **Phụ huynh**: Mệt mỏi vì phải liên tục kiểm tra xem con đã dọn dẹp chưa.
- **Trẻ em**: Muốn có động lực (phần thưởng) và trải nghiệm vui vẻ khi làm việc nhà.
- **Giải pháp**: Ứng dụng giao việc, trẻ em chỉ cần chụp ảnh phòng ngủ, AI sẽ tự động soi xem phòng đã sạch chưa và tự động cộng tiền thưởng vào ví ảo.

## 2. Cấu trúc Monorepo (Turborepo)

Thay vì tách Backend, Frontend, và AI ra thành 3 kho chứa (repository) khác nhau trên Github, chúng ta gom tất cả vào chung 1 chỗ gọi là **Monorepo**. Chúng ta dùng công cụ **Turborepo** để quản lý việc này.

### Lợi ích:

- Chia sẻ code cực dễ: Ví dụ, kiểu dữ liệu (Types/Zod) định nghĩa 1 lần dùng chung cho cả Backend và Frontend.
- Chạy toàn bộ hệ thống chỉ bằng 1 lệnh `npm run dev`.

### Cây thư mục chính:

```text
.
├── apps/
│   ├── nestjs-core/         # Dịch vụ Backend cốt lõi (Xử lý Logic chính)
│   └── fastapi-ai/          # Dịch vụ AI (Xử lý hình ảnh, ngôn ngữ)
├── packages/
│   ├── ts-types/            # Chia sẻ dữ liệu Types/Zod
│   └── grpc-protos/         # Chia sẻ giao thức mạng nội bộ
```

## 3. Tech Stack (Công nghệ sử dụng)

Bạn cần trang bị kiến thức cơ bản về các món sau:

1. **Node.js & NestJS**: Dành cho Core Backend.
2. **Python & FastAPI**: Dành cho AI Microservice.
3. **Prisma ORM**: Tương tác với PostgreSQL.
4. **Mongoose**: Tương tác với MongoDB.
5. **Zod**: Xác thực dữ liệu đầu vào (Validation).
6. **BullMQ & Redis**: Hệ thống hàng đợi (Message Queue) xử lý ngầm.
7. **gRPC**: Giao thức mạng siêu tốc.
8. **Docker**: Đóng gói và chạy môi trường cục bộ.

👉 Chuyển sang đọc tiếp: `02-KIEN_TRUC_HE_THONG.md`
