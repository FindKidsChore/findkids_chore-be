# Tiến độ triển khai nhắc quá hạn và phạt sao

Ngày: 14/12/2026. Nhánh Backend và Mobile: `feat/chore-overdue-reminders`.

## Quy tắc trong mã

- Phương án A: trừ tối đa số dư, không âm, không thu bù; lưu `penaltyPlanned` và `penaltyActual` cả khi thực trừ 0.
- Hạn sáng 12:00, chiều 18:00, tối 21:00, bất cứ lúc nào cuối ngày; giờ kết thúc riêng ưu tiên hơn mặc định. Helper hạn mới dùng giờ Việt Nam độc lập múi giờ máy chủ.
- Cập nhật 15/12/2026: giờ riêng phải nằm trước hoặc đúng giờ kết thúc buổi. Mobile và Backend tự chuẩn hóa giờ vượt về 12:00/18:00/21:00 tương ứng (ví dụ sáng 12:01 hoặc 13:00 → 12:00); đổi buổi cũng áp dụng giới hạn. Bất cứ lúc nào vẫn dùng toàn ngày. Không áp giới hạn của buổi cũ lên hạn làm lại được phụ huynh xác nhận riêng.
- Giờ kết thúc tối thiểu bằng giờ bắt đầu + 30 phút: bắt đầu 08:00, chọn 01:00/08:00/08:29 đều về 08:30; từ 08:30 trở đi giữ nguyên nếu trong giới hạn buổi. Thay thế hoàn toàn quy tắc cộng 60 phút trước đây. API đồng bộ `deadlineTime` và timestamp `dueDate`, kể cả PATCH từng trường; hạn làm lại vẫn là luồng riêng.
- Giờ bắt đầu ngoài khung được chuẩn hóa trước giờ kết thúc: MORNING [08:00,12:00) → 08:00, AFTERNOON [12:00,18:00) → 12:00, EVENING [18:00,21:00) → 18:00. Trong khung nhưng quá sát cuối buổi thì giới hạn tại 11:30/17:30/20:30; ANYTIME muộn nhất 23:29 để luôn còn 30 phút. Chuỗi rỗng vẫn tắt nhắc. Áp dụng cho tạo đơn/batch và PATCH khi sửa thời gian. Không chuyển sang ngày sau, không cập nhật hồi tố database. Không đặt giờ bắt đầu thì giữ hạn theo buổi; hạn làm lại vẫn riêng. Không đổi schema hoặc cơ chế phạt.
- Giờ yên tĩnh 21:00–08:00. Không tự tạo báo thức lúc 08:00.
- Ba lần nhắc, cách nhau ít nhất 10 phút; phạt ít nhất 10 phút sau lần cuối. Sáng/chiều nhắc sau hạn, tối nhắc trước hạn; bất cứ lúc nào nhắc từ 20:30 và xét phạt cuối ngày.
- Khi giao sát hạn hoặc gửi trễ, dời thời điểm phạt đủ thời gian; nếu hết giờ thức thì tiếp tục hôm sau, không gửi dồn.
- Không phạt `WAITING_APPROVAL`; lease tối đa 120 giây giữ quyền xử lý trước AI. Ghi `submittedAt` khi chuyển duyệt.
- Phụ huynh phải xác nhận hạn làm lại ít nhất 30 phút sau hiện tại, trong giờ thức. Thêm 60 phút chỉ là gợi ý. Gia hạn giữ `dueDate` gốc và thay `retryDueDate`, không lẫn lượt ngày sau.
- AI v2 yêu cầu thử lại khi còn lượt thì cấp hạn mới (60 phút, chuyển sang giờ thức). Khi bật phạt, AI không đánh giá được chuyển chờ phụ huynh.
- Job cũ bị loại qua `penaltyVersion`; lịch lặp dùng cùng advisory lock với Core; audit nhắc có khóa duy nhất PostgreSQL.
- Mock/thiếu thiết bị/tắt push/lỗi gửi không tăng số lần. Gửi được nghĩa là FCM chấp nhận ít nhất một thiết bị, không chứng minh bé đã đọc. Không gửi được thì hoãn phạt, báo phụ huynh và kiểm tra lại sau một giờ trong giờ thức.
- Kết thúc lượt, số dư, Ledger và outbox trong cùng transaction. Số dư 0 không tạo Ledger amount 0, vẫn lưu kết quả và thông báo.
- Mobile có giờ kết thúc/bật phạt, chọn/gia hạn làm lại, thông tin hạn/số lần nhắc/mức phạt, chặn hoàn thành lượt hết hạn. Client sinh từ Swagger bằng Orval.

