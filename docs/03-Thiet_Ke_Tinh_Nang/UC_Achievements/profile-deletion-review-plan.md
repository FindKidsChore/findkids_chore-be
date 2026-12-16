# Rà soát và kế hoạch hoàn thiện xóa hồ sơ bé/phụ huynh

Ngày: 16/12/2026. Trạng thái: **đã triển khai theo phê duyệt**. Migration và kiểm tra orphan đã chạy trên local; không xóa hồ sơ thật của gia đình, không triển khai production.

## 1. Kết quả rà soát ban đầu (trước triển khai)

### Chức năng đã có

| Luồng                    | Backend                                                                                                                                                | Mobile                                                                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Xóa bé                   | `DELETE /api/v1/family/members/:childId`, chỉ chủ gia đình, kiểm tra đúng gia đình, xóa User trong transaction                                         | `app/kid-profile.tsx`: nút xóa chỉ hiện với chủ gia đình, có xác nhận theo tên, chặn bấm trùng và tải lại danh sách |
| Xóa phụ huynh thành viên | `DELETE /api/v1/family/parents/:parentId`, chỉ chủ gia đình; chuyển nhiệm vụ đã giao sang chủ trước khi xóa                                            | `app/parent-profile.tsx`: dùng `canDelete` từ server, xác nhận, tải lại gia đình và quay lại                        |
| Chủ gia đình tự xóa      | Chuyển nhiệm vụ và quyền chủ cho phụ huynh có email đã xác minh; còn thành viên mà không có người thay thế thì trả 409; nếu chỉ còn chủ thì xóa Family | Sau thành công: hủy query, đăng xuất, xóa cache và về đăng nhập                                                     |

Nguồn: `family.service.ts`, `family.controller.ts`, hai màn hồ sơ Mobile và `schema.prisma`.

### Phần đang hoạt động đúng

- Backend kiểm tra quyền chủ và khóa dòng Family trong transaction; không dựa vào `familyId` do client tự khai.
- Xóa phụ huynh chuyển `AssignedChore.parentId` trước khi xóa, tránh cascade làm mất nhiệm vụ của bé.
- Xóa User đã cascade qua các quan hệ như nhiệm vụ của bé, Ledger, Inventory, Achievement, PetStreak/ngày hoạt động, InviteCode, Insight và ArchivedChoreOccurrence.
- `ShopItem.targetKidId` cũng cascade: phần thưởng riêng của bé có thể bị xóa, kéo theo Inventory tham chiếu tới vật phẩm đó. Cần kiểm tra tác động tới thành viên khác trước khi khẳng định dữ liệu của họ luôn được giữ nguyên.
- REST `JwtStrategy.validate` đọc lại User; token của User đã xóa bị từ chối ở request tiếp theo.
- Worker push đọc lại User/device token và bỏ qua khi không còn User. Vì vậy không kết luận rằng mọi job cũ đều tiếp tục gửi tới người đã bị xóa.

### Khoảng trống được xác nhận trước triển khai

