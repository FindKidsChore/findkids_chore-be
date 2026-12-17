# Kế hoạch kho huy hiệu và tự động cấp 7 thành tựu

Ngày cập nhật: 16/12/2026. Phạm vi đã chọn: 7 huy hiệu phù hợp với các luồng hiện tại; đã nhận đủ ảnh S3, triển khai Backend/Mobile và áp dụng migration trên database local.

## 1. Hiện trạng và phạm vi

- Mobile đã có giao diện `/kid-achievements`, thẻ dẫn từ hồ sơ của bé và 10 PNG ở `assets/achievements`. Hiện là bộ sưu tập giới thiệu, chưa có dữ liệu đạt/tiến độ từ API.
- Backend đã có `Achievement(userId, badgeType, unlockedAt)` nhưng chưa có khóa duy nhất theo bé/huy hiệu. Listener Gamification cũ chỉ xét vài huy hiệu streak và có phần Level cũ; không dùng nó làm nguồn tiến độ cho bộ 7 huy hiệu được chọn.
- Phạm vi: luật đạt, lưu tiến độ, cấp một lần, API, socket/push, giao diện đạt/chưa đạt và chúc mừng. Tận dụng duyệt nhiệm vụ, Ledger, số dư ví và đổi thưởng hiện có; không thay đổi điều kiện nghiệp vụ của các luồng này.
- Chỉ hiển thị 7 huy hiệu thuộc phạm vi hiện tại. Giữ nguyên 3 PNG còn lại trong FE để dùng về sau, không đưa vào tổng số, tiến độ, danh sách khóa hoặc thông báo nhận huy hiệu.
- Ảnh dùng PNG hiện tại, sau đó nhận URL S3 do chủ dự án cung cấp. Không dùng hoạt ảnh JSON.
- Không cộng thêm sao khi đạt huy hiệu. Huy hiệu là phần ghi nhận; không thêm buff, ưu đãi, Level hay quyền lợi tác động tới Ledger/cửa hàng.

## 2. Quy tắc chung

1. Nhiệm vụ chỉ tính khi trạng thái `APPROVED`, gồm AI duyệt hoặc phụ huynh duyệt. `WAITING_APPROVAL`, `REJECTED`, `EXPIRED` không tính.
2. Một lượt nhiệm vụ tính đúng một lần, kể cả nộp lại, duyệt lại, retry hoặc nhiều thiết bị gửi đồng thời. Bản mẫu lặp không tính; chỉ tính lượt thực tế.
3. Mốc thực hiện dựa trên thời điểm nộp hợp lệ được duyệt, không dựa vào lúc phụ huynh mở bài. Duyệt trễ không làm bé mất thành tích đúng giờ.
4. Ngày/buổi dùng giờ Việt Nam và `timeOfDay` của nhiệm vụ. Đúng hạn nghĩa là thời điểm nộp hợp lệ không sau hạn đang áp dụng tại lần nộp (`retryDueDate ?? dueDate`). Không dùng thời điểm xét phạt `penaltyEligibleAt` làm hạn hoàn thành và không đặt thêm mốc sáng/tối riêng cho huy hiệu.
5. Phụ huynh xác nhận hoàn thành hộ vẫn có thể tính cho tổng nhiệm vụ được duyệt. Nếu không có thời điểm nộp đáng tin cậy thì không tính hai huy hiệu theo buổi, không suy đoán bé đã làm đúng giờ.
6. Huy hiệu đã nhận giữ vĩnh viễn khi bé tiêu sao hoặc bị phạt. Trước khi đạt Saver, tiến độ số dư ví có thể giảm; sau khi mở khóa thì huy hiệu không bị khóa lại.
7. Lưu bằng chứng ngay tại giao dịch nghiệp vụ, không suy luận từ ảnh, tên việc hoặc trạng thái trên FE. Sửa/xóa nhiệm vụ về sau không xóa lịch sử đóng góp đã được xác nhận.

## 3. Bộ 7 huy hiệu được chọn

