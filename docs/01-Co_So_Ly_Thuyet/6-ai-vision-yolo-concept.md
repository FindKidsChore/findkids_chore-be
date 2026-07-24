# CÔNG NGHỆ AI VISION & MÔ HÌNH NHẬN DIỆN YOLO

## 1. Bài toán: Giải quyết "Cú lừa" của trẻ em

Trong dự án FindKids Chore, một trong những tính năng cốt lõi là trẻ em phải chụp ảnh nộp minh chứng sau khi hoàn thành việc nhà (Ví dụ: Chụp ảnh cái giường đã gấp gọn) để nhận điểm Thưởng (Sao).
**Vấn đề phát sinh:** Nếu bé lười biếng, bé có thể chụp một bức tường trống hoặc chụp đại một cái bàn để nộp cho ba mẹ. Ba mẹ bận rộn nhiều khi không có thời gian xem xét kỹ từng bức ảnh và lỡ tay bấm "Duyệt".

## 2. Giải pháp: Sử dụng Thị giác Máy tính (Computer Vision)

Hệ thống được tích hợp một "con mắt AI" để tự động đánh giá bức ảnh nộp lên. Ngay khi bức ảnh được đẩy lên hệ thống, AI sẽ quét qua và phân tích xem trong bức ảnh đó **THỰC SỰ CHỨA NHỮNG ĐỒ VẬT GÌ**.
Ví dụ: Trẻ nộp việc "Dọn giường", AI phải quét và xác nhận trong ảnh thực sự có "Cái giường" (Bed) với độ chính xác cao. Nếu không, AI lập tức từ chối và cảnh báo trẻ nộp sai ảnh.

## 3. YOLO (You Only Look Once) là gì?

Nhóm dự án lựa chọn sử dụng thuật toán **YOLOv8** (phiên bản tiên tiến nhất hiện nay của dòng YOLO).

- **YOLO (You Only Look Once):** Dịch sát nghĩa là "Chỉ cần nhìn một lần". Trong khi các mô hình AI cũ (như R-CNN) phải quét bức ảnh qua nhiều giai đoạn rất mất thời gian, YOLO chỉ cần cho bức ảnh đi qua mạng nơ-ron (Neural Network) đúng **MỘT LẦN DUY NHẤT** là có thể vẽ ngay ra được tọa độ (Bounding Box) của các vật thể và tên gọi của chúng.
- Tốc độ xử lý của YOLO cực kỳ đáng kinh ngạc, có thể quét theo thời gian thực (Real-time).

## 4. Kiến trúc triển khai AI trong dự án

Hệ thống AI không chạy trên NestJS (vì Node.js xử lý số liệu ma trận rất chậm), mà được thiết kế thành một Microservice riêng biệt viết bằng **Python (FastAPI)**.

### Luồng xử lý kỹ thuật:

1. **Pre-processing (Tiền xử lý ảnh):** Điện thoại truyền chuỗi ảnh định dạng Base64 lên NestJS. NestJS gửi nguyên khối Binary đó qua kênh gRPC tốc độ cao sang FastAPI (Python). Tại đây, ảnh được thư viện `OpenCV` (hoặc `Pillow`) giải mã và thu nhỏ (resize) về kích thước chuẩn (thường là 640x640) để AI chạy nhanh hơn.
2. **Inference (Chạy suy luận):** Ảnh được đưa vào Model YOLOv8 (đã được load sẵn trên RAM bằng thư viện `ultralytics`). Mạng nơ-ron thực hiện tính toán và trả ra danh sách các đồ vật nhận diện được.
3. **Business Logic (Đối chiếu yêu cầu):** Python check xem danh sách đồ vật AI vừa nhìn thấy có khớp với yêu cầu của việc nhà không (Dọn giường -> Phải có Bed).
4. **Trả kết quả:** FastAPI gửi ngược kết quả (Khớp/Không khớp và Độ tự tin Confidence) về cho NestJS.

```mermaid
graph LR
    A[Chụp ảnh việc nhà] --> B(NestJS API)
    B -->|Base64 qua gRPC| C{FastAPI Server}

    subgraph Python AI Engine
    C -->|Tiền xử lý| D(OpenCV Resize)
    D --> E((YOLOv8 Model))
    E -->|Bóc tách Object| F[Phân tích Logic]
    end

    F -->|Trả kết quả True/False| B
    B --> G[Báo cáo lên App]
```

## 5. Tóm tắt điểm sáng công nghệ để báo cáo

- Tích hợp thành công **Deep Learning (Học sâu)** vào một bài toán thực tiễn của cuộc sống (Kiểm duyệt tính trung thực).
- Ứng dụng **Microservices & gRPC** để cách ly phần xử lý AI nặng nhọc ra khỏi hệ thống Core API, giúp ứng dụng không bao giờ bị giật lag khi nhiều bé cùng nộp ảnh lúc cao điểm.
- Sử dụng thuật toán tiên tiến (YOLOv8) đảm bảo thời gian xử lý ảnh chỉ mất vài chục mili-giây trên mỗi request.
