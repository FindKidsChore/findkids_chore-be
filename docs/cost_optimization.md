# 💰 Chiến lược Tối ưu hóa Chi phí (Cost Optimization Strategy)

Tài liệu này tổng hợp các chiến lược "sống còn" để duy trì dự án **FindKids Chore** với mức phí gần như bằng **$0 trong giai đoạn MVP (dưới 1,000 người dùng)**.

---

## 1. Triển khai theo kiểu "Microservices trên 1 máy" (Single-Node Deployment)

Mặc dù kiến trúc của chúng ta là Microservices (Core, Worker, AI), nhưng ở giai đoạn đầu **TUYỆT ĐỐI KHÔNG** nên thuê 3 con Server (VPS) riêng biệt.

- **Giải pháp:** Sử dụng `docker-compose` để đóng gói cả 3 dịch vụ chạy chung trên 1 con VPS tiết kiệm (như Hetzner, DigitalOcean giá tầm $5 - $7/tháng). Bản chất các service giao tiếp qua mạng nội bộ nên tốc độ vẫn cực nhanh.
- Khi người dùng tăng vọt, chỉ cần tách bộ chứa (container) sang máy chủ mới.

---

## 2. Tận dụng tối đa "Serverless & Free Tier" (Dùng bao nhiêu trả bấy nhiêu)

- **Redis (Dành cho BullMQ):** Tránh cài đặt Redis trực tiếp trên VPS vì ngốn RAM. Nên sử dụng **Upstash Redis** (Serverless) - miễn phí tới 10,000 lệnh/ngày.
- **PostgreSQL:** Sử dụng **Supabase** hoặc **Neon.tech**. Họ cung cấp tính năng "scale to zero" (tự động ngủ khi không có kết nối), gói Free rất hào phóng cho MVP.
- **MongoDB:** Sử dụng **MongoDB Atlas** gói miễn phí (512MB). Đủ dung lượng lưu trữ Logs và tin nhắn giai đoạn đầu.

---

## 3. Tối ưu hóa Dịch vụ AI (YOLO / Machine Learning)

Mô hình AI (YOLO) thường ngốn nhiều tài nguyên GPU đắt đỏ ($50-$100/tháng).

- **Giải pháp:** Mô hình hiện tại là `YOLOv8n` (nano) vốn rất nhẹ. Chúng ta sẽ chuyển đổi mô hình từ định dạng PyTorch (.pt) sang định dạng **ONNX (Open Neural Network Exchange)**.
- **Lợi ích:** ONNX giúp YOLO chạy trực tiếp trên **CPU** với tốc độ tăng gấp đôi và tiết kiệm RAM tối đa. Không cần thiết phải thuê máy chủ GPU đắt đỏ.

---

## 4. Tối ưu Lưu trữ (Storage) bằng Cloudflare R2

Trẻ em sẽ liên tục chụp ảnh việc nhà để gửi lên hệ thống. Lưu trữ trên ổ cứng VPS hoặc AWS S3 sẽ gây tốn kém chi phí dung lượng và đặc biệt là phí băng thông (Egress).

- **Giải pháp:** Sử dụng **Cloudflare R2**.
- **Lợi ích:** Cung cấp 10GB lưu trữ miễn phí/tháng, và tuyệt vời nhất là **KHÔNG TÍNH PHÍ BĂNG THÔNG TẢI XUỐNG (Zero Egress Fee)**. Kết hợp với Cloudflare CDN (Miễn phí), hệ thống sẽ tiết kiệm được chi phí băng thông khổng lồ.

---

## 5. Khóa van "Tiền rò rỉ" bằng Caching & Rate Limiting

Dịch vụ Resend cho 3,000 Email/tháng miễn phí, nhưng nếu bị lạm dụng spam gửi mã OTP thì sẽ nhanh cạn kiệt.

- **Giải pháp:** Cài đặt giới hạn tốc độ (Rate Limiting) ở API Gateway (`nestjs-core`). Một tài khoản chỉ được phép bấm gửi OTP 1 lần mỗi phút, và tối đa 5 lần mỗi ngày.
- Tận dụng chính Redis để lưu trữ bộ nhớ đệm (Cache) các truy vấn ít thay đổi (Ví dụ: danh sách phần thưởng trong Shop) để giảm tải cho Database.