| Mã ổn định   | Tên                | Điều kiện và cách đếm                                                                                                                                                                                                             |
| ------------ | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FIRST_STEP   | Bước Chân Đầu Tiên | 1 lượt nhiệm vụ được duyệt.                                                                                                                                                                                                       |
| HARD_WORKER  | Ngôi Sao Chăm Chỉ  | Tổng 50 lượt nhiệm vụ được duyệt, mọi loại.                                                                                                                                                                                       |
| MORNING_HERO | Anh Hùng Buổi Sáng | 10 lượt có `timeOfDay = MORNING`, có thời điểm nộp hợp lệ và được duyệt, nộp không muộn hơn hạn đang áp dụng tại lần nộp.                                                                                                         |
| NIGHT_KNIGHT | Hiệp Sĩ Bóng Đêm   | 10 lượt có `timeOfDay = EVENING`, có thời điểm nộp hợp lệ và được duyệt, nộp không muộn hơn hạn đang áp dụng tại lần nộp. Không tính AFTERNOON và không thêm quy định giờ ngủ mới.                                                |
| MIDAS_TOUCH  | Bàn Tay Vàng       | Tổng sao kiếm được hợp lệ từ giao dịch EARN đạt 1.000, không phải số dư ví. Không giảm khi SPEND/PENALTY; không tính chuyển sao hoặc hoàn tiền như thu nhập mới.                                                                  |
| SAVER        | Người Tiết Kiệm    | Số dư ví từng chạm/vượt 500 trong một giao dịch thành công. Cần bắt được thời điểm đạt ngay cả khi sau đó bé đổi quà.                                                                                                             |
| COLLECTOR    | Nhà Sưu Tầm        | 5 lượt đổi quà thành công sau khi trừ sao và tạo Inventory; không yêu cầu 5 loại quà khác nhau. Trạng thái chờ phụ huynh trao quà vẫn tính là đã đổi. Giao dịch lỗi/rollback hoặc trừ sao thủ công không phải đổi quà không tính. |

### Ba huy hiệu để giai đoạn sau

| Mã           | Huy hiệu           | Lý do tạm bỏ                                                                                                        |
| ------------ | ------------------ | ------------------------------------------------------------------------------------------------------------------- |
| ON_STREAK    | Ngọn Lửa Nhỏ       | Chuỗi của cùng nhiệm vụ khác streak thú cưng; cần cơ chế nhận diện/tính chuỗi riêng, không ghép vào chuỗi hiện tại. |
| SELF_STARTER | Chuyên Gia Tự Giác | Chưa có dữ liệu nhắc thủ công đầy đủ; không dùng số lần nhắc tự động để suy ra bé tự giác.                          |
| CHORE_LEGEND | Siêu Nhân Việc Nhà | Phụ thuộc Level 10 trong hệ thống đã bị loại khỏi luồng sản phẩm.                                                   |

Không bổ sung API nhắc thủ công, thống kê chuỗi mới hoặc khôi phục Level trong đợt này. Các huy hiệu này chỉ được mở lại bằng kế hoạch riêng sau khi xác định nguồn dữ liệu và điều kiện phù hợp.

## 4. Lưu trữ và chống cấp trùng

- Danh mục có đúng 7 mã hoạt động, phiên bản luật, nhóm, mục tiêu, thứ tự, khóa tên/mô tả, `assetKey` và `imageUrl` tùy chọn. Các mã trùng với FE, không dùng tên ảnh làm khóa dữ liệu.
- Mở rộng bảng Achievement hiện có, thêm unique `(userId, badgeType)`, phiên bản luật, bằng chứng và trạng thái đã xem thông báo. Rà soát, hợp nhất bản ghi trùng cũ trước khi thêm unique; bảo toàn mốc nhận sớm nhất.
- Bổ sung đóng góp theo sự kiện/lượt/giao dịch có khóa duy nhất; thống kê theo bé được aggregate trực tiếp từ audit để tránh bộ đếm lệch. Lưu snapshot buổi, thời điểm nộp và hạn áp dụng tại lần nộp để chỉnh lịch về sau không làm sai kết quả. Không thêm bảng chuỗi nhiệm vụ hoặc dữ liệu nhắc thủ công cho ba huy hiệu đã hoãn.
- Cập nhật đóng góp, tiến độ và các huy hiệu vừa đạt cùng transaction phê duyệt/đổi quà/thay đổi sao. Dùng thứ tự khóa thống nhất theo bé để chịu được các thao tác đồng thời.
- Với Saver, kiểm tra số dư ngay trong giao dịch làm tăng ví; không đợi một listener đọc ví sau đó vì số dư có thể đã bị tiêu.
- Outbox thông báo được ghi cùng transaction cấp huy hiệu. Socket và push xử lý độc lập sau commit; lỗi thông báo không làm mất huy hiệu.
- Thêm migration mới theo timestamp, không sửa migration đã áp dụng. Không xóa bảng/enum Level trong phạm vi tính năng này. Rollback giữ bảng huy hiệu/audit, dừng xử lý mới và bảo toàn dữ liệu đã nhận.

