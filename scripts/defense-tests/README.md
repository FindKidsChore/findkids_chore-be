# Chạy lại 5 UC trước hội đồng

Chạy từ thư mục gốc `FINDKIDS_CHORE-BE`. Không cần thông tin đăng nhập của tài khoản demo cho bộ tự động.

## Chạy nhanh

Mở file `.cmd` tương ứng trong thư mục này:

| File                    | Phạm vi                                                                     |
| ----------------------- | --------------------------------------------------------------------------- |
| Run-UC01-Giao-viec.cmd  | Giao nhiều bé, gửi trùng, lịch lặp và khôi phục lịch                        |
| Run-UC02-Nop-bai.cmd    | Ảnh bắt buộc, AI giả lập đạt/lỗi, chuyển phụ huynh, các quy trình liên quan |
| Run-UC03-Duyet-bai.cmd  | Duyệt đồng thời, cộng Sao một lần, quy trình duyệt và đổi quà               |
| Run-UC04-Doi-thuong.cmd | Hai phiên tranh chấp số dư, từ chối quà gia đình khác                       |
| Run-UC05-Ma-moi.cmd     | Mã đúng/sai hạn/dùng lại, cùng mã đồng thời theo hai vai trò                |

Hoặc chạy trong PowerShell:

```powershell
node scripts/defense-tests/run-tests.cjs --integration-only --uc=ADD
node scripts/defense-tests/run-tests.cjs --integration-only --uc=SUB
node scripts/defense-tests/run-tests.cjs --integration-only --uc=APP
node scripts/defense-tests/run-tests.cjs --integration-only --uc=BUY
node scripts/defense-tests/run-tests.cjs --integration-only --uc=JOIN
```

Mỗi lệnh chọn nhóm ca trong cùng bộ spec. Các ca khác được Jest ghi skipped do không được chọn, không phải thất bại. Không chạy hai lệnh cùng lúc vì Worker quét chung dữ liệu fixture.

## Chạy đủ như kết quả cập nhật Chương 5

```powershell
node scripts/defense-tests/run-tests.cjs --full
```

Lệnh này chạy 30 lượt duyệt và 30 lượt đổi quà đồng thời, hai quy trình HTTP, đo p50/p95 ở mức 1/5/10 phiên với 30 yêu cầu mỗi mức, đo Worker ở quy mô 10/100/500 mẫu, các Unit Test và AI smoke. Số ca có thể đổi khi bổ sung test; xem JSON của chính lượt chạy.

Chạy mặc định không có `--full` dùng một lượt đồng thời và bỏ các ca đo hiệu năng. Không so số passed của hai chế độ như hai bộ có cùng kích thước.

## Điều kiện chuẩn bị

- Node.js và dependencies của dự án đã cài (`npm ci` khi dựng máy mới).
- Trên máy mới, biên dịch các package dùng chung trước khi chạy Jest: `npm exec -- turbo run build --filter=nestjs-core... --filter=nestjs-worker...`.
- PostgreSQL local đang chạy; thông tin kết nối nằm trong `apps/nestjs-core/.env`. Nếu cần, đặt `DEFENSE_LOCAL_DATABASE_URL` riêng trong phiên terminal. Không chụp hoặc gửi URL chứa mật khẩu.
- Tài khoản PostgreSQL local có quyền tạo database. Runner chỉ chấp nhận localhost và dùng riêng `findkids_defense_tests`, schema `chapter5_fixture`.
- Prisma Client phải tương ứng schema hiện hành. Khi đổi schema: `node node_modules/prisma/build/index.js generate --schema apps/nestjs-core/prisma/schema.prisma`.
- Đối với chế độ đầy đủ, Python của AI ở `apps/fastapi-ai/.venv` đã cài requirements và có checkpoint được cấu hình. Runner dùng cổng gRPC 55061 cho smoke để tránh dịch vụ đang chạy.
- Nên chạy thử một lần trước buổi bảo vệ. Lượt chạy nhanh UC không cần Metro, điện thoại, FCM, VLM đám mây hoặc Redis thật.

