# FINDKIDS CHORE - Family Module Context (Backend)

## 🎯 Mô tả Module (Module Description)

Module Family chịu trách nhiệm quản lý thông tin Gia đình và các thành viên trong gia đình (Phụ huynh & Trẻ em). Bao gồm:

- Lấy thông tin gia đình kèm danh sách thành viên (getFamilyDetails).
- Thêm thành viên mới vào gia đình (addFamilyMember).
- Khi tạo bé từ onboarding, `parentAlias` (nếu gửi) cập nhật cho phụ huynh đang xác thực trong cùng giao dịch tạo bé. Dữ liệu thành viên trả thêm `displayName` ưu tiên bí danh, giữ nguyên `name` là tên hồ sơ.
- Cập nhật thông tin gia đình & hồ sơ của trẻ (updateKidProfile).
- `allowProofPhotoUpload` mặc định `false`, chỉ phụ huynh cùng gia đình được cập nhật qua `PUT /api/v1/family/members/:childId`. `GET /api/v1/family` và `GET /api/v1/auth/me` trả lại giá trị để Mobile cho bé chọn ảnh thư viện làm minh chứng; việc upload, duyệt AI/phụ huynh và Ledger vẫn dùng luồng hiện có.
- Phụ huynh có thể cập nhật từng trường tên, ngày sinh, ảnh đại diện và tùy chọn đọc nhiệm vụ của bé cùng gia đình. Ngày sinh trả theo `YYYY-MM-DD` và chỉ có trong danh sách thành viên khi phụ huynh yêu cầu.
- Quản lý mã mời gia đình (Invite Code).
- Xử lý luồng phụ huynh rời khỏi gia đình (leaveFamily).

---

## 🔄 Lịch sử Cập nhật Chi tiết (Recent Updates)

### 1. Đồng bộ Alias members & Trường avatarUrl

- Đồng bộ bí danh Response API: Trong hàm getFamilyDetails, bổ sung thuộc tính members: family.users để khớp 100% với Swagger DTO và Client Swagger frontend.
- Hỗ trợ avatarUrl khi tạo thành viên: Cập nhật hàm addFamilyMember cho phép nhận và lưu trường avatarUrl vào CSDL PostgreSQL khi khởi tạo tài khoản bé.

### 2. Bổ sung cột isOwner vào Database & Sắp xếp Thành viên

- Thêm cột isOwner vào Model User: Bổ sung isOwner Boolean @default(false) trong schema.prisma và đã thực thi npx prisma db push.
- Tự động cấp quyền Owner khi Đăng ký: Khi Phụ huynh khởi tạo gia đình mới, tài khoản sẽ tự động được gán isOwner: true.
- Trả về isOwner chuẩn từ Database: Hàm getFamilyDetails lấy trực tiếp cờ isOwner từ database kết hợp orderBy: { createdAt: asc }, sẵn sàng cho tính năng chuyển quyền chủ sở hữu.

### 3. Hỗ trợ Tùy chọn Giọng nói (VoiceOver TTS) cho Trẻ em

- **Bổ sung cột `isVoiceOver` vào Model User**: Bổ sung `isVoiceOver Boolean @default(false)` trong `schema.prisma` cho phép phụ huynh bật/tắt đọc nhiệm vụ bằng giọng nói cho tài khoản bé.
- **Cập nhật DTO & Zod Schema**: Bổ sung `isVoiceOver` vào `UpdateKidProfileSchema` (gói `@findkids/ts-types`) và `FamilyMemberDto` trong `family.dto.ts`.
- **Cập nhật FamilyService**:
  - `getFamilyDetails`: Trả về thuộc tính `isVoiceOver` cho từng thành viên trong mảng `members`.
  - `updateKidProfile`: Cho phép Phụ huynh cập nhật trạng thái `isVoiceOver` khi chỉnh sửa hồ sơ của bé.

### 4. Tích hợp Event-Driven (Tự động hóa Chat Group)