## 5. API và phân quyền

Đề xuất các endpoint trong module Achievements riêng:

- `GET /api/v1/achievements/me`: bộ huy hiệu của tài khoản bé hiện tại.
- `GET /api/v1/achievements/kids/:kidId`: phụ huynh xem bé thuộc gia đình mình.
- `PATCH /api/v1/achievements/me/:code/seen`: đánh dấu bé đã xem huy hiệu mới; gọi lại an toàn.

Response gồm mã, tên/mô tả, nhóm, ảnh, điều kiện, tiến độ hiện tại/mục tiêu, đã đạt hay chưa, ngày đạt và cờ mới. Tổng huy hiệu lấy từ danh mục hoạt động (đợt này là 7), không hardcode 10 trên FE. Ba mã hoãn không xuất hiện trong danh sách hoạt động và không được API cấp mới.

Chỉ Backend quyết định tiến độ và cấp huy hiệu. Scope gia đình/vai trò lấy từ phiên đăng nhập; FE không được gửi "đã đạt" hoặc số tiến độ để cập nhật. Đồng bộ DTO, service, controller, Swagger, test; build BE rồi sinh client Orval.

## 6. Socket, push và màn chúc mừng

- Khi tiến độ đổi, phát `achievement_progress_updated`; khi mở khóa, phát `achievement_unlocked` với `eventId`, `kidId`, mã huy hiệu. Giới hạn theo room gia đình đã xác thực.
- FE tải lại query kho huy hiệu; thông báo không trực tiếp sửa số dư sao.
- Push báo huy hiệu mới cho bé; phụ huynh xem được trong kho của con. Push tuân thủ giờ yên tĩnh, socket cập nhật ngay khi app đang mở.
- Bé offline hoặc socket lỡ sự kiện: lần mở lại/reconnect tải lại dữ liệu và danh sách huy hiệu chưa xem.
- Popup chúc mừng đợi kết thúc thao tác nộp bài/duyệt ảnh/cuộc gọi; không đè lên camera hoặc modal đang xử lý. Nhiều huy hiệu cùng lúc được gom thành một lượt xem, không xếp chồng popup.
- Chỉ đánh dấu đã xem sau khi bé xác nhận đóng/xem kho; push, socket, refetch không làm popup lặp nếu đã xác nhận. Việc đạt huy hiệu chỉ xảy ra một lần dù thông báo có thể phát lặp.

## 7. Mobile và ảnh S3

Mapping đã chốt, dùng đúng URL chủ dự án cung cấp:

| Mã           | URL PNG                                                                                                             |
| ------------ | ------------------------------------------------------------------------------------------------------------------- |
| FIRST_STEP   | https://s3-dynamodb-cloudfront-22657391.s3.ap-southeast-1.amazonaws.com/achievement/01-first-step-achievement.png   |
| HARD_WORKER  | https://s3-dynamodb-cloudfront-22657391.s3.ap-southeast-1.amazonaws.com/achievement/03-hard-worker-achievement.png  |
| MORNING_HERO | https://s3-dynamodb-cloudfront-22657391.s3.ap-southeast-1.amazonaws.com/achievement/04-morning-hero-achievement.png |
| NIGHT_KNIGHT | https://s3-dynamodb-cloudfront-22657391.s3.ap-southeast-1.amazonaws.com/achievement/05-night-knight-achievement.png |
| MIDAS_TOUCH  | https://s3-dynamodb-cloudfront-22657391.s3.ap-southeast-1.amazonaws.com/achievement/07-midas-touch-achievement.png  |
| SAVER        | https://s3-dynamodb-cloudfront-22657391.s3.ap-southeast-1.amazonaws.com/achievement/08-saver-achievement.png        |
| COLLECTOR    | https://s3-dynamodb-cloudfront-22657391.s3.ap-southeast-1.amazonaws.com/achievement/09-collector-achievement.png    |

URL công khai chỉ dùng tải ảnh; PNG cục bộ vẫn là fallback. Không cần quyền AWS trong Mobile.

