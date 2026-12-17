# CHORE MODULE CONTEXT

## Hạn và phạt sao (14/12/2026)

- `penaltyEnabled` mặc định false; Worker còn có công tắc `CHORE_OVERDUE_ENABLED=false`. Migration mới phải áp dụng trước Core/Worker mới, không phạt hồi tố.
- `deadlineTime` cho lịch lặp; `retryDueDate` cho hạn làm lại giữ nguyên `dueDate` của ngày phát sinh. Phụ huynh từ chối phải chọn hạn >= 30 phút trong 08:00–21:00 giờ Việt Nam; gợi ý 60 phút không tự xác nhận.
- Ba lần nhắc có audit duy nhất theo lượt/version/sequence, cách nhau >= 10 phút; không đếm mock/không token/tắt push/lỗi provider. Worker khóa cùng thứ tự lịch lặp → lượt → số dư.
- `EXPIRED` là kết thúc lượt sau ba lần nhắc và thời gian phản hồi; số thực trừ = min(sao nhiệm vụ, số dư). Không âm, không thu bù; số dư 0 chỉ lưu kết quả lượt, không ghi Ledger amount 0.
- `submittedAt` ghi khi chuyển duyệt; lease trước AI ngăn phạt trong khi suy luận, `WAITING_APPROVAL` không bị phạt. Từ chối/gia hạn tăng `penaltyVersion` và reset chu kỳ. Lượt EXPIRED không nộp/duyệt thưởng/sửa/xóa theo luồng thường.
- Giao dịch phạt ghi outbox trong PostgreSQL: một dòng realtime chung gia đình (`CHORE_REALTIME_UPDATED`, hạn gửi ngay) và hai dòng push kết quả cho bé/phụ huynh (theo giờ thức). Core quét realtime riêng mỗi giây, không chờ Redis/push và không hoãn theo giờ ngủ; push giữ lượt quét/retry riêng. `chore_updated` có `id`, `kidId`, `eventId`, `status: EXPIRED`. Socket-only cho tiến độ nhắc (`CHORE_REMINDER_RECORDED`) cũng đi qua lượt realtime. Có thể nhận trùng; client tải lại API, cập nhật số dư khi EXPIRED và khi reconnect, không tự trừ sao từ payload socket.
- Không đổi schema hoặc REST contract. Khi phát hành cần nâng cấp toàn bộ Core trước Worker để Core hiểu loại outbox realtime mới. Rollback: quay Worker trước, cho Core mới xử lý hết các dòng realtime rồi mới hạ Core; giữ Ledger/audit. Hai dòng push kết quả dùng chung một ID realtime qua upsert trong giao dịch để không tạo hai sự kiện gia đình.
- Thiết kế và kiểm chứng: `docs/03-Thiet_Ke_Tinh_Nang/UC_ChoreOverdue/implementation-status.md`.

## 1. Mô tả Module

Quản lý các nghiệp vụ liên quan đến Việc nhà (Chore) của ứng dụng FindKids Chore.

## 2. Luồng Dữ liệu (Data Flow)

- **Giao việc & Khởi tạo (Create Chore / Template & Instance Model):**
  - Danh mục gợi ý `TaskTemplate` là dữ liệu toàn hệ thống, đọc qua `GET /chores/templates`. Seed riêng `npm run seed:chore-templates --workspace=apps/nestjs-core` thêm/cập nhật 25 mẫu bằng ID cố định; chỉ 4 mẫu thuộc 3 loại việc đang hỗ trợ có `aiChoreType`. Seed này không đụng bảng phần thưởng.
  - Parent (Phụ huynh) giao việc cho Kid thông qua `POST /chores`. Dữ liệu ghi vào bảng `AssignedChore`. Đồng thời đẩy tin nhắn vào BullMQ (`NotificationService.queuePush`) để gửi Push về máy bé.
  - **Mô hình Template & Instance cho Nhiệm vụ Lặp lại (`repeatSchedule != null`):**
    - Bản mẫu Template (`repeatSchedule != null`, `baseChoreId: null`): Đóng vai trò làm quy tắc lịch lặp, không thay đổi trạng thái hoàn thành.
    - Bản thực thi Instance (`baseChoreId = template.id`, `repeatSchedule: null`, `dueDate: endOfToday`): Đóng vai trò là nhiệm vụ thực tế cho bé thực hiện và phụ huynh duyệt (`PENDING` ➔ `WAITING_APPROVAL` ➔ `APPROVED`/`REJECTED`).
    - **Tạo Instance Tức thì (`createChore`):** Ngay khi Phụ huynh tạo một nhiệm vụ lặp mới ("Mỗi ngày" / "Ngày cụ thể") mà ngày hôm nay nằm trong lịch lặp, `createChore` tự động khởi tạo luôn 1 bản ghi Instance cho ngày hôm nay (`status: PENDING`), cho phép bé thấy và làm ngay trong ngày mà không phải chờ Cronjob lúc 00:00 đêm.
    - Instance sao chép `aiChoreType` từ Template; đây là mã loại việc ổn định, không suy đoán từ tiêu đề.