- **Phát sự kiện `family.member.added`**: Cập nhật hàm `addFamilyMember` để phát (emit) sự kiện thông qua `EventEmitter2` ngay khi Profile bé được tạo thành công.
- **Mục đích (Decoupling)**: Giúp `ChatModule` đứng từ xa nghe được tín hiệu và tự động đưa tài khoản bé vào Nhóm Chat Gia đình (Default Group) trên DynamoDB, mà không cần import `ChatService` vào đây.

---

## 🚀 Kế hoạch Tính năng Tương lai (Roadmap / Saved Notes)

### 1. Phân cấp Cây Gia Đình (Family Tree) & Danh xưng

- **Vấn đề**: Hiện tại hệ thống chỉ phân biệt `Role.PARENT` và `Role.KID`. Giao diện di động cần hiển thị chi tiết các danh xưng (Ông, Bà, Bố, Mẹ, Anh, Chị, Em).
- **Giải pháp Đề xuất**:
  - KHÔNG thay đổi `Role` (để bảo toàn logic Guard/RBAC).
  - Bổ sung Enum `FamilyTitle` vào bảng `User` (`GRANDPA`, `GRANDMA`, `DAD`, `MOM`, `OLDER_BROTHER`, `OLDER_SISTER`, `YOUNGER_BROTHER`, `YOUNGER_SISTER`, `OTHER`).
  - Cập nhật API để khi Thêm thành viên, Frontend có thể gửi kèm `familyTitle`.
  - Frontend sẽ sử dụng `familyTitle` để nhóm (group by) và hiển thị Cây gia đình ở màn hình `family.tsx`.

## Hồ sơ phụ huynh

- `POST /api/v1/family/parents` tạo hồ sơ chờ tham gia cho chủ gia đình. `GET`, `PATCH` và `DELETE /api/v1/family/parents/:parentId` dùng phạm vi tài khoản đăng nhập. Phụ huynh sửa hồ sơ của mình. Chủ gia đình có thể sửa hồ sơ chưa tham gia và chưa có email. Ngày sinh được trả dưới dạng `YYYY-MM-DD`.
- `POST` và `PATCH` nhận URL ảnh đại diện qua trường tùy chọn `avatarUrl`. Bỏ qua trường này khi cập nhật sẽ giữ ảnh hiện tại.
- Chủ gia đình cấp lại mã cho hồ sơ phụ huynh đăng nhập bằng mã, kể cả sau khi hồ sơ đã tham gia. Hồ sơ có email và chủ gia đình dùng luồng đăng nhập tài khoản. Mã phụ huynh được tiêu thụ trong giao dịch để chỉ dùng một lần.
- Chỉ chủ gia đình được xóa hồ sơ phụ huynh hoặc bé thuộc gia đình qua `DELETE /api/v1/family/parents/:parentId` và `DELETE /api/v1/family/members/:childId`. Xóa một phụ huynh thành viên sẽ chuyển các nhiệm vụ đã giao sang chủ gia đình. Xóa hồ sơ bé sẽ xóa dữ liệu liên quan theo các khóa ngoại hiện có.
- Khi chủ gia đình tự xóa, Backend chuyển quyền và nhiệm vụ cho phụ huynh thay thế có email đã xác thực trước khi xóa. Nếu gia đình còn thành viên và chưa có người thay thế, API trả `409`.

## Xóa hồ sơ và thu hồi truy cập (16/12/2026)

