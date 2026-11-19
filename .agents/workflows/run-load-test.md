# WORKFLOW: QUY TRÌNH KIỂM THỬ CHỊU TẢI (LOAD TESTING BẰNG K6)

Khi có yêu cầu hoặc số liệu tải mục tiêu, dùng **K6 (Grafana)** để kiểm thử các API có lưu lượng lớn như chat, call signaling, notification hoặc truy vấn nhiệm vụ.

## Bước 1: Tạo Script K6

- Khi có yêu cầu viết Load Test, tạo một file script `*.js` có tên theo endpoint/journey trong `apps/nestjs-core/test/k6/`.
- File phải import k6: `import http from 'k6/http';` và `import { check, sleep } from 'k6';`.

## Bước 2: Cấu hình Tải trọng (VUs & Duration)

- Cấu hình trong `export const options = { ... }`.
- Mô phỏng tải thực tế bằng `stages`; số VU và duration phải dựa trên mục tiêu kiểm thử, không mặc định 500 VU.
- Đặt threshold theo SLO/đường cơ sở đã thống nhất; không hard-code p95 200 ms cho mọi endpoint.

## Bước 3: Xây dựng Kịch bản Người dùng (User Journey)

Trong hàm `export default function ()`, viết logic mô phỏng hành vi:

1. Gửi request Login để lấy JWT Token (hoặc sử dụng token giả được thiết lập sẵn trong môi trường Test).
2. Gọi endpoint hoặc chuỗi endpoint thật nằm trong phạm vi kiểm thử.
3. Gắn `check(res, { 'status was 200': (r) => r.status == 200 })`.
4. Gọi hàm `sleep(1)` để mô phỏng thời gian người dùng đọc bảng tin trước khi gọi request khác, tránh spam ảo.

## Bước 4: Khuyến nghị AI

- Cung cấp lệnh `k6 run` đúng với script vừa tạo và các biến môi trường cần thiết.
- Báo cáo nếu Backend trượt ngưỡng Thresholds, gợi ý tối ưu (Ví dụ: Thêm Redis Cache hoặc tinh chỉnh Index trong MongoDB).
