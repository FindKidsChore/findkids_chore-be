# UPLOAD MODULE CONTEXT

## 1. Mô tả Module

Module `UploadService` quản lý nghiệp vụ cấp quyền tải lên tệp tin media (ảnh đại diện, icon việc nhà, ảnh minh chứng) trực tiếp từ ứng dụng Client lên lưu trữ đám mây AWS S3 thông qua cơ chế **Presigned URL**, giúp bóc tách hoàn toàn dữ liệu tệp tin dung lượng lớn khỏi Server NestJS và tối ưu hiệu năng băng thông.

## 2. Luồng Dữ liệu (Data Flow)

- **Xin cấp Presigned URL (`POST /api/v1/upload/presigned-urls`)**:
  - Client gửi danh sách tệp cần tải lên kèm danh mục (`category`), ID người dùng mục tiêu (`targetUserId`), và ID nhiệm vụ (`choreId`).
  - Server NestJS gọi AWS S3 SDK (`getSignedUrl` với `PutObjectCommand`), sinh URL tải lên có thời hạn 15 phút (900 giây).
  - Server tự động tính toán đường dẫn lưu trữ S3 Key phân cấp chuẩn hóa theo các nhóm danh mục:
    - **Profile Avatar**: `avatars/users/<user_id>/avatar-<timestamp>.<ext>`
    - **Chore Icon**: `avatars/chores/<chore_id>/icon-<timestamp>.<ext>`
    - **Chore Proof**: `chores/users/<user_id>/tasks/<chore_id>/proof-<timestamp>.<ext>`
    - **Chat Media (Audio, Image, Video)**: `chat/threads/<thread_id>/<media_type>/<timestamp>.<ext>`
  - Server trả về cặp URL: `uploadUrl` (Presigned PUT URL dùng để upload) và `fileUrl` (CloudFront CDN URL chính thức dùng để lưu DB).
- **Upload dữ liệu trực tiếp**:
  - Client gọi HTTP `PUT` với binary data của tệp đẩy trực tiếp lên `uploadUrl` của AWS S3 mà không đi qua NestJS.

## 3. Những lưu ý kỹ thuật (Gotchas/Security)

- **Mime Type Validation**: Chỉ chấp nhận các loại hình ảnh có `fileType` bắt đầu bằng `image/` (`image/jpeg`, `image/png`, `image/webp`, `image/gif`).
- **CloudFront CDN Integration**: Tự động ghép miền CloudFront CDN nếu biến môi trường `CLOUDFRONT_URL` được cấu hình, giúp tăng tốc độ tải ảnh cho ứng dụng di động trên toàn cầu.
- **Thời hạn URL**: Presigned URL chỉ có hiệu lực 15 phút để đảm bảo an ninh, tránh việc lộ URL bị tải lén dữ liệu bất hợp pháp lên S3 Bucket.

## 4. Tình trạng (TODOs)

- **ĐÃ XONG**: Triển khai đầy đủ `UploadService`, `UploadController`, DTOs validation và tích hợp AWS S3 Request Presigner (`@aws-sdk/s3-request-presigner`).
- **ĐÃ XONG (Mới nhất)**: Bổ sung các trường `category`, `targetUserId`, `choreId` trong `PresignedUrlsDto` và chuẩn hóa cấu trúc thư mục S3 Key phân cấp sạch sẽ cho Avatar người dùng, Icon nhiệm vụ và Ảnh minh chứng làm việc nhà.

## Tiêu chuẩn Code (JSDoc)

- Bắt buộc phải có bình luận JSDoc cho tất cả các Controller và Service.
- Chú thích rõ ràng tham số (@param), kết quả trả về (@returns) và ngoại lệ (@throws) để đảm bảo chất lượng tài liệu nội bộ và quá trình sinh Swagger tự động.