- Người thay thế chủ cần ACTIVE và email đã xác minh. `prepareProfileDeletion` ghi manifest tối thiểu và outbox `ProfileDeletion` cùng transaction xóa; snapshot không chứa token/mật khẩu và loại bỏ query string của URL media. Huy hiệu/contribution/notice có FK cascade. Notice nhắc việc và audit liên quan được dọn theo đúng chore ID; không xóa audit của nhiệm vụ được chuyển sang phụ huynh khác.
- Phần thưởng riêng từng được người khác mua sẽ được chuyển thành phần thưởng chung trước khi xóa bé, giữ Inventory của họ.
- Core xử lý outbox mỗi 2 giây: lease 5 phút bằng PostgreSQL `FOR UPDATE SKIP LOCKED`, checkpoint riêng từng bước realtime/session/call/chat/media. Các bước thu hồi độc lập vẫn được thử khi một bước khác lỗi. Retry lùi dần tối đa 1 giờ, 10 lần rồi FAILED. Lease hết hạn tự được tiếp tục sau restart.
- Socket handshake và từng packet kiểm tra tài khoản/phiên hiện tại; mỗi replica rà lại socket cục bộ mỗi 2 giây. Broadcast gia đình/chat dùng danh sách User hiện tại để chọn room cá nhân. Luồng phát token/gia hạn kiểm tra lại chủ thể sau khi tạo khóa để xử lý việc xóa chạy đồng thời.
- Chat/media được quét cuối sau 16 phút để chờ request và presigned upload 15 phút hết hiệu lực. Thread cần dọn được ghi bền vững trước khi xóa cạnh DynamoDB. Giữ lịch sử chung khi còn người dùng; xóa partition cá nhân, và xóa thread/media khi không còn người cần lịch sử. Chặn đọc/ghi ngoài scope; trò chuyện với người đã xóa chỉ đọc và đánh dấu đã đọc.
- S3 chỉ dọn prefix chứng minh thuộc tài khoản/nhiệm vụ/thread được xóa trong bucket cấu hình. Bỏ qua object còn tham chiếu trong User/AssignedChore/ShopItem hoặc lịch sử chat được giữ; không xóa ảnh huy hiệu/template hoặc URL ngoài hệ thống. Asset bucket kiểu cũ không rõ chủ sở hữu được đánh dấu REVIEW_REQUIRED, không báo đã hoàn tất.
- LiveKit: bỏ participant kèm `revokeTokenTs`, kết thúc direct call và giữ group còn người khác; CAS khi cập nhật session Redis tránh ghi đè heartbeat mới. Token mới có TTL 5 phút; webhook loại chủ thể không còn trong DB khi join lại. Cần server LiveKit hỗ trợ tùy chọn thu hồi token và webhook hoạt động.
- Thành công DELETE vẫn trả response cũ sau transaction PostgreSQL; không có field/API mới cho Mobile, nên không cần đổi kiểu Orval. Tác vụ ngoài DB có thể còn PENDING/RETRY/FAILED/REVIEW_REQUIRED; không coi response DELETE là chứng nhận đã xóa xong file.

### Vận hành

- Migration mới: `20261216120000_profile_deletion`. FK tạo NOT VALID để không tự xóa orphan lịch sử; vẫn kiểm soát ghi mới và cascade ngay.
- `node scripts/profile-deletion-maintenance.cjs`: dry-run số orphan và số job theo trạng thái, không in thông tin cá nhân.
- `--apply`: chỉ cho local ngoài production; backup JSONL theo batch vào `outputs/profile-deletion/` (gitignored), fsync trước commit xóa, rồi validate FK. Dọn lỗi có thể chạy lại sau dry-run; dữ liệu đã xóa chỉ phục hồi từ backup.
- `--retry=<deletion-id> --apply`: chạy lại job FAILED, giữ checkpoint hoàn tất. REVIEW_REQUIRED cần đối soát ownership trước, không tự retry để ép xóa.
- Không xóa `ProfileDeletion` pending/failed khi rollback app. Bản ghi hoàn tất giữ ID tối thiểu cho phân quyền đọc lịch sử người đã xóa; manifest được dọn khi hoàn tất. Không chạy migration/deploy production trong phiên triển khai này.
- Kiểm thử: `profile-deletion.postgres.integration.cjs`, `profile-deletion.redis.integration.cjs`, các spec cleanup/resources/auth và HTTP. PostgreSQL dùng schema tạm riêng; Redis chỉ tạo/xóa khóa fixture UUID. DynamoDB/S3/LiveKit/Firebase trong test resource là mock, chưa phải kiểm thử xóa tài nguyên production.