| Mức ưu tiên | Phát hiện                                                                                                                   | Tác động cần xử lý                                                                                                         |
| ----------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| P0          | Xóa hồ sơ chưa thu hồi các khóa `jwt:public_key:*`, `jwt:session_meta:*` của người bị xóa                                   | Phiên Redis tồn tại tới khi hết hạn dù REST đã chặn bằng kiểm tra User                                                     |
| P0          | Socket handshake hiện dùng JWT và khóa Redis, lấy family từ token; chưa kiểm tra User/gia đình hiện tại trong DB            | Có đường kết nối lại socket bằng phiên còn hạn sau khi hồ sơ đã bị xóa; socket đang mở cũng chưa bị ngắt bởi luồng xóa     |
| P0          | Chưa có xử lý xóa thành viên cho socket/call, và chưa phát sự kiện xóa hồ sơ để các thiết bị đồng bộ                        | Thiết bị bị xóa có thể còn giao diện cũ; cần thu hồi truy cập, không chỉ làm nút xóa biến mất                              |
| P0          | Chat REST có đường đọc messages chỉ truyền `threadId` vào service; chưa thấy kiểm tra thành viên tại đường đọc này          | Phải kiểm tra quyền thread bằng người gọi hiện tại để lịch sử lưu lại không trở thành đường truy cập ngoài phạm vi         |
| P1          | `AchievementContribution`, `AchievementNotice` chưa có FK User hoặc bước xóa tường minh                                     | Audit/outbox có thể thành dữ liệu mồ côi sau xóa tài khoản                                                                 |
| P1          | `ChoreOverdueNotice`, `ChoreReminderDelivery` cũng không có quan hệ cascade; payload có thể chứa ID/tên nhiệm vụ            | Xóa User/nhiệm vụ chưa dọn toàn bộ bản ghi ngoài cascade                                                                   |
| P1          | Realtime huy hiệu phát theo outbox mà chưa kiểm tra lại User/gia đình                                                       | Có thể phát sự kiện cũ sau khi hồ sơ đã bị xóa; push huy hiệu đã kiểm tra User nên hai nhánh có hành vi khác nhau          |
| P1          | Job đã vào BullMQ không bị hủy bởi transaction PostgreSQL                                                                   | Cần worker kiểm tra lại đối tượng/người nhận; đặc biệt thông báo gửi phụ huynh còn tồn tại nhưng nói về bé/nhiệm vụ đã xóa |
| P1          | Chưa thấy luồng xóa dọn Redis presence, trạng thái chat DynamoDB, media S3 và participant LiveKit                           | Xóa bản ghi PostgreSQL chưa tương đương xóa toàn bộ dữ liệu ở các kho khác                                                 |
| P1          | Mobile chỉ thấy xử lý đăng xuất vì 401 từ query hồ sơ trong root; Axios chưa có xử lý chung cho trường hợp tài khoản bị xóa | Thiết bị khác có thể không thoát ngay; cần cả sự kiện trực tiếp lẫn phục hồi khi foreground/reconnect                      |

Phạm vi xác nhận là mã nguồn và unit test. Đã chạy lại **20 test ở hai suite Family/Parent Profile, đều qua**; các test dùng fixture/mock, chưa chứng minh cascade PostgreSQL, Redis, DynamoDB, S3 hoặc LiveKit thật.

## 2. Hành vi đề xuất để duyệt

1. Giữ các quyền xóa hiện tại: chỉ chủ gia đình được xóa hồ sơ bé/phụ huynh trong gia đình; không mở quyền tự xóa cho phụ huynh thường trong đợt này.
2. Xóa bé là xóa tài khoản và dữ liệu riêng của bé, gồm cả huy hiệu và bằng chứng đóng góp. Quy tắc giữ audit khi xóa **một nhiệm vụ** không áp dụng khi xóa **toàn bộ tài khoản**.
3. Xóa phụ huynh vẫn bảo toàn nhiệm vụ, sao và thành tựu của bé; chuyển người quản lý nhiệm vụ như hiện tại.
4. Chủ tự xóa: người thay thế phải là phụ huynh cùng gia đình, có email xác minh và tài khoản ACTIVE. Không chọn hồ sơ mời chưa tham gia. Nếu không có người thay thế và còn thành viên thì chặn, giải thích rõ trên UI. Gia đình chỉ còn chủ thì được xóa cả gia đình.
5. Không chuyển sao của người bị xóa cho thành viên khác và không tạo giao dịch phạt/hoàn sao giả.
6. Giữ lịch sử chat/cuộc gọi chung cho thành viên còn lại; hiển thị người đã xóa bằng tên trung tính, bỏ avatar/thông tin hồ sơ riêng. Đây là **đề xuất lưu lịch sử chung**, cần duyệt cùng kế hoạch; chưa phải hành vi xóa sạch mọi nội dung từng gửi.
7. Khi xóa cả gia đình cuối cùng, dọn dữ liệu thuộc gia đình đó trong các kho liên quan. Không xóa ảnh huy hiệu S3, template hoặc asset dùng chung toàn hệ thống.
8. PostgreSQL xác nhận xóa trong transaction; dọn tài nguyên bên ngoài có trạng thái riêng và retry sau commit. Không tuyên bố dọn xong S3/DynamoDB chỉ vì API trả thành công.

## 3. Thiết kế Backend

### 3.1. Giao dịch xóa và dữ liệu PostgreSQL

