# Code Flow - Direct Upload via Presigned URLs (AWS S3 + CloudFront CDN)

Tài liệu này mô tả chi tiết luồng mã nguồn xử lý cấp quyền Upload trực tiếp từ Máy khách (Client) lên AWS S3 không thông qua server trung gian.

## 1. Định nghĩa DTO nhận Request & Trả về Response

- Định nghĩa mảng danh sách `files: [{ fileType }]` và `folder` trong `PresignedUrlsDto`.
  - [upload.dto.ts:L8-L17](file:///e:/FC/FINDKIDS_CHORE-BE/apps/nestjs-core/src/modules/upload/dto/upload.dto.ts#L8-L17)
- Định nghĩa mảng kết quả trả về `data: [{ uploadUrl, fileUrl }]` trong `PresignedUrlsResponseDto`.
  - [upload.dto.ts:L19-L30](file:///e:/FC/FINDKIDS_CHORE-BE/apps/nestjs-core/src/modules/upload/dto/upload.dto.ts#L19-L30)

## 2. Xử lý Tạo Chữ Ký AWS S3 Presigned URL tại UploadService

- Bước 1: Khởi tạo `S3Client` với credentials và cấu hình CloudFront CDN.
  - [upload.service.ts:L15-L34](file:///e:/FC/FINDKIDS_CHORE-BE/apps/nestjs-core/src/modules/upload/upload.service.ts#L15-L34)
- Bước 2: Hàm `generatePresignedUrls` kiểm tra mảng `files` và định dạng `image/*`.
  - [upload.service.ts:L40-L55](file:///e:/FC/FINDKIDS_CHORE-BE/apps/nestjs-core/src/modules/upload/upload.service.ts#L40-L55)
- Bước 3: Kiểm tra `category`, `targetUserId`, `choreId` để sinh đường dẫn S3 Key phân cấp chuẩn hóa:
  - Profile Avatar: `avatars/users/<user_id>/avatar-<timestamp>.<ext>`
  - Chore Icon: `avatars/chores/<chore_id>/icon-<timestamp>.<ext>`
  - Chore Proof: `chores/users/<user_id>/tasks/<chore_id>/proof-<timestamp>.<ext>`
  - [upload.service.ts:L66-L81](file:///e:/FC/FINDKIDS_CHORE-BE/apps/nestjs-core/src/modules/upload/upload.service.ts#L66-L81)
- Bước 4: Gọi `getSignedUrl` với thời hạn 15 phút (900s) và ghép URL CloudFront CDN.
  - [upload.service.ts:L83-L100](file:///e:/FC/FINDKIDS_CHORE-BE/apps/nestjs-core/src/modules/upload/upload.service.ts#L83-L100)

## 3. Expose API REST Endpoint tại UploadController

- Tiếp nhận HTTP Request `POST /api/v1/upload/presigned-urls` với JWT Auth Guard.
  - [upload.controller.ts:L28-L47](file:///e:/FC/FINDKIDS_CHORE-BE/apps/nestjs-core/src/modules/upload/upload.controller.ts#L28-L47)
