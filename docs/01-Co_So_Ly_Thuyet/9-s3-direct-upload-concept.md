# TÌM HIỂU VỀ DIRECT UPLOAD VÀ AWS S3 PRESIGNED URL

## 1. Bài toán: Nút thắt cổ chai băng thông (Bandwidth Bottleneck)

Khi ứng dụng FindKids Chore yêu cầu trẻ em chụp ảnh việc nhà gửi cho phụ huynh duyệt, luồng xử lý thông thường sẽ là:

**Luồng truyền thống (Xấu):**
`Mobile App -> (Gửi file ảnh 5MB) -> NestJS Server -> (Tải file ảnh 5MB lên) -> AWS S3`

**Vấn đề của luồng này:**

- **Nghẽn Băng thông (Bandwidth):** Cùng lúc có 1,000 trẻ em nộp bài. Server phải mở 1,000 luồng mạng để nhận 5,000 MB (5 GB) ảnh từ điện thoại, sau đó lại phải mở tiếp 1,000 luồng để đẩy 5 GB đó lên S3. Server dễ dàng sập mạng.
- **Nghẽn RAM (Memory):** File ảnh tải lên thường phải được lưu vào RAM (Memory Buffer) hoặc ổ cứng tạm của Server trước khi đẩy tiếp lên S3. Việc này gây quá tải (OOM - Out of Memory).
- **Chi phí (Cost):** Tốn tiền trả cho băng thông In/Out của con Server.

## 2. Giải pháp: Kiến trúc Direct Upload phi tập trung

**Luồng mới (Chuẩn thiết kế Hệ thống lớn):**
`Mobile App -> (Xin quyền 1KB) -> NestJS Server`
`NestJS Server -> (Cấp chữ ký Presigned URL) -> Mobile App`
`Mobile App -> (Gửi thẳng file ảnh 5MB) -> AWS S3`

Với kiến trúc này, Server Backend (NestJS) KHÔNG BAO GIỜ chạm vào file ảnh. Server chỉ đóng vai trò là **Người gác cổng cấp giấy phép**.

## 3. Presigned URL là gì và hoạt động ra sao?

AWS S3 mặc định khóa toàn bộ quyền tải lên (Bucket Private) để bảo vệ dữ liệu.
Tuy nhiên, bằng thư viện `@aws-sdk/s3-request-presigner`, Server (nắm giữ Secret Key của AWS) có quyền **Ký tên (Sign)** một đường link đặc biệt.

- Đường link này chứa thông tin: "Cho phép ai đó tải 1 file ảnh vào thư mục `avatars/` trong vòng đúng 15 phút kể từ bây giờ".
- Mobile App nhận được link này, dùng phương thức `PUT` để đẩy thẳng file nhị phân (Binary) lên link đó.
- S3 sẽ kiểm tra chữ ký do Server cấp, nếu đúng thời hạn 15 phút, nó cho phép lưu file thành công.

## 4. Ưu điểm tuyệt đối

- **Zero-Load Backend:** Server NestJS rảnh rang hoàn toàn, chỉ trả về chuỗi text nhỏ (URL) mất 5ms. Khả năng chịu tải tăng lên hàng trăm lần.
- **Bảo mật:** Không ai có thể upload bừa bãi vì link chỉ sống được 15 phút và được ký bảo mật (HMAC-SHA256).
- **Giảm Chi phí:** Upload trực tiếp vào S3 không tốn phí băng thông truyền tải qua Server trung gian.
- **Tốc độ Upload cực nhanh:** Trực tiếp từ người dùng đến hạ tầng mạng CDN khổng lồ của AWS.
