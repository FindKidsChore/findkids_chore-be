# WORKFLOW: QUY TRÌNH GHI CHÚ BỐI CẢNH API & MODULE (FEATURE CONTEXT)

## 1. Mô tả Module

- **Module:** `shared/filters` và `shared/constants`
- **Nhiệm vụ chính:** Cung cấp cơ chế lọc lỗi toàn cục (Global Exception Filter) để bắt tất cả các ngoại lệ (`HttpException`) được ném ra từ ứng dụng, đồng thời cung cấp nền tảng xử lý Đa ngôn ngữ (i18n) và kiểm soát lỗi dựa trên môi trường phát triển (Dev vs Prod).

## 2. Luồng Dữ liệu (Data Flow)

- **Đầu vào:** Bất kỳ service hoặc controller nào thực thi câu lệnh `throw new HttpException("ERROR_CODE")` (hoặc các class con như `NotFoundException`, `BadRequestException`).
- **Xử lý:**
  - Filter `HttpExceptionFilter` sẽ tóm lỗi.
  - Sử dụng `ConfigService` để lấy môi trường (`NODE_ENV`).
  - Dùng môi trường làm khóa (Key) để truy xuất vào từ điển `ERROR_MESSAGES.DEV` hoặc `ERROR_MESSAGES.PROD` bên trong file `error-messages.constant.ts`.
- **Đầu ra:** Trả về cho Client (Frontend) qua giao thức REST (HTTP) một đối tượng JSON chuẩn hóa, chứa message đã được dịch sang ngôn ngữ tương ứng.

## 3. Những lưu ý kỹ thuật (Gotchas/Security)

- **Không bao giờ dùng thông báo cứng ở Service:** Cấm ném lỗi bằng Text thô (VD: `throw new NotFoundException("Kid is not found")`). BẮT BUỘC dùng Error Code hằng số (VD: `NOT_FOUND_KID`).
- **i18n (Đa ngôn ngữ):** File `error-messages.constant.ts` là cơ sở để sau này có thể chèn thêm ngôn ngữ (ví dụ: `VI_MESSAGES`, `EN_MESSAGES`) dựa vào Header `Accept-Language` thay vì chỉ dựa vào `NODE_ENV`.
- **Bảo mật (Security):** Môi trường `PROD` sẽ che dấu đi các thông tin stacktrace nhạy cảm, trong khi `DEV` sẽ in ra Logger đầy đủ để dễ dàng debug.

## 4. Tình trạng (TODOs)

- Hiện tại mới chỉ hỗ trợ chia thông báo theo 2 mảng `DEV` và `PROD` (mặc định Tiếng Anh).
- **Tương lai (Future work):** Cần chuyển đổi `ERROR_MESSAGES` sang một kiến trúc i18n chuyên dụng hơn (như `nestjs-i18n`) nếu hệ thống cần hỗ trợ nhiều hơn 2 ngôn ngữ song song, và lấy ngôn ngữ từ `ctx.getRequest().headers['accept-language']`.
