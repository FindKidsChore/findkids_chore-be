# QUY TẮC TRẢ VỀ API & XỬ LÝ LỖI (API & ERROR HANDLING STANDARDS)

Để đảm bảo tính nhất quán cho các client (Mobile/Web) khi tiêu thụ API, AI và Lập trình viên **BẮT BUỘC** phải tuân thủ các quy định sau khi phát triển REST API hoặc giao tiếp gRPC.

## 1. Cấu trúc Trả về (Response Format)

Mọi REST API Endpoint (dù xử lý thành công hay thất bại) đều phải trả về một cấu trúc JSON chuẩn hóa (thông qua Interceptor đã định nghĩa):

```json
{
  "success": true,
  "data": { ... },
  "message": "Operation successful",
  "meta": { "page": 1, "total": 10 } // (Tùy chọn cho Pagination)
}
```

- **BẮT BUỘC:** Trường `message` luôn luôn phải được viết bằng **Tiếng Anh** (English) cho mọi Response và Exception.
- Không bao giờ trả về trực tiếp mảng `[]`, boolean `true/false`, hay chuỗi `"string"` từ Controller.
- Luôn sử dụng các lớp Wrapper hoặc Interceptor có sẵn của hệ thống để đồng bộ cấu trúc đầu ra.

## 2. Quản lý Ngoại lệ (Exception Handling)

- **Tuyệt đối không** ném lỗi bằng cách thủ công `throw new Error()`.
- **Luôn luôn** sử dụng các Exception chuẩn của NestJS như `BadRequestException`, `NotFoundException`, `UnauthorizedException` hoặc các Custom Exception Class.
- Hạn chế tối đa việc dùng `try/catch` lẻ tẻ trong Controller. Hãy ném lỗi từ Service để **Global Exception Filter** tự động bắt và định dạng lại lỗi chuẩn xác.
- **Xử lý Lỗi gRPC:** Khi Microservice qua gRPC ném lỗi (ví dụ mã `status.NOT_FOUND`), API Gateway/Service gọi bắt buộc phải bắt lỗi và chuyển đổi sang HTTP Exception tương ứng (HTTP 404) trước khi trả về cho Client.