## Bật, tắt và khôi phục

1. Áp dụng migration `20261214090000_chore_overdue_policy` trên database đã ở schema hiện tại theo quy trình phát hành.
2. Phát hành Core/Worker/Mobile tương thích, kiểm chứng staging rồi đặt `CHORE_OVERDUE_ENABLED=true` cho Worker. Compose và validator mặc định `false`.
3. Phụ huynh bật `penaltyEnabled` trên nhiệm vụ muốn áp dụng. Nhiệm vụ cũ mặc định tắt, không phạt hồi tố.
4. Có sự cố thì tắt công tắc Worker và dừng/đợi job đang chạy có kiểm soát; giữ dữ liệu/enum/Ledger, không quay về binary không hiểu `EXPIRED`.
5. Nếu phạt sai, dùng giao dịch bù được phân quyền và truy vết; không xóa Ledger. UI miễn/hoàn phạt chưa thuộc phạm vi cơ bản.

Ngày 15/12/2026 đã áp dụng migration mới lên database local đang dùng tại `localhost:5432`, sau khi xác nhận chỉ có migration này đang chờ và không có migration lỗi. Không reset hoặc xóa dữ liệu. Chưa triển khai/bật production, chưa commit/push.

Chẩn đoán local bằng `node scripts/local-chore-migration.cjs`. Chỉ khi xác nhận đúng database local và chỉ còn migration overdue mới được dùng `--apply`; script từ chối database ngoài máy, môi trường production, migration lỗi hoặc migration chưa áp dụng khác. Đây là migration bổ sung bảng/cột; rollback code cần giữ schema mới và tắt xử lý phạt, không xóa Ledger hoặc dữ liệu nhiệm vụ.

### Kiểm tra worker local ngày 15/12/2026

- Chạy bằng npm cần đặt `CHORE_OVERDUE_ENABLED=true` trong `apps/nestjs-worker/.env` rồi khởi động lại worker. Cấu hình Compose không áp dụng cho tiến trình npm. Thiếu biến này thì processor bỏ qua job dù nhiệm vụ đã bật `penaltyEnabled`; mặc định production vẫn giữ tắt để kiểm soát phát hành.
- Worker hiện ghi rõ trạng thái bật/tắt khi khởi động, cảnh báo nếu tắt. Đã bật riêng môi trường local và xác nhận FCM chấp nhận lần nhắc đầu lúc 20:23, audit tăng lên 1/3. Chưa xác nhận thiết bị trẻ thực sự hiển thị push hay lần trừ sao cuối.
- Chẩn đoán chỉ đọc: `node scripts/diagnose-chore-overdue.cjs 2026-12-15 18:56`. Script chỉ dùng database local, ẩn danh tính/token và in trạng thái xử lý của các nhiệm vụ có giờ bắt đầu tương ứng.
- Không tăng giả bộ đếm hoặc phạt bù khi khôi phục worker. Các lần nhắc bị lỡ tiếp tục cách nhau ít nhất 10 phút; nếu vượt 21:00 thì chuyển sang giờ thức hôm sau.

## Kiểm chứng và giới hạn

- Realtime hết hạn/trừ sao đã tách khỏi push: Worker ghi dòng socket riêng ngay trong transaction phạt, Core quét mỗi giây kể cả ngoài giờ thức. Push vẫn hoãn theo giờ ngủ/retry riêng. Mobile đồng bộ chi tiết đang mở với query hiện tại và tiếp tục tải lại danh sách/số sao khi socket reconnect. Không đổi schema/REST; phát hành Core trước Worker, rollback Worker trước rồi xử lý hết realtime outbox trên Core mới trước khi hạ Core. Chưa kiểm chứng end-to-end bằng một nhiệm vụ thật mới bị phạt trong lần sửa này.

