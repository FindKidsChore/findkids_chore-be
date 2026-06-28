# TỔNG KẾT VÀ THUYẾT TRÌNH TÍNH NĂNG: FASTAPI AI SERVICE (gRPC)

## Phần 1: Danh sách các File đã tạo/chỉnh sửa

- `[NEW] apps/fastapi-ai/app/grpc_server/ai_service.py`: Triển khai class `AiServiceServicer` chứa logic phân tích ảnh bằng AI (hiện tại là Mock data).
- `[NEW] apps/fastapi-ai/app/grpc_server/ai_pb2.py & ai_pb2_grpc.py`: Các file Python stubs được tự động sinh ra từ file `ai.proto` bằng công cụ `grpcio-tools`.
- `[MODIFY] apps/fastapi-ai/main.py`: Khởi tạo và chạy ngầm gRPC Server trên cổng 50051 thông qua event `startup` của FastAPI, đồng thời thiết lập lại `sys.path` để import đúng các file gRPC.
- `[MODIFY] apps/nestjs-core/src/modules/chore/chore.module.ts`: Đăng ký `ClientsModule` để kết nối gRPC Client tới cổng 50051.
- `[NEW] apps/nestjs-core/src/modules/chore/interfaces/ai-service.interface.ts`: Khai báo Interface `AiService` cho TypeScript (ánh xạ từ protobuf).
- `[MODIFY] apps/nestjs-core/src/modules/chore/chore.service.ts`: Inject gRPC Client, gọi phương thức `analyzeChoreImage` bằng `firstValueFrom` (RxJS), và xử lý kết quả để tự động duyệt/từ chối việc nhà, kèm theo cơ chế Fallback chống lỗi.

## Phần 2: Luồng tương tác (Flow & Architecture)

### 2.1. Sơ đồ Tuần tự (Sequence Diagram)

