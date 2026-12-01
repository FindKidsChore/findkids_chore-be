# TÌM HIỂU VỀ BULLMQ & KIẾN TRÚC HÀNG ĐỢI (MESSAGE QUEUE)

## 1. Bài toán: Nút thắt cổ chai (Bottleneck)

Giả sử có 10,000 phụ huynh cùng bấm nút "Duyệt việc nhà" cho con mình trong cùng một thời điểm 8 giờ tối.
Mỗi lần duyệt, hệ thống Backend phải làm 2 việc:

1. Cộng sao vào Database (Rất nhanh, tốn ~10 mili-giây).
2. Gọi API của Resend để gửi Email và API của Firebase để Push Notification (Rất chậm, tốn ~2 đến 3 giây vì phải đi ra ngoài mạng Internet, phụ thuộc vào đường truyền tới Google).

**Hậu quả nếu code kiểu đồng bộ (Synchronous):**
User bấm nút "Duyệt" -> App xoay xoay chờ (loading) suốt 3 giây -> Mới hiện thông báo "Thành công".
Quá trình này làm Backend kẹt cứng, CPU và RAM bị nghẽn (Block Event Loop) vì phải đứng đợi mạng Internet trả lời. App trở nên giật lag thảm hại.

## 2. Giải pháp: Hàng đợi (Message Queue)

Triết lý của hàng đợi rất đơn giản: **"Chỉ làm việc quan trọng trước, việc phụ vứt vào sọt, tí rảnh làm sau"**.

Ở đây, việc quan trọng là **Lưu Database** và **Báo cho User biết đã thành công**. Việc phụ tốn thời gian là **Gửi Email/Push**.

### BullMQ là gì?

- BullMQ là một thư viện quản lý Hàng đợi (Queue) xịn xò nhất trong hệ sinh thái NodeJS.
- Nó sử dụng **Redis** (một hệ quản trị CSDL lưu trên RAM cực kỳ tốc độ) làm bộ nhớ để xếp hàng các công việc.

## 3. BullMQ hoạt động như thế nào trong dự án?

Hệ thống được chia làm 3 thành phần chính:

### A. Producer (Kẻ tạo việc)

Tại `NotificationService.ts`, thay vì gọi API gửi Email thẳng, ta biến nó thành Producer:
_"Này Redis, có 1 gói hàng tên là `send-email`, nội dung là OTP này, mày giữ hộ tao nhé!"_
Việc "quăng" gói hàng vào Redis chỉ tốn **1 mili-giây**. Sau đó Backend lập tức trả về cho App "Thành công rồi nhé!". App không còn bị giật lag!

### B. Redis (Sọt rác/Kho chứa)

Là nơi lưu trữ tạm các gói hàng (Jobs) được xếp thành một hàng dài (Queue). Nó đảm bảo nếu Server bị sập bất ngờ, các gói hàng vẫn nằm an toàn trong RAM, bật lại Server nó sẽ chạy tiếp, không bị mất data (Zero Data Loss).

### C. Consumer / Worker (Kẻ làm thuê)

Tại ứng dụng hoàn toàn tách biệt `apps/nestjs-worker`, ta khởi tạo một Worker (`NotificationProcessor.ts`). Nó giống như một nhân viên cần mẫn làm việc ở một tòa nhà khác, chỉ chuyên đứng canh ở cửa kho Redis.
Việc tách riêng quá trình xử lý nền ra một app độc lập giúp hệ thống đạt khả năng Scale cực mạnh: Ta có thể chạy 10 con Server API Gateway và 5 con Server Worker một cách hoàn toàn tách biệt.

- Nó mở kho Redis ra, lấy gói hàng đầu tiên.
- Nó thấy nhãn `send-email`.
- Lúc này, chính Worker sẽ là người chờ 3 giây để gọi API Resend/Firebase.
- Gửi xong, nó gạch tên gói hàng đó đi (Done) và bốc gói tiếp theo.

## 4. Tại sao lại cần Exponential Backoff?

Điều gì xảy ra nếu hôm đó đứt cáp quang biển, API Google bị sập?
Worker lấy thư ra gửi, bị lỗi! Lẽ ra nó sẽ ném thẳng lá thư vào thùng rác luôn (Failed). Nhưng không, nhờ BullMQ, ta cấu hình cơ chế **Retry** (thử lại):

- Lỗi lần 1 -> Đợi 2 giây sau gửi lại.
- Lỗi lần 2 -> Đợi 4 giây sau gửi lại.
- Lỗi lần 3 -> Đợi 8 giây sau gửi lại.
  (Thuật toán cứ nhân đôi thời gian chờ lên gọi là Exponential Backoff - giúp tránh spam dồn dập vào Google lúc họ đang sập).
  Nếu thử đến lần 3 vẫn lỗi, nó sẽ đẩy thư vào một kho lưu trữ riêng gọi là "Dead Letter Queue" để admin vào kiểm tra sau.

```mermaid
graph TD
    A[Phụ huynh (App)] -->|Click Duyệt| B(Backend API)
    B -->|10ms| C[(Database Postgres)]
    B -->|1ms| D[(Redis Queue)]
    B -.->|Phản hồi ngay tức thì| A

    subgraph Background Processing
    D -->|Bốc Job| E(BullMQ Worker)
    E -->|3000ms tốn thời gian| F{Firebase / Resend}
    F -- Lỗi mạng --> E
    E -.->|Đợi 2s rồi thử lại| E
    end
```
