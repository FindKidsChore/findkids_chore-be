# 04. Tiêu chuẩn Mã nguồn & Tài liệu nội bộ (Coding Standards)

Để đảm bảo hệ thống dễ bảo trì (Maintainable) và hỗ trợ tốt nhất cho việc làm việc nhóm (Teamwork) cũng như AI Assistant đọc hiểu code, toàn bộ mã nguồn Backend của dự án FindKids Chore phải tuân thủ nghiêm ngặt **Tiêu chuẩn JSDoc**.

## 1. JSDoc là gì?

JSDoc là một chuẩn viết comment (chú thích) trực tiếp vào mã nguồn JavaScript/TypeScript. Nó giúp tự động sinh ra tài liệu API và cung cấp thông tin cho các công cụ như VS Code hay AI (Copilot, Gemini) hiểu rõ về hàm đang được gọi.

## 2. Quy định bắt buộc trong dự án

Mọi Service, Controller, Processor, và Gateway trong dự án bắt buộc phải có JSDoc cho:

- **Khai báo Class (Class Level):** Mô tả tóm tắt vai trò của Class đó trong hệ thống.
- **Khai báo Hàm (Method Level):** Mô tả chi tiết chức năng của hàm.
- **Tham số (`@param`):** Giải thích rõ kiểu dữ liệu và ý nghĩa của từng tham số truyền vào.
- **Giá trị trả về (`@returns`):** Giải thích rõ cấu trúc dữ liệu trả về.
- **Ngoại lệ (`@throws`):** (Tùy chọn) Khai báo các lỗi có thể bị ném ra để hàm gọi biết cách try-catch.

## 3. Ví dụ Tiêu chuẩn JSDoc

```typescript
/**
 * Phân tích hình ảnh minh chứng việc nhà bằng mô hình AI (YOLOv8).
 * Gửi URL ảnh và loại công việc sang AI Microservice, nhận về kết quả đánh giá (Duyệt hay không, độ tin cậy).
 *
 * @param imageUrl - URL ảnh minh chứng (thường là link AWS S3 Presigned hoặc CloudFront).
 * @param choreType - Loại công việc nhà (ví dụ: LAU_NHA, RUA_BAT) để AI nạp model weight tương ứng.
 * @returns {Promise<AnalyzeImageResponse>} Kết quả phân tích (isApproved, confidence, message).
 */
async analyzeChoreImage(imageUrl: string, choreType: string): Promise<AnalyzeImageResponse> {
  // Logic here
}
```

## 4. Lợi ích khi đi bảo vệ đồ án

Việc tuân thủ JSDoc không chỉ giúp code gọn gàng mà còn là minh chứng mạnh mẽ trước Hội đồng bảo vệ về **Quy trình làm việc chuyên nghiệp (Professional Software Engineering Workflow)**. Nó chứng minh nhóm phát triển có tư duy bảo trì dài hạn, không viết code theo kiểu "chạy được là xong".