Runner tạo database thử nếu chưa có, sau đó `prisma db push --skip-generate` trong database này. Không dùng `--force-reset`, không xóa database và không áp migration lên database ứng dụng. Nếu schema đã thay đổi cần xóa dữ liệu, lệnh sẽ dừng để người chạy xem lại. Từng ca tạo dữ liệu mới và dọn các Family do chính ca đó tạo.

## Kết quả và bằng chứng

Mỗi lượt tạo thư mục `test-results/defense/<thời điểm UTC>/`, gồm `summary.json`, log đã che URL/mã phiên, JSON Jest và số đo `PERF-01`/`PERF-02` trong log tích hợp. Không chứa `.env`, mật khẩu tài khoản, JWT hoặc API key.

Spec chính: `apps/nestjs-core/test/chapter-5.e2e-spec.ts`. Các Unit Test nằm cạnh module `chore`, `shop`, `auth`; Worker dùng `chore-cron.service.spec.ts`; AI dùng `tests/test_*.py`. Mã nguồn nghiệp vụ thật được import từ chính dự án, không có bản mô phỏng thay thế nghiệp vụ trong gói này.

HTTP và PostgreSQL là thật trong suite tích hợp. Phiên Redis, phản hồi AI, thông báo và bộ giới hạn tần suất được giả lập có chủ đích. AI smoke nạp checkpoint thật, chạy ảnh trắng và kiểm tra gRPC; không phải đánh giá VLM trên ảnh việc nhà thật.

Đối chiếu mã Excel: ADD-01/03 bao phủ ADD-01, ADD-03A/B; ADD-02 bao phủ ADD-02A/B; SUB-01 và SUB-02 bao phủ đạt/lỗi/gửi tay; ca SUB-03 and APP-01/02 kiểm tra thiếu ảnh, bài chờ và duyệt đúng một lần; BUY-02/03 kiểm tra tranh chấp/quà ngoài gia đình; JOIN-01/02 và JOIN-03 kiểm tra từng vai trò. SUB-U01, APP-U01/U02, BUY-03B và JOIN-U01 nằm trong các Unit Test tương ứng.

## Kiểm thử Android

Các file `.cmd` không điều khiển điện thoại. Để lặp các ca Android, dùng tài khoản gia đình thử, tạo nhiệm vụ/phần thưởng có tiền tố riêng, ghi số dư ban đầu và đối chiếu sau thao tác:

1. Nộp nhiệm vụ không yêu cầu ảnh trên điện thoại, duyệt qua API hoặc giao diện phụ huynh, đổi quà trên điện thoại. Số dư cuối = ban đầu + thưởng - giá quà.
2. Với nhiệm vụ yêu cầu ảnh, mở camera, chụp ảnh mới, gửi và kiểm tra đúng nhiệm vụ có ảnh lưu cùng trạng thái chờ duyệt.
3. Đưa app về nền, giao nhiệm vụ mới và xác nhận thông báo có đúng tên việc.

Ngày 15/12, Android SM-A515F/Android 10 đạt cả ba ca. Dữ liệu lần này là 4 → 9 → 1 Sao; sau khi chốt bằng chứng đã cộng bù 3 Sao có ghi lịch sử để khôi phục số dư ban đầu. Ca camera lần đầu gặp Metro `unknown module 3010`; sau khởi động lại bản dev, tham gia lại bằng mã và chụp/gửi lại thành công. Nếu gặp lỗi bundle tương tự, ghi lỗi, tải lại bản dev rồi kiểm tra lại; không ghi Pass chỉ vì mở được màn camera.

Giữ riêng bằng chứng của lần lỗi và lần chạy lại. Không đưa ảnh cá nhân, token, URL có chữ ký hoặc mật khẩu vào tài liệu bảo vệ.
