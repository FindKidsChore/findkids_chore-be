# 03. Chiến lược Cơ sở dữ liệu (Polyglot Persistence) 💾

Trong dự án này, chúng ta áp dụng **Polyglot Persistence**, hiểu đơn giản là: _Việc gì phù hợp với công cụ nào thì dùng công cụ đó_.

## 1. PostgreSQL (Cơ sở dữ liệu Quan hệ)

- **Công cụ kết nối**: Prisma ORM (trong NestJS).
- **Đặc điểm**: Rất cứng nhắc, bảng nào ra bảng nấy, phải định nghĩa Schema chặt chẽ. Nhưng bù lại, tính toàn vẹn dữ liệu là tuyệt đối (ACID).
- **Dữ liệu lưu trữ**:
  - Thông tin Tài khoản (Users).
  - Nhiệm vụ làm việc nhà (Chores).
  - Giao dịch điểm thưởng (Ledger/Transactions) lưu vết cực kỳ chi tiết.
- **Nguyên tắc**: _Điểm thưởng và User thì không bao giờ được sai lệch hay mất mát._
- **Tư duy thiết kế mở rộng (Scalable Schema Design)**:
  - Một số trường được cố tình nới lỏng (Nullable) thay vì bắt buộc (Not Null) để dọn đường cho các Use Case tương lai. Ví dụ: `familyId` trong bảng `User` được để là `String?`.
  - **Lợi ích 1**: Hỗ trợ chế độ "Solo Mode" sau này, khi thiếu niên (Teenager) tự tải App chơi một mình mà không cần Ba Mẹ quản lý.
  - **Lợi ích 2**: Xử lý các tài khoản "Mồ côi" (Rời gia đình hoặc bị Kick) mà không làm mất điểm số, cấp độ.
  - **Lợi ích 3**: Hỗ trợ các tài khoản "Khách" (Gia sư, Bà nội/ngoại) tạo tài khoản trước, đợi được mời vào gia đình sau.

## 2. MongoDB (Cơ sở dữ liệu Phi cấu trúc)

- **Công cụ kết nối**: Mongoose (trong NestJS) và Beanie/Motor (trong FastAPI).
- **Đặc điểm**: Cực kỳ linh hoạt, lưu dữ liệu dưới dạng JSON Document (BSON). Dễ dàng thêm bớt trường dữ liệu mà không cần chạy Migration cực khổ.
- **Dữ liệu lưu trữ**:
  - **Tin nhắn Chat**: Mỗi ngày có thể sinh ra hàng triệu tin nhắn. Schema có thể thay đổi liên tục (có text, có ảnh, có voice, có emoji).
  - **Bảng tin (Feed):** Lưu trữ các bài đăng mạng xã hội (Bao gồm Bảng tin Locket nội bộ gia đình và Bảng tin Cộng đồng toàn cầu).
  - **AI Results & Logs**: Lưu lại chi tiết lịch sử phân tích của AI (tọa độ hình ảnh bounding boxes) cực kỳ khổng lồ.
- **Nguyên tắc**: _Tốc độ truy xuất nhanh, phình to nhanh chóng, dữ liệu có thể chấp nhận thiếu nhất quán đôi chút._

## 3. Redis (In-memory Data Store)

- **Đặc điểm**: Lưu trữ trên thanh RAM, tốc độ đọc/ghi nhanh bằng mili-giây, nhưng nếu sập nguồn có thể mất dữ liệu tạm.
- **Dữ liệu lưu trữ**:
  - Cache (Bộ nhớ đệm) & Dữ liệu ngắn hạn (VD: Mã mời Trẻ em 6 số tự động bốc hơi sau 24h).
  - Hàng đợi của Job (BullMQ).
  - Session của Socket.io.

👉 Chuyển sang đọc tiếp: `04-GIAO_TIEP_GRPC_BULLMQ.md`
