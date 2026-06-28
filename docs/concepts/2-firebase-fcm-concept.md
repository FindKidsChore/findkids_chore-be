# TÌM HIỂU VỀ FIREBASE CLOUD MESSAGING (FCM) & FIREBASE ADMIN SDK

## 1. Bài toán: Làm sao để gửi thông báo về điện thoại?

Khi bạn đang dùng Facebook hay Zalo, làm sao điện thoại tự nhiên "ting ting" hiện thông báo dù bạn đang tắt màn hình hay không mở app?

- **Cách thô sơ (Polling):** Điện thoại cứ mỗi 3 giây lại hỏi Server "Ê có tin nhắn mới không?". Cách này làm cạn kiệt pin cực kỳ nhanh và làm Server "sập" vì nhận quá nhiều yêu cầu liên tục.
- **Cách hiện đại (Push Notification):** Server sẽ chủ động "đẩy" tin nhắn xuống điện thoại khi có sự kiện mới. Nhưng Server của mình không thể tự kết nối trực tiếp đến hàng triệu điện thoại Android/iOS ngoài kia.

## 2. Giải pháp: Firebase Cloud Messaging (FCM)

Google (cho Android) và Apple (APNs cho iOS) đã xây dựng sẵn các **Đường ống (Pipeline)** khổng lồ, kết nối thường trực (socket) từ Server của họ đến mọi chiếc điện thoại trên thế giới ở cấp độ Hệ điều hành (rất tiết kiệm pin).
FCM là dịch vụ trung gian miễn phí của Google, giúp ta làm việc này cực kỳ dễ dàng.

### Luồng hoạt động cơ bản:

1. **Khởi tạo:** Khi User cài app FindKids Chore và mở lên, điện thoại sẽ âm thầm gọi lên Google FCM và xin một cái thẻ bài định danh, gọi là `deviceToken` (dài như một đoạn mã băm).
2. **Lưu trữ:** Điện thoại gửi `deviceToken` này cho Backend của chúng ta (NestJS). Backend lưu nó vào bảng `User` trong Database.
3. **Bắn thông báo:** Khi có sự kiện (VD: Ba mẹ duyệt xong việc nhà), Backend của ta sẽ làm 1 việc duy nhất: Lấy `deviceToken` của bé đó từ Database, gửi kèm nội dung "Bạn được cộng 5 sao!" đưa lên Server của Google FCM.
4. **Phân phối:** Google nhận nhiệm vụ, dò tìm chiếc điện thoại khớp với `deviceToken` đó, đẩy thông báo xuống làm rung điện thoại.

## 3. Firebase Admin SDK là gì?

Như đã nói ở bước 3, Backend của ta phải giao tiếp với Server của Google FCM. Làm sao để Google biết Backend của ta là "chính chủ" chứ không phải hacker spam tin nhắn?

Đó là lúc cần dùng **Firebase Admin SDK**.

- Đây là bộ thư viện dành riêng cho Server-side (như NodeJS, Python, Java).
- Nó yêu cầu 1 file bảo mật `serviceAccountKey.json` chứa các khóa bí mật (Private Key) được tạo ra từ trang quản trị Firebase Console.
- Khi cấp khóa này cho Firebase Admin SDK, nó sẽ đóng vai trò như một "Đại sứ quán", có toàn quyền ra lệnh cho Google FCM bắn thông báo thay mặt dự án của chúng ta.

```mermaid
sequenceDiagram
    participant Mobile as Điện thoại App
    participant Nest as NestJS Backend
    participant Firebase as Google FCM Servers

    Mobile->>Firebase: 1. Xin cấp Device Token
    Firebase-->>Mobile: Trả về Token (VD: abc...xyz)
    Mobile->>Nest: 2. Lưu lại Token này vào Database
    Note over Nest: Lưu vào CSDL (Prisma)

    Nest->>Nest: Có sự kiện cộng sao! Lấy Token ra!
    Nest->>Firebase: 3. (Dùng Admin SDK) Gửi thông báo đến Token abc...xyz
    Firebase->>Mobile: 4. Đánh thức điện thoại, hiện "Ting Ting!"
```

## 4. Đặc điểm tại dự án FindKids Chore

- **`MulticastMessage`:** Dự án sử dụng hàm `sendEachForMulticast` của Admin SDK. Lý do là 1 User (bé) có thể đăng nhập trên nhiều thiết bị (1 cái iPad, 1 cái điện thoại). Mảng `user.deviceTokens` chứa tất cả các máy đó. Ta bắn 1 phát là tất cả các máy đều nhận được thông báo cùng lúc!