- Chuẩn hóa hai luồng xóa qua một dịch vụ điều phối, tái sử dụng kiểm tra scope/khóa Family hiện có.
- Trước khi xóa, chụp danh sách ID User/Family, ID nhiệm vụ thực sự bị xóa và khóa tài nguyên cần dọn. Không lưu JWT, FCM token, thông tin đăng nhập hoặc nội dung chat vào bản ghi điều phối.
- Với phụ huynh: chuyển nhiệm vụ và quyền chủ trước; các nhiệm vụ được giữ lại không được đưa vào danh sách hủy nhắc/xóa media.
- Với bé: dọn audit/outbox riêng, cùng các notice chứa tham chiếu tới bé/nhiệm vụ bị xóa, kể cả notice có người nhận là phụ huynh.
- Thêm FK `onDelete: Cascade` từ `AchievementContribution` tới User; `AchievementNotice` tới User/Family nếu quan hệ phù hợp với phạm vi. FK chỉ theo người nhận không thay thế bước hủy notice tham chiếu gián tiếp tới người bị xóa.
- `ChoreReminderDelivery` cần được dọn theo tập chore ID đã chụp trong lần xóa tài khoản. Vẫn giữ audit này khi chỉ xóa một nhiệm vụ theo chính sách hiện hành.
- Kiểm tra phần thưởng dành riêng cho bé và Inventory liên quan: không cascade mất lịch sử/kho quà của thành viên khác ngoài ý muốn; chọn lưu snapshot hoặc ngừng hiển thị vật phẩm nếu có tham chiếu cần giữ.
- Thêm outbox điều phối dọn tài khoản trong **cùng transaction xóa**. Bản ghi này không cascade theo User vừa bị xóa và chỉ giữ dữ liệu tối thiểu cần để hoàn tất việc dọn.
- Mỗi thao tác có khóa duy nhất; retry/restart không chuyển quyền lần hai, không xóa nhầm thành viên mới và không tạo bản ghi điều phối trùng.
- Retry DELETE sau khi thành công phải có hợp đồng rõ: giữ 404 hiện tại hoặc trả kết quả thành công qua khóa idempotency đã xác thực. Không dùng việc trả thành công làm lộ ID của hồ sơ ngoài gia đình.

### 3.2. Chặn truy cập sau khi xóa — ưu tiên P0

- Socket handshake đọc User từ PostgreSQL và lấy family/role hiện tại; không dùng family claim cũ làm nguồn phân quyền.
- Rà các sự kiện socket chat/call/location: kiểm tra người gửi và quyền hiện tại trước thao tác. Gửi realtime tới thành viên hiện còn quyền; không chỉ dựa vào việc socket từng join room.
- Sau commit, gửi sự kiện thu hồi tới room cá nhân rồi ngắt mọi socket của User bị xóa; triển khai cho tất cả instance nếu chạy nhiều replica. Client không nhận được sự kiện vẫn phải bị Backend chặn.
- Thu hồi toàn bộ session key/meta cũ và key kiểu legacy của User bằng SCAN theo prefix chính xác, có phân trang. Không quét/xóa Redis toàn cục.
- Xử lý reconnect đua với xóa: kiểm tra lại quyền sau bước join hoặc có cơ chế phối hợp để socket mới không lọt qua đợt disconnect.
- Bảo vệ API đọc/ghi chat bằng user hiện tại và membership của thread. Người còn đăng nhập không được đọc tùy ý thread chỉ vì biết ID.
- Không chờ job dọn file/chat hoàn thành mới chặn truy cập. Lỗi Redis/DynamoDB không được làm REST chấp nhận User đã xóa; đường socket cần từ chối khi không xác minh được quyền.

### 3.3. Job, nhắc việc và push đang chờ

- Hủy/đánh dấu bỏ qua notice của đối tượng đã xóa; realtime và push cùng kiểm tra User/Family/đối tượng nguồn trước khi xử lý.
- Worker BullMQ kiểm tra lại người nhận và nguồn nhiệm vụ/cuộc gọi/thành viên còn hợp lệ trước khi gửi. Hủy job trong queue chỉ là hỗ trợ, không phải lớp bảo vệ duy nhất vì job có thể đang chạy.
- Bản ghi đã bị cascade xóa trong lúc worker đọc/xử lý được coi là kết thúc hợp lệ, không retry lỗi "record not found" vô hạn.
- Phân biệt lỗi hạ tầng cần retry với đối tượng đã xóa cần bỏ qua; lưu lý do và số lần thử mà không ghi dữ liệu riêng vào log.
- Thông báo đã được Firebase chấp nhận trước khi xóa không thể được bảo đảm thu hồi khỏi điện thoại. Mobile kiểm tra người nhận/nguồn còn tồn tại khi mở thông báo và không điều hướng vào hồ sơ cũ.

