# Cơ chế Xác thực Stateless và Sliding Session (JWT)

## 1. Vấn đề của mô hình Access/Refresh Token truyền thống

Trong các hệ thống xác thực thông thường, người ta thường dùng một cặp **Access Token** (sống ngắn) và **Refresh Token** (sống dài).

- **Nhược điểm:**
  1. **Tốn tài nguyên Database:** Refresh Token thường phải lưu trong Database (để có thể thu hồi - revoke). Mỗi lần Access Token hết hạn, client phải gọi API `/refresh`, server lại phải chọc vào DB để tra cứu Refresh Token.
  2. **Code phức tạp ở Frontend:** Client phải viết logic chặn (intercept) các API bị lỗi 401, sau đó tạm dừng (queue) các request này lại, gọi API refresh token, rồi mới chạy tiếp. Rất dễ sinh ra lỗi race-condition trên Frontend nếu gọi nhiều API cùng lúc.

## 2. Giải pháp: Sliding Session (Phiên trượt) kiểu Facebook

Hệ thống FINDKIDS CHORE áp dụng triết lý thiết kế tối giản, loại bỏ hoàn toàn Refresh Token, nhưng vẫn đảm bảo người dùng không bị văng ra ngoài nếu họ truy cập app thường xuyên.

**Thuật toán Sliding Session:**

1. Cấp 1 JWT Access Token duy nhất có thời gian sống (TTL) là **30 ngày**.
2. Khi người dùng gọi API (VD: `GET /auth/me`), Backend sẽ âm thầm kiểm tra thời gian hết hạn (expiration) của Token hiện tại.
3. Đặt ra một ngưỡng giới hạn (Threshold) là **20 ngày**.
4. **TH1 (Tái sử dụng):** Nếu `thời gian sống còn lại > 20 ngày` -> Backend chỉ xử lý API bình thường, không làm gì thêm. Giúp tiết kiệm CPU (không phải ký mã JWT mới) và băng thông.
5. **TH2 (Gia hạn ngầm):** Nếu `thời gian sống còn lại < 20 ngày` (đã chạm ngưỡng) -> Backend tự động sinh ra một Token mới tinh (hạn đủ 30 ngày) và nhét vào header `x-token` của chính Response đang trả về.
6. **Tại Frontend:** Một Axios Interceptor chặn toàn bộ Response. Hễ thấy có header `x-token`, nó sẽ lặng lẽ lưu đè Token cũ trong bộ nhớ (Zustand/AsyncStorage) mà không làm gián đoạn UX.

## 3. Tối ưu Payload của JWT và RBAC Real-time

Thông thường người ta nhét luôn Role (Quyền) vào JWT Payload để khỏi phải query DB.
Tuy nhiên, điều này sinh ra lỗ hổng: Nếu Admin vừa giáng cấp User, nhưng Token của User vẫn còn hạn, User đó vẫn mang quyền cũ đi phá hoại được.

**Cơ chế cải tiến tại FINDKIDS CHORE:**

- **Payload "Sạch" & Quản lý Phiên (Session ID):** JWT chỉ lưu duy nhất định danh `sub` (userId), `familyId` và đặc biệt là `sid` (Session ID). Loại bỏ hoàn toàn Role ra khỏi payload.
- **Xác minh chủ động & Đăng xuất từ xa (Remote Revocation):** Trong `JwtStrategy`, sau khi giải mã Token, hệ thống kiểm tra Public Key trên Redis theo `sid` để đảm bảo thiết bị chưa bị đăng xuất từ xa (Single Sign-Out). Sau đó lấy `userId` query thẳng vào Database, lôi ra bản ghi User gốc cùng với Role mới nhất.
- **Lợi ích kép:** Token cực kỳ nhỏ gọn (giảm băng thông HTTP), tính năng Phân quyền (RBAC) hoạt động chính xác đến từng giây (Real-time validity), và đảm bảo vô hiệu hóa ngay lập tức Token nếu thiết bị bị lộ lọt. Khắc phục triệt để nhược điểm "State bị mốc" của JWT thông thường.
