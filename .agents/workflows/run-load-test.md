# WORKFLOW: QUY TRÌNH KIỂM THỬ CHỊU TẢI (LOAD TESTING BẰNG K6)

Với các API có lưu lượng lớn (như Bảng tin Locket, Chat Nhóm), chúng ta cần viết các kịch bản kiểm thử tải bằng **K6 (Grafana)** để đảm bảo hệ thống Microservices không bị sập (Crash) khi có hàng ngàn trẻ em online cùng lúc.

## Bước 1: Tạo Script K6

- Khi có yêu cầu viết Load Test, AI tạo một file script `*.js` (VD: `load-test-locket.js`) trong thư mục `apps/nestjs-core/test/k6/`.
- File phải import k6: `import http from 'k6/http';` và `import { check, sleep } from 'k6';`.

## Bước 2: Cấu hình Tải trọng (VUs & Duration)

- Cấu hình trong `export const options = { ... }`.
- Mô phỏng tải thực tế (Ramp-up, Plateau, Ramp-down) bằng `stages`.
  - Ví dụ: Lên 500 VUs trong 30 giây, giữ 500 VUs trong 1 phút, rồi giảm về 0 trong 30 giây.
- Đặt ngưỡng chịu đựng (Thresholds): Yêu cầu 95% số request (p95) phải hoàn thành dưới 200ms (`'http_req_duration': ['p(95)<200']`).

## Bước 3: Xây dựng Kịch bản Người dùng (User Journey)

Trong hàm `export default function ()`, viết logic mô phỏng hành vi:

1. Gửi request Login để lấy JWT Token (hoặc sử dụng token giả được thiết lập sẵn trong môi trường Test).
2. Gọi API kéo danh sách Locket (`GET /api/feed`).
3. Gắn `check(res, { 'status was 200': (r) => r.status == 200 })`.
4. Gọi hàm `sleep(1)` để mô phỏng thời gian người dùng đọc bảng tin trước khi gọi request khác, tránh spam ảo.

## Bước 4: Khuyến nghị AI

- Luôn dặn dò Lập trình viên chạy lệnh k6: `k6 run test/k6/load-test-locket.js`.
- Báo cáo nếu Backend trượt ngưỡng Thresholds, gợi ý tối ưu (Ví dụ: Thêm Redis Cache hoặc tinh chỉnh Index trong MongoDB).
