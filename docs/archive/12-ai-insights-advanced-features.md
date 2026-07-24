# TÀI LIỆU QUY HOẠCH CÁC TÍNH NĂNG AI INSIGHTS NÂNG CAO

Dựa trên nhu cầu cá nhân hóa và cung cấp giá trị thực tiễn cho phụ huynh, hệ thống AI Insights sẽ không dừng lại ở mức thống kê báo cáo (Descriptive Analytics) mà cần tiến tới mức Phân tích đề xuất (Prescriptive Analytics) và Cá nhân hóa (Personalization). Dưới đây là 4 tính năng lõi cần được phát triển cho module AI Insights:

## Tính năng 1: Phát hiện thói quen ngầm và Đưa ra lời khuyên giáo dục (Actionable Insights)

**Mô tả:** AI tự động phân tích lịch sử làm việc nhà của trẻ (Chore History & Log) để tìm ra các mẫu hình ẩn (hidden patterns) như: ngày nào làm tốt, ngày nào hay bỏ bê, chu kỳ năng lượng trong tuần.
**Ví dụ thực tế:**

> _"Anh/Chị ơi, AI nhận thấy bé A Tâm thường hoàn thành việc nhà rất tốt vào Thứ 2 và Thứ 3, nhưng đến Thứ 5 và Thứ 6 thì tỷ lệ bỏ bê lên tới 80%. Có vẻ như những ngày cuối tuần bé bị quá tải lịch học ở trường nên mệt mỏi. Anh/Chị nên giảm bớt việc nhà vào hai ngày này hoặc tăng giá trị phần thưởng để khích lệ con nhé!"_
> **Yêu cầu Kỹ thuật:**

- Chạy Batch job (Cronjob ban đêm) trên `nestjs-worker` quét dữ liệu trong tuần của tất cả các bé.
- Sử dụng thuật toán phân tích chuỗi thời gian hoặc gọi API sang LLM (như OpenAI/Gemini) truyền JSON data lịch sử để sinh ra nhận xét tự nhiên, lưu vào bảng `Insight` (loại `SUGGESTION` / `WARNING`).

## Tính năng 2: Cá nhân hóa lộ trình phát triển của trẻ (Personalization)

**Mô tả:** AI đóng vai trò như một người hướng dẫn, tự động đánh giá mức độ thành thạo của trẻ đối với các kỹ năng cụ thể dựa trên điểm số đánh giá từ AI Computer Vision (YOLO) và lịch sử hoàn thành.
**Ví dụ thực tế:**

> _"Bé A Tâm đã liên tục hoàn thành việc 'Rửa bát' trong 3 tuần liền với điểm số tuyệt đối. Bố mẹ có muốn thử thách con bằng một nhiệm vụ mới nâng cao hơn như 'Tự nấu món ăn đơn giản' để kích thích sự tự lập của con không?"_
> **Yêu cầu Kỹ thuật:**

- Thu thập điểm số tự động từ module AI Review (gRPC).
- Thiết lập hệ thống "Cây kỹ năng" (Skill Tree) ngầm định. Nếu `Streak >= 21` ngày và điểm số `YOLO_confidence > 0.85`, AI sẽ kích hoạt Trigger gợi ý mở khóa nhiệm vụ khó hơn.

## Tính năng 3: Gợi ý các quy tắc lặp (Recurrence Rules) thông minh

**Mô tả:** Giảm thiểu thao tác "nghĩ việc" cho phụ huynh (Cognitive Load). Khi phụ huynh thêm một bé mới vào ứng dụng, AI sẽ dựa vào độ tuổi, giới tính và dữ liệu chung (collaborative filtering) để đề xuất sẵn một lịch trình việc nhà tiêu chuẩn.
**Ví dụ thực tế:**

> _"Các gia đình có con 8 tuổi thường đặt lịch dọn góc học tập vào Thứ 4 và quét nhà vào Chủ Nhật, anh/chị có muốn áp dụng 1-click bộ khung lịch trình này không?"_
> **Yêu cầu Kỹ thuật:**

- Xây dựng bảng `ChoreTemplate` phân loại theo độ tuổi (`minAge`, `maxAge`).
- Thuật toán phân tích xu hướng đám đông (Trending Chores by Age) từ tập dữ liệu ẩn danh của toàn bộ các gia đình trên hệ thống.

## Tính năng 4: Phân tích cảm xúc của bé (Emotion Analysis)

**Mô tả:** Đánh giá thái độ và cảm xúc của trẻ khi tham gia làm việc nhà hoặc khi trò chuyện trên Chat Room (nếu có). Trẻ làm vì tự nguyện vui vẻ hay đang chống đối?
**Phương pháp thu thập:**

- Thông qua hình ảnh selfie cùng thành quả (AI soi biểu cảm khuôn mặt qua mô hình Face Emotion Recognition - FER).
- Thông qua nội dung đoạn chat phản hồi (VD: bé chat "Con mệt lắm không muốn làm đâu") => Sentiment Analysis (NLP).
  **Ví dụ thực tế:**

> _"Bé vừa hoàn thành việc quét nhà nhưng hình ảnh minh chứng cho thấy bé khá buồn bực. Trong tuần qua tần suất bé phản hồi tiêu cực tăng 30%. Bố mẹ hãy dành thời gian tâm sự cùng con nhé!"_
> **Yêu cầu Kỹ thuật:**

- Tích hợp thêm mô hình FER (Facial Emotion Recognition) vào `fastapi-ai` bên cạnh YOLOv8.
- Xử lý text Sentiment Analysis cho các đoạn tin nhắn trong `Socket.io` chat room (có thể dùng API Gemini/ChatGPT để chấm điểm cảm xúc).