- Giữ giao diện hiện có, nối dữ liệu thật: tổng đã đạt/7, tiến độ tổng, filter Đã đạt, huy hiệu chưa đạt mờ kèm khóa và tiến độ, huy hiệu mới có nhãn Mới, chi tiết có điều kiện/ngày đạt. Số tổng luôn lấy từ API để không phải sửa giao diện khi mở rộng sau này.
- Thu gọn danh mục thành ba nhóm: Bắt đầu và chăm chỉ (First Step, Hard Worker), Thói quen tốt (Morning Hero, Night Knight), Sao và bộ sưu tập (Midas Touch, Saver, Collector). Ẩn nhóm Huy hiệu đặc biệt khi không còn huy hiệu hoạt động.
- Cập nhật lời giới thiệu/nút hồ sơ từ 10 thành 7 huy hiệu. Ba PNG chưa dùng được giữ trong kho asset nhưng không hiển thị thành mục khóa hoặc tiến độ thiếu dữ liệu.
- Dùng PNG hiện tại làm fallback cục bộ. Sau khi có URL S3, truyền `imageUrl` trong danh mục và ưu tiên URL; tải lỗi hoặc offline thì dùng PNG theo `assetKey`. Không cần sửa quy luật hoặc bản ghi đã đạt khi đổi nơi lưu ảnh.
- Chủ dự án gửi mapping `code -> imageUrl` cho 7 mã hoạt động; nếu tải cả 10 PNG lên S3 thì chỉ gắn URL cho 7 mã này ở đợt đầu. Nên dùng đường dẫn ổn định có phiên bản, ví dụ `achievements/v1/01-first-step-achievement.png`. URL hiển thị phải đọc được từ app, không phải link quản trị S3. Không đưa khóa AWS vào FE.
- Không cần tải Lottie, không dùng hoạt ảnh JSON. Giữ PNG đúng tỉ lệ và tiết kiệm bộ nhớ khi hiển thị lưới.

## 8. Dữ liệu cũ

- Kiểm tra chất lượng lịch sử trước khi backfill: chỉ tính các lượt/giao dịch có bằng chứng rõ ràng. Không suy diễn `currentStreak`, số dư hiện tại hoặc tên nhiệm vụ thành lịch sử đã hoàn thành.
- First Step, Hard Worker, Midas Touch và Collector có thể tính từ lịch sử hợp lệ nếu còn đủ liên kết. Saver chỉ suy ra từ lịch sử đầy đủ hoặc số dư hiện tại; không tự giả định từng có 500 sao.
- Trong schema hiện tại, Inventory cũ không có liên kết bền vững tới giao dịch SPEND cụ thể. Backfill báo số lượt thiếu bằng chứng và bỏ qua Collector cho các bản ghi này; không ghép gần đúng theo thời gian/giá món quà. Từ khi bật tính năng, audit lưu cả Inventory ID và Transaction ID trong cùng giao dịch.
- Morning/Night cần thời điểm nộp, buổi và hạn áp dụng tại lần nộp; thiếu bằng chứng thì bắt đầu theo dõi từ ngày bật tính năng, không suy ra đúng giờ từ thời điểm duyệt hoặc lịch đã bị sửa.
- Huy hiệu cũ ngoài bộ 7 không xóa hoặc chuyển sang huy hiệu mới chỉ dựa vào tên. Giữ dữ liệu để đối soát nhưng không cộng vào tổng 7 huy hiệu. Đánh giá listener cũ để chỉ còn một nơi cấp bộ huy hiệu mới, không mở rộng các luật streak/Level cũ.
- Backfill chạy từng đợt, có dry-run, gọi lại không trùng và thống kê kết quả. Đề xuất không gửi dồn push cho thành tựu lịch sử; gom thông báo trong app.

## 9. Thứ tự triển khai

1. Chốt danh mục 7 mã/PNG/tên hiển thị và snapshot thời gian dùng cho hai huy hiệu theo buổi.
2. Thiết kế migration, danh mục và dữ liệu đóng góp; xử lý bản ghi cũ trùng.
3. Tích hợp transaction duyệt nhiệm vụ/cộng sao/đổi quà, cập nhật tiến độ và bằng chứng mà không thay đổi quy tắc cộng/trừ sao hiện có.
4. API + Swagger + Orval; nối tiến độ/đã đạt vào giao diện hiện có, chuyển bộ sưu tập từ 10 sang 7 mục hoạt động.
5. Outbox socket/push, popup chúc mừng và ghi nhận đã xem.
6. Kiểm thử, backfill có kiểm soát rồi bật; nhận mapping URL S3 khi có để chuyển nguồn ảnh.