```mermaid
sequenceDiagram
    participant K as Kid (Mobile App)
    participant N as NestJS (ChoreService)
    participant F as FastAPI (gRPC Server - port 50051)
    participant DB as PostgreSQL

    K->>N: PUT /chores/:id/submit (kèm proofImageUrl)
    alt aiReview == false
        N->>DB: Update status = WAITING_APPROVAL
        N-->>K: Trả kết quả chờ duyệt thủ công
    else aiReview == true
        N->>F: Gọi gRPC: AnalyzeChoreImage(image_url, chore_type)
        note over F: AiServiceServicer phân tích ảnh (Mock/YOLO)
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

### 2.2. Chi tiết Luồng Thực thi

1. **Khởi động Server FastAPI:** Trong file `main.py`, chúng em sử dụng `grpc.aio.server()` để tạo ra một máy chủ gRPC bất đồng bộ. Sau đó gọi hàm `ai_pb2_grpc.add_AiServiceServicer_to_server(AiServiceServicer(), server)` để liên kết class logic của chúng em vào máy chủ này. Cuối cùng, `server.start()` được đặt trong event `@app.on_event("startup")` để chạy song song với luồng HTTP của FastAPI mà không gây nghẽn (blocking).
2. **Kích hoạt từ NestJS:** Trẻ em gọi API `PUT /chores/:id/submit`. Backend NestJS (`ChoreService`) kiểm tra nếu `aiReview = true`, nó sẽ chuẩn bị gọi AI.
3. **Gửi Request gRPC (Client-side):** NestJS đóng gói `image_url` và `chore_type` thành Binary Payload. Thông qua `ClientGrpc` và RxJS `firstValueFrom`, nó gửi đi một request đồng bộ tới cổng 50051 của FastAPI.
4. **Phân tích AI (Server-side):** Tại FastAPI, phương thức `AnalyzeChoreImage` thuộc class `AiServiceServicer` sẽ tự động được trigger khi có request gRPC bay tới. Nó trích xuất `request.image_url`, chạy logic phân tích (hiện tại Mock: 80% hợp lệ, 20% không đạt) và trả về object `ai_pb2.AnalyzeResponse(success, score, feedback)`.
5. **Xử lý Kết quả (NestJS Core):**
   - **Thành công (`success = true`):** NestJS kích hoạt Database Transaction để tự động chuyển status chore thành `APPROVED` và cộng sao thưởng cho bé.
   - **Thất bại (`success = false`):** Chuyển status chore thành `REJECTED`, ghi lại `feedback` của AI để bé xem lại và làm lại.
   - **Cơ chế Fallback (Chống đứt gãy):** Toàn bộ lời gọi gRPC được bọc trong `try-catch`. Nếu FastAPI sập nguồn, quá tải hoặc mất kết nối (Timeout), NestJS sẽ bắt lỗi và âm thầm chuyển chore về trạng thái `WAITING_APPROVAL` để phụ huynh duyệt bằng tay, đảm bảo ứng dụng không bao giờ bị Crash.

## Phần 3: Kịch bản Thuyết trình trước Hội đồng (Presentation Pitch)

**Kính thưa Hội đồng,**
Một trong những thách thức lớn nhất của hệ thống là làm sao tự động hóa việc chấm điểm công việc nhà bằng AI mà không làm chậm hệ thống Backend chính. Giải pháp của chúng em chính là **FastAPI AI Service**.

**1. Vấn đề đặt ra (Problem):**
Việc xử lý hình ảnh và chạy các Model Computer Vision (như YOLO, ResNet) thường tiêu tốn rất nhiều tài nguyên (CPU/GPU) và thời gian. Nếu chúng ta nhúng trực tiếp code AI (thường viết bằng Python) vào hệ thống Backend NestJS (Node.js), nó sẽ gây thắt cổ chai (bottleneck), làm treo toàn bộ các API khác của ứng dụng.

**2. Cách giải quyết (Solution):**
Chúng em áp dụng kiến trúc **Microservices (Dịch vụ vi mô)**, tách biệt hoàn toàn module AI ra thành một service độc lập viết bằng Python (`fastapi-ai`). Python là ngôn ngữ số 1 cho AI/Machine Learning, sở hữu hệ sinh thái thư viện khổng lồ.
Service này sẽ chạy độc lập, nhận đường link hình ảnh do trẻ em tải lên, phân tích độ sạch sẽ/ngăn nắp, và báo kết quả "Đạt" hay "Không Đạt" về cho hệ thống lõi.

**3. Điểm nhấn Công nghệ (Technical Highlights):**

- **Giao thức gRPC & Protobuf:** Thay vì dùng HTTP/REST API thông thường để giao tiếp giữa 2 service, chúng em đã chọn **gRPC**. Dữ liệu được mã hóa thành nhị phân (Binary) qua **Protocol Buffers (Protobuf)**, giúp tốc độ truyền tải nhanh gấp 7-10 lần so với JSON/REST thông thường, cực kỳ tối ưu cho giao tiếp nội bộ Server-to-Server.
- **Asynchronous gRPC Server trong FastAPI:** Chúng em không chạy gRPC server dưới dạng một tiến trình blocking (chặn) truyền thống, mà nhúng nó vào luồng bất đồng bộ (`asyncio`) của FastAPI. Điều này cho phép service vừa có thể cung cấp các REST API thông thường (như health check), vừa phục vụ gRPC tốc độ cao trên cùng một phiên làm việc mà không xung đột tài nguyên.

**4. Kết quả (Outcome & Future Work):**
Hệ thống hiện tại đã thiết lập thành công "đường cao tốc" gRPC nối liền NestJS và FastAPI. Trong giai đoạn bảo vệ tới, chúng em chỉ cần "plug" (cắm) model Vision thực tế vào hàm `AnalyzeChoreImage` là hệ thống tự động duyệt ảnh sẽ hoạt động hoàn hảo mà không phải sửa đổi thêm kiến trúc.
Em xin cảm ơn!
