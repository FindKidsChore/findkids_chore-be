# Code Flow - Direct Upload via Presigned URLs (AWS S3 + CloudFront CDN)

Tài liệu này mô tả chi tiết luồng mã nguồn xử lý cấp quyền Upload trực tiếp từ Máy khách (Client) lên AWS S3 không thông qua server trung gian.

## 1. Định nghĩa DTO nhận Request & Trả về Response

- Định nghĩa mảng danh sách `files: [{ fileType }]` và `folder` trong `PresignedUrlsDto`.
  - [upload.dto.ts:L8-L17](../../../apps/nestjs-core/src/modules/upload/dto/upload.dto.ts#L8-L17)
- Định nghĩa mảng kết quả trả về `data: [{ uploadUrl, fileUrl }]` trong `PresignedUrlsResponseDto`.
  - [upload.dto.ts:L19-L30](../../../apps/nestjs-core/src/modules/upload/dto/upload.dto.ts#L19-L30)

## 2. Xử lý Tạo Chữ Ký AWS S3 Presigned URL tại UploadService

- Bước 1: Khởi tạo `S3Client` với credentials và cấu hình CloudFront CDN.
  - [upload.service.ts:L15-L34](../../../apps/nestjs-core/src/modules/upload/upload.service.ts#L15-L34)
- Bước 2: Hàm `generatePresignedUrls` kiểm tra mảng `files` và định dạng `image/*`.
  - [upload.service.ts:L40-L55](../../../apps/nestjs-core/src/modules/upload/upload.service.ts#L40-L55)
- Bước 3: Kiểm tra `category`, `targetUserId`, `choreId` để sinh đường dẫn S3 Key phân cấp chuẩn hóa:
  - Profile Avatar: `avatars/users/<user_id>/avatar-<timestamp>.<ext>`
  - Chore Icon: `avatars/chores/<chore_id>/icon-<timestamp>.<ext>`
  - Chore Proof: `chores/users/<user_id>/tasks/<chore_id>/proof-<timestamp>.<ext>`
  - [upload.service.ts:L66-L81](../../../apps/nestjs-core/src/modules/upload/upload.service.ts#L66-L81)
- Bước 4: Gọi `getSignedUrl` với thời hạn 15 phút (900s) và ghép URL CloudFront CDN.
  - [upload.service.ts:L83-L100](../../../apps/nestjs-core/src/modules/upload/upload.service.ts#L83-L100)

## 3. Expose API REST Endpoint tại UploadController

- Tiếp nhận HTTP Request `POST /api/v1/upload/presigned-urls` với JWT Auth Guard.
  - [upload.controller.ts:L28-L47](../../../apps/nestjs-core/src/modules/upload/upload.controller.ts#L28-L47)

## Thư viện sử dụng (NPM Packages)

- **`@aws-sdk/client-s3`**: Giao tiếp trực tiếp với dịch vụ lưu trữ Amazon S3. Được dùng để khởi tạo `S3Client` với cấu hình bảo mật IAM và quản lý thao tác với Bucket ảnh minh chứng, avatar.
- **`@aws-sdk/s3-request-presigner`**: Đóng vai trò hạt nhân trong luồng Upload phi tập trung (Direct Upload). Thay vì Client tải ảnh lên Server Backend (gây ngốn băng thông và RAM server), thư viện này dùng Private Key để sinh (Sign) một Presigned URL cấp quyền PUT tạm thời (15 phút). Máy khách (Mobile/Web) dùng link này đẩy luồng nhị phân (Binary Stream) thẳng lên đám mây AWS an toàn và siêu tốc.
