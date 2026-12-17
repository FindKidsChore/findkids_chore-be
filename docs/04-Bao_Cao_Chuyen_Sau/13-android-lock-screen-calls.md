# Cuộc gọi đến trên màn hình khóa Android: nguyên nhân và cách khắc phục

Cập nhật: **08/12/2026**, múi giờ **Asia/Ho_Chi_Minh**.

Tài liệu ghi lại đợt xử lý cuộc gọi của FindKids Chore trên Android, đối chiếu với mã nguồn tại thời điểm cập nhật. Thiết bị kiểm tra thực tế là **Samsung Galaxy A51, SM-A515F, Android 10 / API 29**. Không chứa tài khoản, định danh thiết bị, push token hoặc thông tin xác thực production.

## 1. Kết quả và phạm vi hiện tại

- Đã bổ sung luồng nhận FCM native, thông báo cuộc gọi và Activity hiển thị trên màn hình khóa, thay vì phụ thuộc hoàn toàn vào React Native/Socket.IO.
- Người dùng đã xác nhận A51 **hiện giao diện cuộc gọi đến khi khóa màn hình** trong lần gọi lại. Đây là kết quả của một kịch bản đã thử, chưa phải xác nhận hoạt động ổn định trên mọi hãng máy, mọi trạng thái ngủ hoặc mọi phiên bản Android.
- Đã xác định lỗi riêng: phụ huynh bấm **Từ chối**, giao diện native đóng nhưng máy gọi vẫn chờ. Luồng từ chối trước đây phụ thuộc Socket trong khi Socket của máy nhận đã mất kết nối.
- BE đã bổ sung API từ chối qua HTTP và đẩy commit `67a01c75f76b55317f2e7859010a389a471d6c1d` lên `main`. **Chưa xác nhận CI/deploy của commit này hoàn tất** trong phiên xử lý.
- FE có mã dùng API từ chối HTTP và module Android trong working tree. **Chưa commit/push các thay đổi FE này** tại thời điểm ghi tài liệu; chưa xác nhận thử lại từ chối trên hai điện thoại bằng APK chứa bản sửa mới nhất.
- Các thay đổi không yêu cầu migration database. Phần Android native yêu cầu APK mới; Metro reload không thể bổ sung native module vào APK cũ.

Trong tài liệu này, **khóa màn hình** là máy vẫn bật, đã đăng nhập app rồi khóa bằng nút nguồn. Khóa màn hình, Android thu hồi tiến trình, vuốt app khỏi danh sách gần đây, buộc dừng ứng dụng và tắt nguồn là các trạng thái khác nhau; không dùng kết quả của trạng thái này để kết luận cho trạng thái khác.

## 2. Triệu chứng và nguyên nhân