Không cần chờ S3 để làm nghiệp vụ hoặc kiểm tra giao diện.

## 10. Kiểm chứng bắt buộc

- Đủ/thiếu đúng một đơn vị cho từng ngưỡng; nhận huy hiệu một lần.
- Cùng một lượt duyệt đồng thời/AI và phụ huynh/retry không tăng tiến độ hoặc tạo huy hiệu trùng; kiểm tra unique bằng PostgreSQL thật.
- Duyệt trễ vẫn giữ đúng giờ nộp; bài bị từ chối/nộp lại/EXPIRED không bị tính sai. Đổi buổi/hạn sau khi nộp không viết lại bằng chứng đã ghi nhận; xác nhận hộ thiếu thời điểm nộp không tự được tính đúng giờ.
- Hai huy hiệu theo buổi tuân theo hạn riêng/hạn làm lại hiện có, phân biệt MORNING/AFTERNOON/EVENING, sát nửa đêm theo giờ Việt Nam; không tự thêm giờ giới hạn.
- Midas: tiêu sao/trừ sao không giảm tổng kiếm được; hoàn/chuyển sao không bị tính thu nhập mới. Saver: chạm 500 rồi đổi quà ngay vẫn đạt.
- Collector: mua đồng thời, mua cùng món, giao dịch rollback, quà chờ trao theo quy tắc đã chốt.
- Outbox retry, socket/push lặp, offline/reconnect, popup đang có camera/cuộc gọi; chỉ truy cập dữ liệu đúng bé/gia đình.
- S3 tải được/tải lỗi/offline vẫn hiện PNG fallback. Kiểm tra thực tế Android/iOS và cỡ chữ lớn.
- API/UI chỉ có 7 huy hiệu hoạt động, đúng ba nhóm; ba mã hoãn không được cấp hoặc cộng vào tiến độ. Huy hiệu cũ và PNG chưa dùng vẫn được bảo toàn. Không thay đổi streak thú cưng, nhắc tự động, Level, số dư hoặc phần thưởng hiện tại.

## 11. Kết quả triển khai và phạm vi đã kiểm tra

- Đã thêm danh mục 7 URL S3, migration `20261216090000_achievements`, audit, unique grant, snapshot lần nộp, outbox độc lập socket/push và API có phân quyền. Đã gỡ đăng ký listener cấp huy hiệu streak cũ; bảo toàn dữ liệu đã cấp.
- Đã tích hợp vào transaction duyệt nhiệm vụ, Ledger và đổi quà. Đã export Swagger và sinh client Orval riêng bằng `npm run generate:api:achievements`; không chỉnh tay client sinh tự động.
- Mobile dùng dữ liệu thật, ba nhóm/7 huy hiệu, trạng thái khóa/tiến độ/ngày nhận/Mới, ảnh S3 có fallback PNG. Popup gom huy hiệu chưa xem, tuân theo bộ chặn modal/camera/cuộc gọi hiện có; mạng lỗi có thể để sau mà không tự đánh dấu đã xem.
- Local: migration áp dụng thành công; backfill đã dry-run rồi apply theo bằng chứng. Không chạy migration/deploy production. Hướng dẫn vận hành và phục hồi tại `apps/nestjs-core/src/modules/achievements/context.md`.
- Đã qua build Core/Worker, 248 unit test Core (5 test có sẵn bị skip), 66 test Worker, 25 test HTTP liên quan và bài tích hợp PostgreSQL trên schema riêng. Bài PostgreSQL kiểm tra SQL migration mới, giữ bản cấp sớm nhất khi trùng, duyệt/mua đồng thời, rollback, transfer không cộng thu nhập, duyệt muộn dùng snapshot, unique grant và backfill lặp.
- Mobile: TypeScript/lint và 6 test SpeechButton qua; đã xem lưới và chi tiết trên Samsung A51 với dữ liệu thật. Cả 7 URL S3 đã được kiểm tra HTTP 200 `image/png`.
- Chưa xác nhận thông báo Firebase thực tế tới điện thoại, iOS, chế độ chữ lớn hoặc toàn bộ luồng cuộc gọi/camera trên thiết bị. Các test outbox/Worker dùng mock cho socket/BullMQ/Firebase; không coi đó là chứng nhận push đã hiển thị.