### 3.4. Dọn ngoài PostgreSQL

Outbox là nguồn bền vững; consumer có thể dùng BullMQ với khóa job theo deletion ID + bước xử lý. Trạng thái từng bước: PENDING → RUNNING → COMPLETED; lỗi có thể thử lại thành RETRY, vượt ngưỡng thành FAILED để theo dõi/chạy lại. Có lease để khôi phục job RUNNING khi worker tắt.

| Kho      | Việc làm                                                                                                                         | Giới hạn bảo vệ                                                                                                                                               |
| -------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Redis    | Session keys/meta, presence, các khóa call thuộc User/Family                                                                     | Dọn theo manifest/prefix chính xác; không xóa khóa của người quản lý mới                                                                                      |
| LiveKit  | Loại participant bị xóa, vô hiệu khả năng vào lại bằng token cũ theo khả năng SDK; kết thúc direct call hoặc cập nhật group call | Dùng cơ chế đối soát call hiện có; không đóng group call còn thành viên hợp lệ chỉ vì một người bị xóa                                                        |
| DynamoDB | Xóa partition trạng thái cá nhân và cạnh thread không còn quyền; xử lý danh tính đã xóa trong lịch sử chung                      | Phân trang/batch, idempotent; không quét/xóa cả bảng và không xóa tin nhắn chung nếu còn thành viên cần lịch sử                                               |
| S3       | Dọn avatar/minh chứng/file riêng không còn tham chiếu sau khi có manifest sở hữu đáng tin cậy                                    | Kiểm tra bucket/key/ownership; không xóa URL ngoài hệ thống hoặc asset dùng chung. Nếu chưa chứng minh được quyền sở hữu, báo cần đối soát, không tự suy đoán |

Không thể có một transaction ACID chung cho PostgreSQL/Redis/DynamoDB/S3/LiveKit. Đợt triển khai chỉ được coi là hoàn tất phần dọn ngoài DB khi có consumer, trạng thái, retry và kiểm thử cho từng kho; không chỉ thêm tên job vào kế hoạch.

## 4. Mobile

- Giữ nút xóa, bảng xác nhận theo tên, trạng thái đang xử lý và chống bấm trùng.
- Nội dung xác nhận phân biệt xóa bé, xóa phụ huynh thành viên và chủ tự xóa; nêu lịch sử chung được giữ theo quy tắc đã duyệt.
- Thiết bị thực hiện xóa tải lại gia đình, nhiệm vụ, ví/quà, huy hiệu, chat và call liên quan; bỏ cache của đúng hồ sơ, không xóa cache không liên quan khi chỉ xóa người khác.
- Thiết bị của người bị xóa: nhận sự kiện thu hồi thì dừng call, đóng modal, hủy request, xóa auth/cache/dữ liệu riêng đã lưu, hủy lịch nhắc local và về đăng nhập với lời giải thích ngắn.
- Khi offline bỏ lỡ sự kiện: foreground/reconnect kiểm tra lại phiên; 401 của phiên hiện tại dẫn đến đăng xuất một lần. Không đăng xuất nhầm phiên mới vì response 401 chậm của token cũ.
- Khi chuyển quyền chủ: các thiết bị còn lại cập nhật Family/`isOwner` và các nút quyền hạn.
- Nếu giữ response `{ success: true }` thì không đổi client sinh tự động. Nếu cần thêm trạng thái hoặc endpoint theo dõi dọn dữ liệu: cập nhật DTO/service/controller/Swagger/test trước, rồi sinh lại Orval.

## 5. Migration và dữ liệu đã mồ côi

