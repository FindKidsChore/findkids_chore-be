# CƠ CHẾ: WEB-RTC SFU VÀ BẢO MẬT BẰNG LIVEKIT TOKEN

## 1. Vấn đề (The Problem)

WebRTC là tiêu chuẩn mặc định để truyền dẫn Audio/Video trực tiếp giữa 2 trình duyệt (P2P). Nhưng WebRTC có 2 tử huyệt:

1. **Quá tải khi gọi nhóm (N-Squared Problem)**: Nếu phòng có 5 người, mỗi người phải tự mã hóa (Encode) và gửi Video của mình tới 4 người còn lại (Mesh Topology). Một chiếc điện thoại nhỏ bé sẽ sụp nguồn (Crash/Quá nhiệt) vì không đủ CPU và Băng thông mạng để tải.
2. **Khó kết nối**: Các thiết bị thường nấp sau Router/Firewall (NAT). Lập trình viên phải tự dựng máy chủ STUN/TURN cực kỳ tốn kém để làm nhiệm vụ "chỉ đường" cho các luồng Video xuyên qua màng lọc Firewall.

## 2. Cơ chế Giải quyết (The Mechanism)

Hệ thống áp dụng kiến trúc **SFU (Selective Forwarding Unit)** thông qua mã nguồn mở **LiveKit**.

### 2.1 Kiến trúc SFU Hoạt động như thế nào?

Thay vì gửi Video cho mọi người, điện thoại của User A chỉ mã hóa (Encode) ĐÚNG 1 LẦN và gửi duy nhất 1 luồng Video lên máy chủ LiveKit SFU.
Máy chủ LiveKit SFU sẽ làm nhiệm vụ nhận luồng đó, sau đó tự động nhân bản (Route) và phân phối (Download) xuống cho User B, C, D.
=> Điện thoại chỉ tốn CPU để upload 1 lần, giúp tiết kiệm triệt để pin và data 4G/5G.

### 2.2 Quy trình Xác thực Token (JWT Authentication)

Để tránh việc người ngoài truy cập trái phép vào phòng LiveKit, cơ chế cấp Token diễn ra như sau:

1. **Client Request**: Ứng dụng Mobile gọi API `GET /chat/call/token?room=FAMILY#123` lên Backend NestJS.
2. **Backend Guard**: NestJS kiểm tra trong PostgreSQL xem User này có thực sự thuộc `familyId = 123` hay không.
3. **Backend Mint Token**: NestJS gọi hàm của thư viện `livekit-server-sdk`, sử dụng `LIVEKIT_API_KEY` và `LIVEKIT_API_SECRET` để ký ra một chuỗi JWT. Trong JWT này chứa các claims (quyền) như: `roomJoin: true`, `canPublish: true`, `room: "FAMILY#123"`.
4. **Client Connect**: Backend trả JWT về cho Mobile. Mobile ném JWT này vào `LiveKit SDK` để kết nối thẳng lên Cụm LiveKit Cloud. Mọi tải trọng (Traffic) sau đó hoàn toàn do LiveKit Cloud xử lý, Backend NestJS không hề bị đụng tới.

## 3. Lợi ích Đạt được

- Đảm bảo Backend NestJS (dùng để phục vụ API chính) không bị "đóng băng" (Crash) vì phải chịu tải lưu lượng Video khổng lồ.
- Bảo mật tuyệt đối bằng JWT: Không ai có thể bắt lén (Sniffing) hoặc Join vào phòng video nếu không được Backend NestJS ký quyền.