- Kid báo cáo hoàn thành qua `PUT /chores/:id/submit`.
  - Khi tạo/sửa nhiệm vụ, `aiReview = true` đòi `requireProof = true` và một `aiChoreType` thuộc bảy mã hỗ trợ. Dữ liệu cũ không có mã vẫn được phụ huynh duyệt thủ công.
  - Nếu có ảnh, bật AI và có mã loại việc, gọi gRPC `AnalyzeImage` tới `fastapi-ai`. Chỉ tự duyệt khi message `AI_APPROVED`, nhãn dương khớp mã, confidence hợp lệ đạt ngưỡng và có phiên bản mô hình. Các trường hợp khác, kể cả ảnh mơ hồ, confidence thấp, timeout hoặc service lỗi, chuyển `WAITING_APPROVAL`; AI **không tự REJECTED**.
  - Không bật AI hoặc không yêu cầu proof: vẫn chuyển `WAITING_APPROVAL`. Kết quả duyệt lưu `reviewSource` (`AI`/`PARENT`) và metadata AI nếu có. Socket/push thông báo theo trạng thái thực tế.
- Parent duyệt qua `PUT /chores/:id/review`.
  - Nếu `APPROVED`: Chạy **Transaction SQL** để đổi trạng thái `APPROVED`, cộng `starsReward` vào `starBalance` của bé, và ghi một bản ghi vào bảng `Transaction` với type là `EARN`. Socket.io phát event `chore_reviewed` (status: APPROVED) sang máy bé. Đẩy Push Notification báo tin vui cho bé.
  - Nếu `REJECTED`: Đổi trạng thái thành `REJECTED`, cập nhật `parentFeedback`. Socket.io phát event `chore_reviewed` (status: REJECTED). Đẩy Push báo bé làm lại.

## 3. Những lưu ý kỹ thuật (Gotchas/Security)

- Danh sách gia đình và danh sách của bé dùng thứ tự `dueDate ASC, id ASC`. ID là tiêu chí cố định khi trùng hạn: cập nhật ảnh/lượt AI không được khiến các nhiệm vụ trùng tên đổi chỗ sau khi Mobile tải lại. Bộ đếm AI thuộc từng ID nhiệm vụ, không thuộc phiên mở modal; nộp ảnh mới sau khi chọn “Để sau” tiếp tục lượt đã dùng, còn gửi lại cùng submission ID không tiêu thêm lượt.

- Core và Worker phải dùng cùng `TZ` trong Docker Compose (`WORKER_TZ`, mặc định `Asia/Ho_Chi_Minh`). Logic ngày lặp, ngày được chọn và hạn cuối ngày dùng giờ địa phương của tiến trình; để Core ở UTC sẽ sinh lượt có hạn `23:59 UTC`, bị hiển thị sang ngày hôm sau trên Mobile Việt Nam. `scripts/tests/chore-timezone.test.cjs` kiểm tra cấu hình release và ngày của lượt do cả Core/Worker sinh, kể cả sát nửa đêm.
- Quá trình cộng sao bắt buộc nằm trong **Prisma $transaction** (`executeApproveChoreTransaction`) cùng cập nhật chore và tạo Ledger. Cập nhật trạng thái dùng compare-and-swap theo `id`, `familyId`, `kidId`, `status`, `updatedAt` để tránh cộng sao hai lần khi AI/phụ huynh/retry đua nhau duyệt.
- Pet streak ghi ngày địa phương `petSubmittedDay` khi bài được nhận để duyệt hoặc tự duyệt. Khi duyệt thành công, `PetStreakDay` dùng khóa duy nhất Bé/ngày ngay trong giao dịch cộng sao. Duyệt muộn giữ ngày nộp. Bản ghi cũ thiếu ngày nộp vẫn được duyệt bình thường và không suy đoán ngày streak từ ngày sửa.
- Dữ liệu Chore thuộc về một `familyId`. Phải query bằng `familyId` trong mọi API để tránh lộ dữ liệu nhà khác (Multi-tenant isolation).
- **Socket.io Gateway** (`EventsGateway`) được cấu hình để gửi notification theo room là `familyId`. Khi connect, client bắt buộc gửi JWT Token hợp lệ thì mới được join vào Room tương ứng.
- **Truy vấn JSON Field trong Prisma:** Bảng Chore có trường `repeatSchedule` kiểu `Json?`. Khi muốn query/filter các bản ghi có giá trị null ở trường này, **BẮT BUỘC** phải dùng hằng số `Prisma.DbNull` hoặc `Prisma.JsonNull` thay vì dùng kiểu `null` nguyên thủy của JavaScript/TypeScript. Nếu không, trình biên dịch TS sẽ báo lỗi "Type 'null' is not assignable to type 'InputJsonValue'".
- **Sửa/xóa nhiệm vụ lặp:** `PATCH`/`DELETE /chores/:id` nhận `scope` (`SINGLE` mặc định, `ALL_FOLLOWING`, `ALL`) và `targetDate` (`YYYY-MM-DD`). `SINGLE` tạo/cập nhật bản ghi override của ngày được chọn hoặc thêm ngày vào `excludedDates`; `ALL_FOLLOWING` kết thúc bản mẫu cũ trước ngày chọn, khi sửa tạo bản mẫu mới từ ngày chọn; `ALL` sửa toàn chuỗi hoặc kết thúc bản mẫu từ đầu. Instance đã `APPROVED` và sổ cái sao không bị xóa/sửa; Instance `WAITING_APPROVAL` cũng được bảo lưu. API và Worker dùng cùng advisory transaction lock khi thay đổi/sinh bản sao để tránh đua nhau tại thời điểm Cron chạy.