| Triệu chứng                                                                        | Nguyên nhân hoặc bằng chứng                                                                                                                                                   | Hướng xử lý                                                                                                                                                                                               |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App mở thì nhận cuộc gọi, khóa màn hình lại không sáng màn hình, không chuông/rung | Banner React Native cần JS chạy; Socket không phải kênh đánh thức thiết bị. Chỉ có giao diện trong app chưa đủ để trình bày cuộc gọi khi app ở nền                            | Nhận FCM bằng service native, tạo thông báo CATEGORY_CALL và full-screen Activity khi hệ điều hành cho phép                                                                                               |
| FCM có payload thông báo nhưng service native không xử lý cuộc gọi lúc app ở nền   | Với thông báo có cả notification và data, Android có thể đưa thông báo vào khay; dữ liệu được xử lý khi người dùng chạm, thay vì gọi ngay handler như luồng data-only         | Worker gửi cuộc gọi Android bằng data-only, priority high, hạn sống giới hạn theo thời hạn chuông gốc. [Quy tắc FCM khi ở nền](https://firebase.google.com/docs/cloud-messaging/android/receive-messages) |
| Không nhận thông báo dù token mới còn hợp lệ                                       | Trên A51, có lần chưa thấy giao nhận FCM trước khi mở app; sau khi mở app và gọi lại đã nhận được. Token hợp lệ hoặc Firebase chấp nhận gửi không chứng minh thiết bị đã nhận | Tách chẩn đoán server gửi, thiết bị nhận và Android trình bày. Chưa có đủ bằng chứng để quy toàn bộ hiện tượng cho Doze hoặc kết luận đã sửa dứt điểm                                                     |
| Có thông báo nhưng không có giao diện toàn màn hình                                | Quyền thông báo/channel hoặc quyền full-screen có thể bị tắt. Android 14+ kiểm soát riêng full-screen intent                                                                  | Kiểm tra quyền thực tế; cung cấp lối vào cài đặt hệ thống; giữ thông báo cuộc gọi có nút thao tác khi được phép                                                                                           |
| Bấm Từ chối đóng màn native nhưng máy gọi vẫn chờ                                  | Đóng Activity chỉ là thay đổi trên máy nhận. Luồng JS cũ cần Socket kết nối để gửi từ chối; A51 đã có log Socket ngắt trước thao tác này                                      | Gửi HTTP có xác thực ngay khi có auth, giữ pending action đến khi server phản hồi, retry lỗi tạm thời trong hạn chuông                                                                                    |
| Đổi chiều gọi thì máy bé từ chối được                                              | Luồng từ chối cũ có thể hoạt động khi Socket của thiết bị đó vẫn kết nối. Chưa có log tương ứng của máy bé để kết luận chính xác phiên đó                                     | Kiểm thử cả hai chiều và ghi trạng thái Socket; không thiết kế quyền từ chối phụ thuộc vai trò phụ huynh/bé                                                                                               |
| Chuông xuất hiện lại sau hủy, hoặc thao tác cũ tác động cuộc gọi mới               | Push, Socket và thao tác native có thể đến trùng hoặc sai thứ tự                                                                                                              | Dedupe theo callId, kiểm tra recipient, hạn chuông gốc, tombstone và quyết định accept/reject nguyên tử phía server                                                                                       |

High-priority FCM được thiết kế để cố gắng giao thông báo khẩn ngay cả trong Doze, nhưng không phải cam kết mọi thiết bị luôn nhận ngay. Handler nên trình bày thông báo nhanh trong thời gian xử lý ngắn được cấp. [Tài liệu ưu tiên FCM](https://firebase.google.com/docs/cloud-messaging/android-message-priority)

## 3. Các lớp cần phân biệt khi chẩn đoán

Một cuộc gọi đi qua nhiều bước độc lập:

1. **Nghiệp vụ và quyền:** caller/recipient đúng gia đình, thread membership hợp lệ, phiên gọi được tạo.
2. **Gửi push:** Core đưa job vào BullMQ, Worker chọn token và gửi FCM.
3. **Giao nhận thiết bị:** Google Play services/FCM giao message tới ứng dụng nhận.
4. **Trình bày native:** service xác thực envelope rồi tạo notification/Activity trên màn hình khóa.
5. **Thao tác:** Nhận/Từ chối được gửi về server và đồng bộ sang máy gọi.
6. **Media:** sau nhận, app xin quyền và kết nối LiveKit để truyền âm thanh/video.

FCM gửi thành công không đồng nghĩa Activity đã mở. Activity đóng không đồng nghĩa server đã từ chối. API cấp LiveKit token thành công không chứng minh âm thanh hoặc thông báo màn hình khóa hoạt động.

Lỗi `GET /chat/call/token` trả **403** từng gặp trước đó thuộc lớp quyền/thread membership, được xử lý riêng. Không sửa lỗi này bằng cách bỏ kiểm tra gia đình hoặc membership, và không nhầm nó với lỗi trình bày cuộc gọi khi khóa màn hình.

## 4. Kiến trúc sau khi sửa

```mermaid
sequenceDiagram
    participant B as Máy gọi B
    participant C as NestJS Core
    participant W as Worker / FCM
    participant N as Android native máy A
    participant J as JS máy A
    B->>C: call_initiate
    C-->>B: call_ringing
    C->>W: Queue INCOMING_CALL và deadline gốc
    W->>N: Data-only, high priority, recipientId
    N->>N: Kiểm tra recipient, callId, expiry, tombstone
    N-->>N: CallStyle + full-screen intent nếu được phép
    alt Người nhận từ chối
        N->>N: Đóng giao diện/chuông, giữ pending REJECT
        N-->>J: Phát sự kiện action nếu JS đang hoạt động
        J->>C: POST /chat/call/:callId/reject + JWT
        C->>C: Kiểm tra quyền và quyết định Redis
        C-->>B: call_rejected qua Socket
        C-->>J: 200, rejected true hoặc false
        J->>N: Xóa pending đã được xác nhận
    else Người nhận nghe máy
        N->>N: Yêu cầu mở khóa theo cơ chế Android
        N->>J: Pending ANSWER và mở app
        J->>C: Lấy lại phiên, kiểm tra auth/Socket/quyền media
        J->>C: Accept theo signaling hiện có
        J->>J: Kết nối LiveKit
    end
```

Sơ đồ mô tả đường đi dự kiến khi có phiên JS đã xác thực. Nếu tiến trình JS không còn chạy hoặc mất auth, native có thể giữ thao tác chờ nhưng chưa thể thực hiện request HTTP thay JS.

### 4.1. Core và Worker

Core tạo thời hạn chuông từ `createdAt + 60 giây`, không kéo dài thêm 60 giây ở mỗi lần retry. Payload chứa callId, loại cuộc gọi, thông tin người gọi và thời hạn. Worker gắn `recipientId` từ người nhận được server xác định.

`buildCallPush` thực hiện:

- Android không dùng thuộc tính `notification` chung cho message cuộc gọi; dùng data-only và `priority: high`.
- Cuộc gọi đến có TTL bằng thời gian còn lại, tối đa 60 giây. Job đã hết hạn không được gửi thành cuộc gọi mới.
- Các sự kiện `CALL_CANCELLED`, `CALL_ENDED`, `CALL_ANSWERED_ELSEWHERE` là thông báo dọn trạng thái, không tạo chuông mới; TTL Android là 120 giây.
- iOS vẫn giữ APNs alert cho cuộc gọi đến; terminal events dùng APNs background. Đây không phải triển khai CallKit/PushKit cho iOS.
- Giữ các trường tương thích với receiver Expo cũ để hỗ trợ giai đoạn cài đặt APK mới dần dần.

### 4.2. Native Android

Module Expo local nằm trong `FINDKIDS_CHORE-MOBILE/modules/findkids-incoming-call/`:

| Thành phần                      | Trách nhiệm                                                                                                                        |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `CallMessagingService.kt`       | Kế thừa ExpoFirebaseMessagingService; xử lý incoming/terminal call, chuyển push thông thường cho Expo; kế thừa xử lý token refresh |
| `CallEnvelope.kt`               | Kiểm tra loại sự kiện, recipient, callId, expiry; định nghĩa chuông tối đa 60 giây và tombstone 180 giây                           |
| `IncomingCalls.kt`              | Quản lý call/action đang chờ, tombstone, channel, notification, PendingIntent và dọn trạng thái                                    |
| `IncomingCallActivity.kt`       | Giao diện native trên keyguard, Nhận/Từ chối và tự đóng khi hết hạn hoặc call không còn                                            |
| `CallActionReceiver.kt`         | Nhận thao tác Từ chối từ notification                                                                                              |
| `FindKidsIncomingCallModule.kt` | Bridge với JS, đồng bộ recipient, pending action và quyền/cài đặt                                                                  |
| `plugins/withIncomingCalls.js`  | Loại receiver service Expo gốc khỏi manifest merge để chỉ còn một FCM entry point qua subclass                                     |

Channel **`incoming-calls-v2`** dùng importance HIGH, âm thanh ringtone, rung, visibility PUBLIC và thông báo CallStyle. Dùng channel mới để không kế thừa cấu hình âm thanh đã cố định của channel cũ. Quyết định cuối cùng về âm thanh, rung và trình bày thuộc Android và cài đặt người dùng.

Manifest khai báo `POST_NOTIFICATIONS`, `USE_FULL_SCREEN_INTENT`, Activity có `showWhenLocked`/`turnScreenOn`. Activity/service/receiver không export ra ngoài. PendingIntent chỉ định rõ component và immutable; mã hiện có cũng xử lý quyền khởi chạy từ PendingIntent ở API 35+.

Android 14+ kiểm tra `canUseFullScreenIntent()` trước khi gắn full-screen intent. App có hướng dẫn và liên kết tới cài đặt hệ thống khi thiếu quyền. **A51 trong đợt kiểm tra chạy Android 10**, nên kết quả A51 không xác nhận nhánh xin quyền Android 14+. [Thay đổi full-screen trên Android 14](https://developer.android.com/about/versions/14/behavior-changes-14)

### 4.3. Nhận cuộc gọi

1. Native Activity yêu cầu Android mở khóa; khóa bảo mật có thể yêu cầu PIN/vân tay.
2. Khi mở khóa thành công, lưu pending ANSWER và mở app chính.
3. JS chờ auth và Socket sẵn sàng, lấy lại phiên gọi từ server và kiểm tra lần nữa.
4. Sau kiểm tra phiên, đúng tài khoản và quyền microphone/camera, app dùng đường accept/LiveKit hiện có.

Không tự bỏ khóa bảo mật hoặc mở toàn bộ app phía trên keyguard. Native UI chỉ trình bày cuộc gọi đến. Nhánh API 24–25 không có `requestDismissKeyguard`, nên chuyển người dùng về luồng mở khóa/app banner hiện có.

### 4.4. Từ chối khi Socket không kết nối

Native đóng UI và chuông ngay để phản hồi thao tác. Đồng thời giữ pending action theo callId/recipient/deadline. JS xử lý REJECT độc lập với điều kiện Socket:

- Gọi `POST /api/v1/chat/call/:callId/reject` có JWT. Base URL của client phải khớp cấu hình prefix của môi trường.
- Không đợi Socket và không cần gọi API lấy phiên trước khi reject; server tự kiểm tra lời mời.
- Chỉ xóa pending sau phản hồi HTTP. Lỗi tạm thời giữ action và thử lại sau khoảng 1,5 giây trong hạn chuông.
- Code hiện tại dọn action khi gặp 403/410; không retry vô hạn thao tác đã hết hạn hoặc sai recipient.
- Một cuộc gọi khác đang mở trên máy nhận không ngăn việc từ chối lời mời native này.

BE dùng JWT để lấy user/family rồi gọi chung `EventsGateway.rejectCallForUser`, áp dụng cho cả HTTP và Socket. Không tin userId/familyId do client tự gửi. Server phát `call_rejected`, cập nhật CallLog và dọn busy state theo trạng thái cuộc gọi.

| Kết quả                   | Ý nghĩa                                                                     |
| ------------------------- | --------------------------------------------------------------------------- |
| `200 { rejected: true }`  | Lời mời được ghi nhận từ chối hoặc retry hợp lệ của lời mời nhóm đã từ chối |
| `200 { rejected: false }` | Không còn phiên hoặc trạng thái không cho phép reject; không tạo lại phiên  |
| `401`                     | Chưa có phiên xác thực hợp lệ                                               |
| `403`                     | Không có quyền với lời mời/gia đình này khi phiên còn tồn tại               |

CallId được kiểm tra theo contract Zod/Swagger. Caller, người không được mời hoặc người khác gia đình không có quyền reject một lời mời đang tồn tại. Participant đã join dùng leave/end, không dùng reject để kết thúc conference.

Direct accept/reject dùng chung quyết định Redis `SET NX`, TTL hiện tại **120 giây**. Sau reject, cleanup giữ marker quyết định theo callId đến hết TTL để một accept đã đọc snapshot cũ không hồi sinh phiên. Với group call, retry lời mời cũ đã reject không được xóa busy lock của cuộc gọi mới.

## 5. Dữ liệu, chống trùng và giới hạn

- Push và Socket cùng mang một callId; nhận trùng không được tạo hai phiên gọi.
- Terminal tombstone tồn tại 3 phút, chặn push incoming đến muộn của call đã đóng. Tombstone được giới hạn số lượng trong native preferences.
- Incoming/terminal/action phải đúng recipient đã đồng bộ khi đăng nhập. Logout/đổi tài khoản phải xóa hoặc thay recipient tương ứng.
- Native app-private preferences chỉ giữ metadata cần thiết cho call/action/tombstone. Không lưu JWT, PIN, mật khẩu hoặc LiveKit token vào module này.
- Auth hiện nằm trong RAM của `useAuthStore`. Khi Android tắt toàn bộ tiến trình, native có thể trình bày cuộc gọi từ recipient metadata đã lưu, nhưng HTTP reject/Socket accept vẫn cần một phiên JS được xác thực. **Bản sửa HTTP giải quyết mất Socket khi còn auth; chưa giải quyết đầy đủ cold start mất auth.**
- Mất mạng, FCM chưa tới máy, app bị buộc dừng hoặc máy tắt nguồn không được xem là tình huống đã bảo đảm hỗ trợ. Cần kiểm thử riêng và xác định chính sách sản phẩm cho từng trường hợp.
- Không dùng kết quả hoạt động khi đang mở app để kết luận về trạng thái khóa lâu/Doze.

## 6. Bằng chứng từ phiên xử lý

Các mốc sau là kết quả đã ghi nhận trong phiên điều tra, không phải một lần chạy lại khi viết tài liệu:

| Kiểm tra                      | Kết quả và giới hạn                                                                                                                                         |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| APK và Firebase production    | Đã đối chiếu cấu hình dự án Firebase giữa APK và server; không thấy lệch dự án                                                                              |
| Token người nhận              | Có token cũ không còn đăng ký và token mới hợp lệ. Kiểm tra Firebase dry-run không phải một thông báo thật và không xác nhận giao nhận trên điện thoại      |
| Quyền/manifest A51            | APK có native receiver/Activity; thông báo cuộc gọi có importance 4/HIGH; kiểm tra không cho thấy quyền full-screen là nguyên nhân chặn trên Android 10 này |
| Các lần đầu khi khóa màn hình | Người dùng báo không chuông/rung; chưa quan sát được incoming FCM tương ứng tới native receiver. Không đủ cơ sở kết luận chỉ do channel hay chỉ do Doze     |
| Sau mở app và gọi lại         | Đã thấy luồng nhận incoming và mở Activity; khoảng **06:25:55 ngày 08/12/2026**, người dùng xác nhận có giao diện cuộc gọi đến                              |
| Từ chối trên phụ huynh        | Người dùng báo giao diện đóng nhưng máy bé vẫn chờ. Socket phía phụ huynh đã ngắt trước thao tác; phù hợp với lỗi phụ thuộc Socket của luồng cũ             |
| Gọi theo chiều ngược lại      | Người dùng báo máy bé từ chối được; chưa kiểm chứng trạng thái Socket/version APK của máy bé trong lượt này                                                 |
| Sửa reject HTTP               | Có kiểm thử tự động; chưa có xác nhận hai máy thật chạy đúng APK/BE mới nhất và từ chối thành công khi Socket ngắt                                          |

Không đưa raw log, email, userId, callId production, token hoặc cấu hình Firebase vào báo cáo chia sẻ. Chỉ cần loại sự kiện, thời gian, phiên bản và kết quả đã lược bỏ thông tin cá nhân.

## 7. Các file nguồn cần đọc khi bảo trì

### Backend — liên kết trong repository này

- [EventsGateway: khởi tạo, accept/reject và cleanup](../../apps/nestjs-core/src/modules/events/events.gateway.ts).
- [CallController: endpoint có xác thực](../../apps/nestjs-core/src/modules/call/call.controller.ts).
- [Contract Zod dùng chung](../../packages/ts-types/src/call.schema.ts), [DTO Swagger](../../apps/nestjs-core/src/modules/call/dto/call-action.dto.ts).
- [Worker tạo payload cuộc gọi](../../apps/nestjs-worker/src/modules/notifications/call-push.ts), [dịch vụ gửi push](../../apps/nestjs-worker/src/modules/notifications/push.service.ts).
- [OpenAPI call actions](../api-specs/call-actions.openapi.json), [script xuất contract](../../apps/nestjs-core/scripts/export-call-actions-openapi.cjs).
- [Kiểm thử cạnh tranh bằng Redis](../../apps/nestjs-core/test/call-actions.redis.integration.cjs).

### Mobile — đường dẫn tính từ root repository FINDKIDS_CHORE-MOBILE

- `modules/findkids-incoming-call/README.md` và `android/src/main/java/expo/modules/findkidscall/` trong module.
- `plugins/withIncomingCalls.js`, `app.json`, `package.json`, `.gitignore`.
- `src/services/nativeIncomingCall.ts`, `src/services/incomingCallActions.ts`.
- `src/hooks/use-call-notifications.ts`, `src/hooks/use-call-signaling.ts` và `src/components/call/IncomingCallBanner.tsx`.
- `src/store/useAuthStore.ts`, `src/store/useCallStore.ts`, `src/services/notificationService.ts`.
- `orval.call-actions.config.js`, `src/api/call-actions/` là contract/client sinh tự động; không sửa tay client generated.
- `app/notification-settings.tsx`, các locale và `app/chat/context.md`.

## 8. Phát hành đúng thứ tự

Đây là hướng dẫn phát hành, **không phải xác nhận đã triển khai hoặc yêu cầu chạy production tự động**.

1. Rà soát diff, bảo đảm source local module Android và config plugin có trong Git/build archive. `.gitignore` của Mobile dùng `/android/` để bỏ thư mục prebuild ở root mà không bỏ `modules/.../android/`; build/cache bên trong module vẫn phải được bỏ qua.
2. Kiểm tra BE Core có endpoint reject HTTP và Worker có payload call data-only. Phát hành qua quy trình release hiện có; xác nhận image/commit thực tế của cả Core và Worker. Việc `git push` hoặc `eas build` thành công không tự chứng minh BE đã deploy.
3. Khi thay contract, build Core rồi xuất Swagger và generate Orval từ contract thật:

   ```powershell
   # Root BE
   npm run build --workspace=apps/nestjs-core
   node apps/nestjs-core/scripts/export-call-actions-openapi.cjs
   ```

   ```powershell
   # Root Mobile
   npm run generate:api:call-actions
   ```

4. Kiểm tra TypeScript/lint/test và native manifest. Nếu cần kiểm tra prebuild local, chạy `npx expo prebuild --platform android --no-install` trong Mobile; không dùng `--clean` như một bước chẩn đoán mặc định.
5. Build APK preview từ thư mục Mobile chứa đủ thay đổi:

   ```powershell
   eas build -p android --profile preview
   ```

   EAS CLI build từ source local được đóng gói theo cấu hình ignore; push FE không phải điều kiện kỹ thuật bắt buộc cho lệnh này. Tuy nhiên, commit/push giúp bản phát hành truy vết được. Build từ GitHub/CI cần source đã có trên nhánh được chọn.

6. Cài APK mới trên **cả hai máy**, mở app, đăng nhập đúng tài khoản và cấp quyền thông báo/cuộc gọi toàn màn hình nếu Android yêu cầu. Kiểm tra tùy chọn nhận push của tài khoản phía server.
7. Thử ma trận ở mục 10 và lưu phiên bản APK, Android, commit/image BE cùng kết quả. Không test lại APK cũ rồi quy kết cho mã mới.

Không cần migration. Nếu phải quay lui, ưu tiên giữ endpoint BE tương thích cho FE đã phát hành; thu hồi APK bằng bản thay thế đã kiểm tra. Không rollback database hoặc xóa CallLog/Redis diện rộng để chữa lỗi UI.

## 9. Quy trình chẩn đoán khi lỗi tái diễn

### 9.1. Chuẩn bị

Ghi loại trạng thái máy nhận: mở app, Home, khóa ngay, khóa lâu, tiến trình đã bị thu hồi hay buộc dừng. Ghi Android/hãng máy, phiên bản APK và thời điểm gọi theo cùng múi giờ. Xác nhận tài khoản nhận đúng người được gọi nhưng chỉ lưu định danh đã ẩn khi chia sẻ.

Với thiết bị đã được người dùng cho phép ADB, các lệnh sau chỉ đọc. Thay `DEVICE_SERIAL` bằng thiết bị cần kiểm tra; dùng đường dẫn đầy đủ tới adb nếu chưa có trong PATH.

```powershell
adb devices
adb -s DEVICE_SERIAL shell getprop ro.build.version.release
adb -s DEVICE_SERIAL shell getprop ro.build.version.sdk
adb -s DEVICE_SERIAL shell dumpsys package com.findkidschore.mobile |
  Select-String 'versionName|versionCode|CallMessagingService|IncomingCallActivity|POST_NOTIFICATIONS|USE_FULL_SCREEN_INTENT'
adb -s DEVICE_SERIAL shell pidof com.findkidschore.mobile
```

Có thể dùng logcat trong khoảng thời gian gọi đã thống nhất:

```powershell
adb -s DEVICE_SERIAL logcat -v threadtime -s FirebaseMessaging ActivityTaskManager NotificationService ReactNativeJS
```

Nhấn **Ctrl+C** để dừng theo dõi. Tag và mức log khác nhau theo Android; không thấy dòng FirebaseMessaging không tự chứng minh message không tới. Nếu bật verbose tạm thời, hoàn nguyên khi kết thúc. Logcat có thể chứa dữ liệu cá nhân; lọc và che thông tin trước khi chia sẻ.

### 9.2. Kiểm tra theo điểm đứt

| Điểm kiểm tra  | Cần xác nhận                                                                                      | Không kết luận vội                                                                                |
| -------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Core           | Có call record, đúng recipient, deadline chưa hết; job push được tạo                              | Không thấy UI chưa chắc là lỗi LiveKit                                                            |
| BullMQ/Worker  | Worker đúng phiên bản, job không chờ/lỗi, Firebase được khởi tạo, push preference bật             | Job đã xử lý chưa chứng minh thiết bị nhận                                                        |
| Token/Firebase | APK/server cùng dự án, token mới của đúng tài khoản còn hợp lệ; phân biệt dry-run và gửi thật     | Token hợp lệ không bảo đảm kết nối Google Play services đang hoạt động                            |
| Thiết bị nhận  | Có dấu vết message/receiver trong khoảng gọi, Activity/notification được tạo                      | Không đổi cấu hình pin hoặc Firebase khi chưa khoanh vùng                                         |
| Channel/quyền  | Thông báo app, incoming-calls-v2, âm thanh/rung, cài đặt màn khóa; Android 14+ full-screen access | Không áp dụng yêu cầu quyền Android 14 cho A51 Android 10 như cùng một nguyên nhân                |
| Từ chối        | Có pending REJECT, auth còn hợp lệ, có POST reject và status trả về                               | Native UI đóng chưa chứng minh caller đã nhận trạng thái                                          |
| Server đồng bộ | Quyết định reject, call_rejected, CallLog/busy cleanup và caller nhận sự kiện                     | Caller Socket cũng có thể mất kết nối; HTTP thành công riêng nó chưa bảo đảm caller cập nhật ngay |
| Nhận/media     | Mở khóa, auth, Socket, session API, quyền mic/camera, accept và kết nối LiveKit                   | Notification hiển thị không xác nhận media hoạt động                                              |

Đọc log Core/Worker bằng `sudo docker logs --since 10m --tail 200 <container>` khi đã có quyền vận hành, chọn đúng container đang chạy. Không in env/container inspect chứa secrets, không gửi thử push cho người khác hoặc sửa production chỉ để lấy bằng chứng. Nếu đang xem `docker logs -f`, **Ctrl+C** chỉ dừng theo dõi log.

## 10. Kiểm thử và tiêu chí nghiệm thu

### 10.1. Kiểm tra tự động

```powershell
# Root BE
npm run build --workspace=apps/nestjs-core
npm run test --workspace=apps/nestjs-core -- --runInBand
npm run test:call-actions:redis --workspace=apps/nestjs-core
npm run test --workspace=apps/nestjs-worker -- --runInBand call-push push.service
```

```powershell
# Root Mobile
node --test tests/call-session.test.cjs tests/incoming-call-actions.test.cjs
npx tsc --noEmit
npm run lint

# Trong Mobile/android sau prebuild và cấu hình Android SDK local
./gradlew.bat :findkids-incoming-call:compileDebugKotlin :findkids-incoming-call:testDebugUnitTest :app:processDebugMainManifest --console=plain --no-daemon
```

Các kết quả đã ghi nhận trong phiên phát triển trước khi viết tài liệu:

- Core: 231 test pass, 5 skip trong đợt kiểm tra bản sửa reject.
- Redis local: 4 ca tích hợp cho call action pass; PostgreSQL và notification transport vẫn được mock trong bộ này.
- Mobile: 22 ca call session/incoming action pass; TypeScript và lint pass. Bộ sửa loa riêng sau đó có thêm test, không dùng số đó để tăng độ phủ màn hình khóa.
- Native: Kotlin compile, 4 ca JVM của CallEnvelope và manifest processing đã pass.

Đây không phải bằng chứng kiểm thử tích hợp FCM/LiveKit hoặc PostgreSQL thật. Viết tài liệu lần này không chạy lại toàn bộ các bộ test trên.

### 10.2. Hai điện thoại thật

| Kịch bản                                                     | Kết quả cần đạt                                                                                | Trạng thái bằng chứng hiện có                                 |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| A51 khóa màn, bé gọi phụ huynh                               | Có thông báo/giao diện đến đúng caller khi hệ thống cho phép                                   | Người dùng đã xác nhận một lần hiện giao diện                 |
| Phụ huynh khóa màn bấm Từ chối, Socket đã ngắt               | UI/chuông đóng; HTTP được xác nhận; caller rời màn chờ; không cần mở khóa nếu JS/auth còn chạy | Lỗi cũ tái hiện; bản sửa HTTP cần thử bằng APK/BE mới         |
| Đảo chiều phụ huynh gọi bé                                   | Nhận/Từ chối nhất quán, không phụ thuộc vai trò                                                | Có báo cáo chiều ngược từ chối được; cần đo lại sau phát hành |
| Nhận khi có PIN/vân tay                                      | Đi qua mở khóa đúng hệ thống, vào một phiên gọi, đúng người đối diện                           | Cần thử đầy đủ                                                |
| Caller hủy trước khi nhận; incoming đến muộn                 | Dọn đúng call; không mở lại màn chuông                                                         | Cần thử trên thiết bị                                         |
| Không ai nhận trong 60 giây                                  | UI/notification/chuông hết hạn; không kéo dài vì retry                                         | Cần thử trên thiết bị                                         |
| Push và Socket trùng; kết thúc rồi gọi ngay cuộc mới         | Không chuông kép, không action cũ hoặc cleanup cũ tác động call mới                            | Có kiểm thử logic; cần thử thiết bị                           |
| Từ chối trùng/accept cùng lúc reject                         | Một quyết định hợp lệ; không hồi sinh call hoặc xóa lock cuộc mới                              | Có test Redis local; cần kiểm tra luồng hai máy               |
| Mạng mất rồi hồi phục trong hạn                              | Pending được retry, không gửi sau deadline hoặc cho sai tài khoản                              | Có unit test; cần thử thiết bị                                |
| Logout/đổi tài khoản                                         | Không dùng call/action của recipient trước                                                     | Có kiểm thử logic; cần thử thiết bị                           |
| Android 13+ chặn notification; Android 14+ thiếu full-screen | Không crash, có hướng dẫn đúng; fallback theo quyền còn được cấp                               | Chưa xác nhận trên các phiên bản này                          |
| Khóa lâu/Doze và các hãng máy khác                           | Theo dõi riêng FCM delivery, quyền, UI và thao tác                                             | Chưa xác nhận ổn định                                         |
| Android thu hồi toàn bộ tiến trình                           | Xác định rõ native presentation và yêu cầu đăng nhập lại cho action                            | Giới hạn auth RAM còn tồn tại                                 |
| Cuộc gọi nhóm còn người được mời                             | Một người từ chối không kết thúc phiên còn người khác có thể tham gia                          | Có logic/test server; cần thử thiết bị                        |

Không đánh dấu hoàn thành toàn bộ tính năng chỉ dựa vào việc màn hình sáng. Một lượt nghiệm thu phải theo dõi đến trạng thái ở **cả máy gọi, máy nhận và server**.

## 11. Việc còn lại sau tài liệu

1. Xác nhận Core/Worker đang chạy đúng bản phát hành; riêng endpoint reject HTTP phải có trước client mới.
2. Rà soát và lưu source FE/native vào Git theo yêu cầu phát hành, build/cài APK chứa sửa reject lên cả hai máy.
3. Nghiệm thu từ chối khi khóa màn hình theo cả hai chiều và khi Socket thực sự ngắt.
4. Kiểm tra lại nhận cuộc gọi sau khóa lâu; chưa coi vấn đề giao nhận FCM ban đầu đã được chứng minh giải quyết hoàn toàn.
5. Nếu sản phẩm yêu cầu nhận/từ chối được sau khi tiến trình chết, thiết kế riêng cơ chế phục hồi phiên xác thực và tác vụ nền có kiểm soát. Không chữa bằng cách lưu JWT tùy tiện vào native preferences.

Các hạng mục này là trạng thái cần theo dõi, không phải thay đổi đã triển khai trong lúc ghi chú.