- Bổ sung quét quá hạn ngay sau tạo bù lượt khi Worker khởi động; cùng đường xử lý với cron mỗi phút, phân trang 250, chống chồng lượt quét và giữ tiến độ nhắc. Giới hạn chờ Redis/enqueue 5 giây, lỗi được cron lần sau thử lại. Không đổi schema/API; rollback code giữ nguyên dữ liệu lịch nhắc và Ledger.
- Các ca unit cho phục hồi kiểm tra 501 nhiệm vụ, thứ tự tạo lượt/quét quá hạn, tắt công tắc, cron chồng startup, ID job giữa hai worker, lỗi database/queue, timeout Redis, tiếp tục từ 0/1/2 lần nhắc và khởi động ban đêm. Đây là mô phỏng dependency; không thay cho thử nghiệm ngắt dịch vụ thật.

- Migration mới đã chạy trên PostgreSQL 15 tạm, sau khi dựng schema nền từ `HEAD`.
- Toàn bộ lịch sử migration cũ không dựng được database trống: `20260628080017_add_chore_gamification_schema` tham chiếu `AssignedChore` khi bảng chưa tồn tại. Không sửa migration cũ trong tính năng này.
- `scripts/tests/chore-overdue.integration.cjs` chỉ chấp nhận database riêng `overdue_verify` trên localhost:55439. Đã kiểm chứng cap số dư 0/2/5/8, nhiều job chỉ phạt một lần, không thu bù, ba lần nhắc, unique audit, lỗi push, job cũ, chờ duyệt, lease AI, hạn phụ huynh và rollback Ledger. Firebase được mock.
- HTTP controller/Zod/service có test `test/chore-overdue.e2e-spec.ts`; auth và persistence là fixture, không phải đăng nhập thực.
- Cần development build Android/iOS để kiểm tra push foreground/background/app đóng, quyền thông báo, token đổi tài khoản, deep link, picker, múi giờ thiết bị và duplicate delivery. Chưa xác nhận render/push trên thiết bị thật.
- Worker giữ khóa lượt khi gửi một push để tránh đếm nhắc sau thay đổi đồng thời; timeout transaction 20 giây. Cần theo dõi khi tăng tải. FCM chấp nhận nhưng DB rollback có thể gửi trùng cùng ID, không được trừ sao trùng.
- Outbox đã chuyển nghĩa là enqueue thành công, không phải thiết bị đã nhận. Socket/push có thể lặp; client tải lại API và dựa vào ID.
- Các kết quả build/test cuối cùng được ghi trong báo cáo phiên triển khai; không suy diễn Redis/Firebase/gRPC/LiveKit thật từ test mock.

## Kết quả kiểm tra trong phiên

| Kiểm tra                                                                 | Kết quả                                                                                                                                            |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Build shared types / Core / Worker                                       | Đạt                                                                                                                                                |
| Prisma validate và migration mới trên PostgreSQL 15 tạm                  | Đạt; không chạy migration lên database dự án                                                                                                       |
| Core unit/contract Jest                                                  | 231 đạt, 5 bỏ qua                                                                                                                                  |
| Worker Jest                                                              | 32 đạt                                                                                                                                             |
| HTTP E2E chọn lọc: overdue, proof settings, push preferences, rate limit | 14 đạt, 1 bỏ qua                                                                                                                                   |
| Script tích hợp PostgreSQL của tính năng                                 | Đạt; gồm cả tranh chấp nộp bài/phạt và tiêu sao/phạt. Firebase mock                                                                                |
| Toàn bộ E2E hiện tại                                                     | 3 suite cũ lỗi (`auth`, `chore`, `shop`): validator không chấp nhận `NODE_ENV=test`; 4 suite đạt, 4 suite bỏ qua. Không sửa cấu hình ngoài phạm vi |
| Swagger → Orval → TypeScript Mobile / lint Mobile                        | Đạt                                                                                                                                                |
| Push thiết bị thật / giao diện Android và iOS                            | Chưa chạy; cần development build và thiết bị                                                                                                       |

Các thay đổi `.gitignore` bổ sung ngoại lệ hẹp cho tài liệu tính năng và Swagger của chores để chúng có thể được review cùng code; giữ nguyên các ngoại lệ và thay đổi có sẵn của người dùng.