## 4. Tình trạng (TODOs)

- Đã tích hợp mô hình YOLO đã huấn luyện của FindKids vào FastAPI và luồng duyệt có fallback thủ công. Có unit test tập trung, **chưa** xác nhận độ chính xác ảnh thật hoặc transaction/concurrency trên PostgreSQL thật; không tuyên bố độ phủ 100%.
- **ĐÃ XONG**: Tính năng Lặp lại (Repeat Schedule) được xử lý song song bởi Cronjob (`ChoreCronModule` trên `nestjs-worker` sinh nhiệm vụ tự động lúc 00:00 hằng ngày) và khởi tạo Instance ngay lập tức trong ngày tại API `POST /chores` nếu hôm nay nằm trong lịch lặp.
- **ĐÃ XONG**: Hoàn thiện tài liệu API (Swagger Exceptions) - Bổ sung đầy đủ các mã lỗi `400`, `401`, `404` cho các endpoint quan trọng (nộp việc nhà, duyệt việc nhà, xoá việc nhà).
- **ĐÃ XONG (Mới nhất)**: Bổ sung trường `imageUrl String?` vào model `AssignedChore` (Prisma/PostgreSQL) và Zod Schema `CreateChoreSchema` (`@findkids/ts-types`), lưu trữ URL icon/ảnh nhiệm vụ tùy chỉnh khi phụ huynh tạo việc.
- **ĐÃ XONG (Mới nhất)**: Bổ sung endpoint `PATCH /api/v1/chores/:id` cho phép Phụ huynh cập nhật thông tin nhiệm vụ (`title`, `description`, `starsReward`, `dueDate`, `timeOfDay`, `alarmTime`, `requireProof`, `aiReview`, `imageUrl`, `repeatSchedule`, `kidId`), bổ sung `UpdateChoreSchema` (`@findkids/ts-types`) và `updateChore` service method.
- **ĐÃ XONG (Mới nhất)**: Cập nhật `createChore` phát sự kiện WebSocket Realtime `'chore_created'` qua `EventsGateway.emitToFamily` tới toàn bộ thành viên gia đình và gửi push notification với nội dung định dạng `"${kidName} ơi, ${parentName} vừa thêm nhiệm vụ mới hãy vào xem nhé"`. Cập nhật `getKidChores(familyId, kidId)` cho phép trả về đầy đủ các việc nhà bao gồm cả các công việc lặp lại. Cập nhật `emitToFamily` trong `EventsGateway` thực hiện phát kép (vừa theo Room gia đình vừa Broadcast) đảm bảo thiết bị di động nhận sự kiện tức thì 100%.

# Giao cùng một nhiệm vụ cho nhiều bé

- `POST /api/v1/chores/batch` nhận `kidIds`, `requestId` và cấu hình nhiệm vụ. Backend kiểm tra vai trò phụ huynh và tất cả bé trong gia đình trước khi tạo bản ghi nhiệm vụ. Mỗi bé có nhiệm vụ, lịch lặp, minh chứng, trạng thái duyệt và sao riêng.
- Migration `20261204100000_add_chore_assignment_batch` lưu khóa yêu cầu theo gia đình và phụ huynh. Khóa và các nhiệm vụ được ghi trong cùng giao dịch. Gửi lại cùng nội dung trả về số bé đã giao. Dùng khóa cũ với nội dung khác trả HTTP 409. Thông báo được gửi sau khi giao dịch hoàn tất.
- Áp dụng migration trước khi bật form Mobile mới. Khi quay về bản API cũ, có thể giữ bảng khóa để bảo toàn khả năng chống giao trùng khi bật lại tính năng.

## Phụ huynh xác nhận hoàn thành

- `PUT /api/v1/chores/:id/review` với `status: APPROVED` và `confirmCompletion: true` xác nhận lượt chưa nộp hoặc cần làm lại. Với mẫu lặp, `targetDate` xác định lượt cần duyệt. API kiểm tra ngày hợp lệ rồi lấy hoặc tạo lượt riêng dưới khóa dùng chung với worker lịch lặp.
- Luồng này đặt `reviewSource: PARENT`, giữ số lượt AI và dùng giao dịch cộng sao cùng Ledger hiện có. Yêu cầu trực tiếp gửi lại sau khi đã duyệt trả về kết quả hiện có. Nếu bé vừa nộp minh chứng, API báo xung đột để phụ huynh tải lại và xem minh chứng. Thống kê thú cưng sử dụng ngày nộp đã ghi nhận của bé nếu có.