1. Tạo báo cáo dry-run số lượng orphan theo bảng; không in tên, nội dung chat, token hoặc URL riêng.
2. Backup trước khi dọn; kiểm tra dữ liệu lịch sử có chủ sở hữu xác định được trước khi thêm FK. Notice/audit cố ý giữ sau xóa nhiệm vụ không tự động được xem là orphan tài khoản.
3. Dùng migration timestamp mới; không sửa migration huy hiệu đã áp dụng. Bổ sung outbox dọn tài khoản và index/FK cần thiết.
4. Việc dọn orphan cũ là tác vụ riêng có dry-run, batch, checkpoint và báo cáo. Không chạy xóa dữ liệu hàng loạt ngay khi app khởi động.
5. Rollback app vẫn giữ outbox/manifest để tiếp tục dọn; không thả bảng audit hoặc xóa trạng thái công việc chưa xong. Dữ liệu đã xóa vĩnh viễn chỉ phục hồi bằng backup, không thể hoàn tác chỉ bằng rollback schema.

## 6. Thứ tự triển khai

1. Chốt các quy tắc ở mục 2, đặc biệt quyền xóa và lưu lịch sử chung.
2. P0: kiểm tra quyền socket/chat, thu hồi phiên và đồng bộ đăng xuất; kiểm thử reconnect và nhiều thiết bị.
3. P1: migration, transaction xóa/manifest/outbox, audit huy hiệu và notice liên quan; kiểm tra cascade phần thưởng.
4. Consumer dọn Redis/call/chat/media có retry và trạng thái; kiểm tra từng kho riêng.
5. Mobile cache/local reminder, thông báo và thông báo lỗi rõ ràng; Swagger/Orval nếu có thay đổi hợp đồng.
6. Chạy dry-run orphan, kiểm thử tích hợp trên dữ liệu tách biệt và triển khai có theo dõi. Chưa commit/push/deploy cho tới khi được yêu cầu.

## 7. Tiêu chí nghiệm thu

- Chủ gia đình xóa được đúng đối tượng; phụ huynh thường/bé/người khác gia đình bị từ chối. Không tác động tới nhiệm vụ, ví, quà hoặc huy hiệu người không thuộc phạm vi xóa.
- Chủ tự xóa: chuyển quyền hợp lệ; chặn khi chỉ còn hồ sơ mời hoặc không còn người quản lý hợp lệ; gia đình chỉ có chủ được dọn đúng phạm vi.
- PostgreSQL thật: cascade đủ, không còn audit/outbox orphan; rollback khi bất kỳ bước DB lỗi; duyệt/cộng sao/mua quà đồng thời với xóa không để dữ liệu sống lại.
- Xóa đồng thời/retry/khởi động lại không tạo job trùng hoặc chuyển quyền sai; FK chặn contribution mới sau khi User bị xóa.
- REST token cũ, socket cũ, reconnect cũ, thread chat cũ và token call đã cấp đều được kiểm tra; có kịch bản nhiều instance và lỗi Redis.
- Job reminder/achievement đã chờ hoặc đang xử lý được bỏ qua đúng nguồn; không phát thông báo mới về hồ sơ bị xóa tới phụ huynh còn lại sau khi đã xác nhận nguồn không còn.
- DynamoDB/S3/LiveKit lỗi giữa chừng: ghi nhận bước chưa xong, chạy lại an toàn, bảo toàn tài nguyên chung; không báo đã dọn xong khi còn FAILED/PENDING.
- Mobile online/offline, restart, foreground, 401 cũ tới muộn, đang call/camera và local alarm đều xử lý được; không còn mở hồ sơ đã xóa từ push cũ.
- Chỉ tuyên bố đã kiểm thử tích hợp kho nào khi có dependency thật và test đã chạy; ghi riêng kết quả mock, Android và iOS.

## 8. Kết quả triển khai

