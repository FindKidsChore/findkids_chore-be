# TỔNG KẾT VÀ THUYẾT TRÌNH TÍNH NĂNG: AI VISION & MICROSERVICES (gRPC)

## Phần 1: Sơ đồ Kiến trúc Tổng thể (Visual Diagram)

Hệ thống được thiết kế theo chuẩn Polyglot Microservices (Đa ngôn ngữ).

- **NestJS (TypeScript):** Chuyên trách xử lý nghiệp vụ, API, Database, và Real-time socket vì khả năng xử lý I/O (Asynchronous) cực mạnh.
- **FastAPI (Python):** Chuyên trách xử lý AI, Image Processing vì hệ sinh thái Python (PyTorch/YOLO) là số 1 thế giới trong lĩnh vực Khoa học Dữ liệu.
- **gRPC (HTTP/2 + Protobuf):** Đóng vai trò làm đường truyền tốc độ cao giữa 2 ngôn ngữ.

### Sơ đồ Tuần tự (Sequence Diagram)

```mermaid
sequenceDiagram
    actor K as Kid (Mobile App)
    participant N as NestJS (ChoreService)
    participant F as FastAPI (gRPC Server - port 50051)
    participant DB as PostgreSQL

    K->>N: PUT /chores/:id/submit (kèm proofImageUrl)
    alt aiReview == false
        N->>DB: Update status = WAITING_APPROVAL
        N-->>K: Trả kết quả chờ duyệt thủ công
    else aiReview == true
        N->>F: Gọi gRPC: AnalyzeChoreImage(image_url, chore_type)
        note over F: AiServiceServicer phân tích ảnh (YOLOv8)
        F-->>N: Trả về AnalyzeResponse (success, score, feedback)

        alt success == true
            N->>DB: Transaction: Cập nhật APPROVED & Cộng sao
            N-->>K: Trả kết quả Thành công (Nhận thưởng ngay)
        else success == false
            N->>DB: Cập nhật REJECTED kèm parentFeedback
            N-->>K: Trả kết quả Thất bại (Yêu cầu làm lại)
        end
    end
```

### Chi tiết Luồng Thực thi

1. **Khởi động Server FastAPI:** Khởi tạo `grpc.aio.server()` bất đồng bộ trong event `@app.on_event("startup")` để chạy song song với luồng HTTP của FastAPI mà không gây nghẽn (blocking).
2. **Kích hoạt từ NestJS:** Trẻ em gọi API submit. Backend NestJS kiểm tra cờ `aiReview = true`.
3. **Gửi Request gRPC (Client-side):** NestJS đóng gói payload thành Binary qua Protocol Buffers. Thông qua `ClientGrpc` và RxJS `firstValueFrom`, nó gửi đi một request tới cổng 50051 của FastAPI.
4. **Phân tích AI (Server-side):** FastAPI nhận request nhị phân, giải mã, tải ảnh từ S3 URL và đưa qua mô hình YOLOv8 để phân tích và trả về điểm số (score).
5. **Cơ chế Fallback (Chống đứt gãy):** Toàn bộ lời gọi gRPC được bọc trong `try-catch`. Nếu FastAPI sập nguồn, quá tải hoặc mất kết nối (Timeout), NestJS sẽ bắt lỗi và âm thầm chuyển chore về trạng thái `WAITING_APPROVAL` để phụ huynh duyệt bằng tay, đảm bảo ứng dụng không bao giờ bị Crash.

## Phần 2: Kịch bản Thuyết trình (Pitch)

**Kính thưa Hội đồng,**
Một trong những thách thức lớn nhất của hệ thống Gamification hướng đến trẻ em là vòng lặp khen thưởng (Reward Loop) phải diễn ra lập tức. Việc chờ đợi phụ huynh đi làm về mới duyệt việc nhà sẽ làm mất đi động lực của trẻ. Lời giải của chúng em chính là **Hệ thống Trí tuệ nhân tạo (AI - YOLOv8)** chấm điểm tự động.

**1. Vấn đề đặt ra (Problem):**
Việc xử lý hình ảnh và chạy các Model Computer Vision thường tiêu tốn rất nhiều tài nguyên. Nếu chúng ta nhúng trực tiếp code AI (Python) vào hệ thống Backend NestJS (Node.js), nó sẽ gây thắt cổ chai (bottleneck), làm treo toàn bộ các API khác của ứng dụng.

**2. Cách giải quyết (Solution):**
Chúng em áp dụng kiến trúc **Polyglot Microservices (Dịch vụ vi mô Đa ngôn ngữ)**, tách biệt hoàn toàn module AI ra thành một service độc lập viết bằng Python (`fastapi-ai`). Service này nhận đường link hình ảnh, quét ảnh tìm đồ vật/chứng cứ hoàn thành, và báo kết quả "Đạt" hay "Không Đạt" về cho hệ thống lõi. Nếu hệ thống AI gặp sự cố ngắt kết nối, luồng dữ liệu lập tức Fallback (rơi lại) về cơ chế chờ Phụ huynh duyệt thủ công, tuyệt đối không làm gián đoạn trải nghiệm người dùng.

**3. Điểm nhấn Công nghệ (Technical Highlights):**

- **Giao thức gRPC & Protobuf:** Thay vì dùng HTTP/REST API thông thường để giao tiếp giữa 2 service, chúng em đã chọn **gRPC**. Dữ liệu được mã hóa thành nhị phân (Binary) qua **Protocol Buffers (Protobuf)**, giúp tốc độ truyền tải nhanh gấp 7-10 lần so với JSON/REST thông thường, cực kỳ tối ưu cho giao tiếp nội bộ Server-to-Server.
- **Asynchronous gRPC Server trong FastAPI:** Chúng em không chạy gRPC server dưới dạng một tiến trình blocking (chặn) truyền thống, mà nhúng nó vào luồng bất đồng bộ (`asyncio`) của FastAPI. Điều này cho phép service vừa có thể phục vụ REST API thông thường, vừa phục vụ gRPC tốc độ cao trên cùng một phiên làm việc mà không xung đột tài nguyên.

**4. Kết quả (Outcome & Future Work):**
Việc kết hợp "Đường cao tốc gRPC" và "Bộ não YOLOv8" đã tạo ra một luồng Auto-Approve hoàn mỹ. Trong tương lai, chúng em sẽ tiến hành Data Labeling để Train lại model YOLOv8 với độ chính xác cao hơn, nhận diện chuyên biệt các đồ vật trong gia đình Việt Nam.
Em xin cảm ơn!
