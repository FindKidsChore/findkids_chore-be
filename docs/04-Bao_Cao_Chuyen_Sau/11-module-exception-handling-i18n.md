# Báo Cáo Chuyên Đề: Global Exception Filter & Cơ Chế Đa Ngôn Ngữ (i18n)

## 1. Danh sách các File đã tạo/chỉnh sửa

- **[NEW]** `apps/nestjs-core/src/shared/filters/http-exception.filter.ts`: Trái tim của hệ thống xử lý lỗi, nơi bắt mọi ngoại lệ HTTP trước khi chúng bay ra ngoài Client.
- **[NEW]** `apps/nestjs-core/src/shared/constants/error-messages.constant.ts`: Từ điển chứa toàn bộ các mã lỗi (Error Codes) và nội dung thông báo tương ứng cho môi trường DEV và PROD.
- **[NEW]** `apps/nestjs-core/src/shared/filters/context.md`: File tài liệu hóa bối cảnh của cơ chế xử lý lỗi.
- **[MODIFY]** `apps/nestjs-core/src/app.module.ts`: Đăng ký `HttpExceptionFilter` vào luồng Dependency Injection toàn cục thông qua token `APP_FILTER`.
- **[MODIFY]** 9 files Services/Controllers (như `shop.service.ts`, `chore.service.ts`, v.v.): Càn quét và thay thế toàn bộ chuỗi ký tự cứng (Hardcoded strings) bằng Hằng số lỗi.

## 2. Luồng tương tác (Flow & Architecture)

Luồng hoạt động của hệ thống giờ đây đã được quy chuẩn hóa thành một quy trình một chiều (One-way Flow) rất sạch sẽ:

1. **Phát sinh lỗi:** Khi Service phát hiện logic không hợp lệ (ví dụ: Không đủ sao để mua quà), nó sẽ chấm dứt bằng cách ném ra một Exception với **Mã lỗi tĩnh** (Ví dụ: `throw new BadRequestException('BAD_REQUEST_NOT_ENOUGH_STARS')`).
2. **Global Filter Can Thiệp:** Lỗi này không bị ném thẳng ra Frontend với dòng chữ khó hiểu `BAD_REQUEST_NOT_ENOUGH_STARS`. Nó sẽ bị `HttpExceptionFilter` chặn lại.
3. **Phân tích và Dịch thuật (i18n):** Filter sẽ dùng `ConfigService` để nhìn xem hệ thống đang chạy ở môi trường nào (`NODE_ENV`). Dựa vào đó, nó sẽ tra cứu mã lỗi trong file từ điển `error-messages.constant.ts`.
4. **Trả về Frontend:** Nếu tìm thấy, nó sẽ đóng gói thành một JSON Response gọn gàng và trả về cho Client.

> Sơ đồ Tuần tự của kiến trúc này có thể xem chi tiết tại: `docs/diagrams/UC_ExceptionHandling_i18n/sequence_diagram.puml`.

## 3. Kịch bản Thuyết trình trước Hội đồng (Presentation Pitch)

Chào mừng Hội đồng đến với phần trình bày về **"Kiến trúc Xử lý Ngoại lệ Tập trung và Đa ngôn ngữ (i18n)"**.

**Vấn đề đặt ra (Problem):**
Trong quá trình phát triển một hệ thống Backend phức tạp như FindKids Chore, chúng em gặp phải một "món nợ kỹ thuật" rất lớn: Các câu thông báo lỗi bị gõ "cứng" (Hardcoded) rải rác ở hàng trăm file Services khác nhau. Điều này dẫn đến hai vấn đề lớn: Thứ nhất, khi cần sửa chính tả một câu báo lỗi, lập trình viên phải đi tìm ở khắp mọi nơi. Thứ hai, hệ thống bị trói chặt vào một ngôn ngữ duy nhất, không có khả năng mở rộng đa ngôn ngữ (i18n) cho tương lai, và cũng không thể linh hoạt đổi thông báo dựa trên việc đang test ở Local hay đang chạy trên Production.

**Cách giải quyết (Solution):**
Thay vì để lỗi rơi tự do, chúng em đã áp dụng kiến trúc **Global Exception Filter**. Từ nay, khi phát hiện lỗi, tầng Service chỉ việc ném ra một Mã Định Danh (Error Code) duy nhất, ví dụ `NOT_FOUND_KID`. Lỗi này sẽ sục sạo lên trên và bị tóm gọn bởi một Phễu lọc toàn cục. Tại đây, phễu sẽ tự động dịch Mã Định Danh đó thành câu thông báo phù hợp nhất, tùy thuộc vào việc hệ thống đang chạy ở môi trường nào.

**Điểm nhấn Công nghệ (Technical Highlights):**
Điểm tinh tế nhất của thiết kế này là sự tuân thủ triệt để nguyên lý **Single Responsibility Principle (SRP - Trách nhiệm duy nhất)** trong SOLID. Tầng Service giờ đây hoàn toàn "mù chữ" về việc thông báo sẽ hiển thị như thế nào, nó chỉ biết bắt lỗi logic. Toàn bộ logic dịch thuật và định dạng JSON được dồn về đúng một nơi là Filter. Hơn nữa, chúng em không khởi tạo Filter bằng tay (manual instantiate) mà đăng ký nó thông qua token `APP_FILTER` của NestJS, giúp tận dụng tối đa sức mạnh của Dependency Injection.

**Kết quả & Tương lai (Outcome & Future work):**
Kết quả là code ở các tầng Service trở nên cực kỳ sạch và dễ đọc. Quan trọng nhất, cấu trúc Từ điển (Dictionary) mà chúng em thiết kế không chỉ giải quyết bài toán môi trường (DEV vs PROD), mà nó chính là bước đệm hoàn hảo để mở rộng Đa ngôn ngữ (i18n) sau này. Trong tương lai, chỉ cần chèn thêm một logic đọc header `Accept-Language` tại Filter, hệ thống có thể lập tức "nói" được hàng chục ngôn ngữ khác nhau mà không cần sửa lấy một dòng code nào ở tầng Service.

Xin cảm ơn Hội đồng đã lắng nghe!