- Migration mới `20261216120000_profile_deletion`: cascade cho contribution/notice, outbox dọn hồ sơ không phụ thuộc User bị xóa. Migration cũ được giữ nguyên. Đã kiểm tra SQL migration mới trên schema PostgreSQL tách biệt và áp dụng local.
- `prepareProfileDeletion` nằm trong transaction xóa: chụp ID nguồn cần dọn, xóa audit/notice đúng phạm vi; bảo vệ Inventory của thành viên khác và giữ nhiệm vụ được chuyển giao. Người thay thế chủ phải ACTIVE, có email xác minh.
- Thu hồi truy cập: socket kiểm tra User/phiên khi kết nối và mỗi packet; mỗi replica kiểm tra lại socket cục bộ mỗi 2 giây. Broadcast gia đình/chat dùng thành viên hiện tại. Auth kiểm tra lại chủ thể sau khi phát/gia hạn token để không trả phiên mới cho User vừa bị xóa.
- Chat có kiểm tra scope và quyền phụ huynh ở REST. Lịch sử với người đã xóa cho phép đọc/đánh dấu đã đọc, chặn gửi mới/gọi/upload. Job tin nhắn SYSTEM chậm không được tạo lại dữ liệu của Family đã xóa. Upload kiểm tra actor/target/chore/thread trước ký URL; ảnh icon chưa có chore ID dùng prefix người upload thay cho `general` chung.
- Outbox chạy ở Core, không thêm queue BullMQ mới: lease 5 phút, `FOR UPDATE SKIP LOCKED`, checkpoint độc lập, retry có backoff, FAILED sau 10 lần. Có REVIEW_REQUIRED cho media kiểu cũ không rõ quyền sở hữu; không báo hoàn tất giả. Job được xử lý lại sau restart khi lease hết hạn.
- Các bước thu hồi realtime/session/call chạy trước; chat/media quét cuối sau 16 phút để chờ request và presigned upload hết hạn. Ghi thread manifest trước khi xóa DynamoDB, giữ lịch sử chung, xóa dữ liệu riêng. S3 kiểm tra tham chiếu ở SQL **và chat còn được giữ**, không xóa asset dùng chung hoặc URL ngoài hệ thống.
- LiveKit dùng `revokeTokenTs`, webhook loại người đã xóa nếu join lại; giữ group còn người khác, kết thúc direct call, CAS khi sửa session Redis. Token gọi mới TTL 5 phút. Cần kiểm chứng server LiveKit thật hỗ trợ tùy chọn thu hồi này.
- Worker push bỏ qua nguồn đã xóa/ngoài gia đình; thông báo chat/đổi quà legacy không có ID nguồn đáng tin cậy được bỏ qua. Notice realtime huy hiệu/nhắc việc kiểm tra lại nguồn và xử lý mất bản ghi sau cascade.
- Mobile xử lý profile_deleted/session_revoked/401 và foreground/reconnect; chặn response cũ đăng xuất nhầm phiên mới, đóng call, xóa cache/preferences và nhắc local. Trò chuyện với người đã xóa hiển thị tên trung tính, bỏ avatar cũ và ẩn phần gửi/gọi.
- Giữ nguyên payload response API xóa và upload; không chỉnh tay Orval và không thêm DTO mới. Swagger bổ sung mô tả 403 của chat/upload; HTTP test kiểm tra scope và hợp đồng hiện có.
- Script `scripts/profile-deletion-maintenance.cjs` hỗ trợ dry-run, backup trước xóa theo batch, validate FK và chạy lại job FAILED. Dry-run/apply local xác nhận **0 orphan, 0 bản ghi bị xóa**; không có hồ sơ thật bị xóa để thử. FK đã validate trên local.

### Phạm vi kiểm chứng

- Đã có test unit cho retry/checkpoint/review, socket thiếu User, quyền chat, token phát đồng thời với xóa, upload nguồn đã xóa, media ownership và lưu lịch sử chat.
- PostgreSQL thật: schema riêng, migration mới, cascade, rollback, xóa đồng thời, khóa lease giữa hai worker, chuyển quyền/nhiệm vụ và bảo vệ Inventory khác. Đã chạy lại bài tích hợp huy hiệu để kiểm tra hồi quy.
- Redis thật: chỉ tạo/xóa khóa fixture UUID, xác nhận xóa các phiên/presence của User mục tiêu và giữ khóa User khác; không dùng FLUSH.
- HTTP liên quan: 28 test qua. Mobile: TypeScript/lint và 9 test lifecycle/giọng đọc qua; kiểm tra response 401 cũ và socket lặp.
- Các test tài nguyên DynamoDB/S3/LiveKit/Firebase dùng mock. Chưa xóa tài nguyên cloud thật, chưa thử luồng xóa trên Android/iOS của gia đình. Xóa S3 không đồng nghĩa mọi bản cache CDN biến mất ngay; phụ thuộc TTL/chính sách cache hiện có.
- Khi triển khai ở môi trường khác, cần áp dụng migration `20261216120000_profile_deletion` trước khi chạy bản Core/Worker mới. Chưa triển khai production các thay đổi của đợt hoàn thiện xóa hồ sơ.
