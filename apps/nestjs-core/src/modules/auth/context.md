# FINDKIDS CHORE - Lịch sử cập nhật (Context)

## 🎯 Mô tả Module (Module Description)

Module `Auth` chịu trách nhiệm quản lý toàn bộ quá trình xác thực và phân quyền của hệ thống. Bao gồm: Đăng nhập Google, cấp phát JWT, xác minh mã OTP (qua Email), phân quyền RBAC (Parent/Kid), và luồng đăng nhập nhanh bằng mã PIN 6 số dành cho bé.

## 🔄 Luồng Dữ liệu (Data Flow)

- Nhận dữ liệu từ REST API Endpoint (Frontend).
- Phụ huynh dùng `PATCH /api/v1/auth/me` để sửa tên và bí danh của chính mình. `GET /api/v1/auth/me` trả tên hồ sơ và `parentAlias` riêng; bí danh `null` dùng tên hồ sơ làm dự phòng.
- Tương tác trực tiếp với **PostgreSQL** qua Prisma để tạo/cập nhật `User`, `Family`.
- Giao tiếp với **Resend API** (Bên thứ ba) để gửi thư chứa mã OTP.
- Trả kết quả (Token/Profile) về cho Client thông qua chuẩn REST JSON.

## ⚠️ Những lưu ý kỹ thuật (Gotchas/Security)

- Hệ thống hỗ trợ Sliding Session: API `GET /auth/me` sẽ kiểm tra nếu Token hiện tại còn dưới 20 ngày thì sẽ cấp Token mới (hạn 30 ngày) ở Header `x-token`.
- Kiến trúc Stateless Single Sign-Out: Payload JWT có chứa `sid` (Session ID). Hệ thống dùng khóa RSA động lưu trên Redis (`jwt:public_key:{sid}`) để ký/giải mã, cho phép vô hiệu hóa Token từ xa ngay lập tức.
- Các API nội bộ đều được bảo vệ bằng `@UseGuards(JwtAuthGuard)` nhằm chống rò rỉ dữ liệu.
- Phân quyền nghiêm ngặt với `@Roles(Role.PARENT)` hoặc `@Roles(Role.KID)` thông qua `RolesGuard`. Trẻ em tuyệt đối không thể gọi các API quản lý của Phụ huynh.

## 📝 Tình trạng (TODOs)

- **ĐÃ XONG**: Phát triển luồng "Đăng xuất từ xa" (Revoke Sessions / Single Sign-Out). Bằng cách xóa trực tiếp khóa `jwt:public_key:{sid}` trên Redis, token bị đánh cắp sẽ lập tức mất hiệu lực (Kill-switch).
- **ĐÃ XONG**: Unit Tests cho luồng tạo và xác minh mã OTP (Đã có trong `auth.service.spec.ts`).
- **ĐÃ XONG**: Tối ưu hóa lại cấu hình `tsconfig.json` và Jest để khắc phục triệt để lỗi đường dẫn `baseUrl` bị deprecate (Đã giải quyết ở cấp độ project).

---

## LỊCH SỬ CẬP NHẬT CHI TIẾT

### 1. Triển khai Authentication, Sliding Session & OTP/RBAC

- **JWT & Passport**: Đã cấu hình `AuthModule` thành công với chiến lược JWT kết hợp **Dynamic RSA Key Pairs** lưu trên Redis. Payload được tối ưu hóa chỉ chứa `sub`, `familyId` và `sid` (Đã loại bỏ `role` và `refreshToken` ra khỏi cấu trúc JWT/Response để tăng tính bảo mật).
- **Sliding Session (Kiểu Facebook)**:
  - Cấu hình vòng đời Token là **30 ngày**, ngưỡng cấp mới (Threshold) là **20 ngày**.
  - API `GET /auth/me` sẽ kiểm tra (qua hàm `renewTokenIfNeeded` trong service) nếu Token hiện tại còn dưới 20 ngày thì sẽ tự động sinh Token mới và gắn vào header `x-token`.
  - Frontend sẽ có nhiệm vụ bắt lấy `x-token` này và lưu đè lên Token cũ. Không cần sử dụng `refreshToken` lưu ở database.
- **Tính năng Đăng nhập Code cho trẻ em**:
  - `POST /auth/invite-code`: Phụ huynh có thể tạo mã login 24h cho các bé.
  - `POST /auth/kid/join`: Trẻ em dùng mã code này để đăng nhập thay vì dùng email/password.
- **OTP Verification (Resend API)**:
  - Tích hợp package `resend` để gửi mã OTP 6 số (hạn dùng 15 phút) qua Email.
  - API `POST /auth/otp/send` và `POST /auth/otp/verify`.
- **Role-Based Access Control (RBAC)**:
  - Cung cấp `@Roles(Role.PARENT, Role.KID)` Decorator và `RolesGuard` để phân quyền cụ thể từng API. Các logic phân quyền sẽ lấy trực tiếp `role` từ DB trong `JwtStrategy` thay vì lấy từ token payload.

## 2. Bảo mật Dữ liệu (Security)

- Cập nhật hàm `validate` trong `jwt.strategy.ts`: Sử dụng `Destructuring` (`const { password, ...result } = user`) để loại bỏ hoàn toàn trường password trước khi trả về `req.user`.
- Cập nhật hàm `loginWithCode` trong `auth.service.ts`: Chặn việc trả password hoặc chuỗi mã hóa băm ra ngoài thông qua response API.
- Bằng cách này, mọi API dùng chung thẻ `@UseGuards(JwtAuthGuard)` đều an toàn và không bao giờ rò rỉ mật khẩu.

## 3. Hạ tầng Docker & Database

- Khắc phục thành công lỗi `npm install` bị khựng ở prepare script (Husky) trên môi trường Production của Docker.
- Khắc phục lỗi tương thích phiên bản Prisma CLI (chốt cố định ở bản `5.21.1`) khi build container.
- Cấu hình file `docker-compose.yml`:
  - Mở cổng kết nối `5432` cho PostgreSQL.
  - Tích hợp `env_file: apps/nestjs-core/.env` để container NestJS nhận diện được biến `JWT_SECRET` và `DATABASE_URL`.
- Đồng bộ hóa Prisma Schema: Đã chạy thành công `npx prisma migrate dev --name auth_schema`.

## 4. Kiểm thử

- Cung cấp file REST Client `auth.http` trên VS Code.
- Cấu trúc sẵn các biến `@baseUrl`, `@authToken` hỗ trợ test API theo chuỗi cực kỳ trực quan và nhanh chóng.

## 5. Tài liệu API (Swagger) & Zod Validation

- Tích hợp thành công `@nestjs/swagger` và `nestjs-zod` để tự động hóa tài liệu API dựa trên Zod Schema.
- Khởi tạo package `@findkids/ts-types` (chia sẻ models):
  - Chứa `auth.schema.ts` khai báo các Schema Validation như `RegisterSchema`, `LoginSchema`, `LoginGoogleSchema`, `LoginWithCodeSchema`.
  - Cấu hình `tsconfig.json` trong Monorepo cho phép tự động biên dịch `ts-types` ra `.js` và `.d.ts`.
- Cập nhật toàn bộ `AuthController`:
  - Loại bỏ các tham số `@Body() dto: any` thành các class DTO định nghĩa bằng `createZodDto()`.
  - Bổ sung đầy đủ Swagger Decorators: `@ApiTags`, `@ApiOperation`, `@ApiResponse`, `@ApiBearerAuth`, `@ApiBody`.
- Cập nhật `main.ts`: Khởi chạy Swagger UI tại đường dẫn `/api/docs` và bổ sung log thông báo khi khởi động thành công.

## 6. Kiến trúc Microservices Cốt lõi (Core Architecture)

- **MongoDB (Mongoose)**:
  - Tích hợp `MongooseModule` để kết nối tới MongoDB (chuyên biệt cho Feed, Tin nhắn Chat và AI sau này).
  - Cấu hình port MongoDB trên `docker-compose.dev.yml` sang `27018` để tránh xung đột với DB cục bộ của Windows, và sử dụng password `admin_secret` đồng nhất với `root .env`.
- **Message Broker & Tracking (BullMQ + Bull-Board)**:
  - Cài đặt `BullModule` và `ioredis` để xử lý các Job chạy ngầm thông qua Redis (như Push Notification, AI Processing).
  - Tích hợp **Bull-Board** UI để theo dõi và quản trị Message Queue trực quan tại URL `/api/queues`.
- **gRPC Client (Inter-service Communication)**:
  - Khởi tạo package riêng biệt `@findkids/grpc-protos` chứa các file định nghĩa `.proto` (VD: `ai.proto`).
  - Nhúng `@nestjs/microservices` vào `app.module.ts` dưới vai trò `AI_SERVICE` Client, kết nối tới `fastapi-ai` qua cổng `50051`.
- Cập nhật quy tắc `.agents/skills/FINDKIDS_BE_SKILL.md` để áp dụng bắt buộc các kiến trúc Microservices này cho mọi luồng code AI tạo ra sau này.

## 7. Cập nhật Google Login, Parent Join & Kid Join

- Tích hợp `google-auth-library` để xác thực token từ Google.
- Tự động tạo Family mới khi phụ huynh (Parent) đăng nhập lần đầu.
- **Parent Join**: Kiểm tra trạng thái của phụ huynh khi tham gia gia đình qua mã mời. Nếu phụ huynh đã ở trong một gia đình (có `familyId`), hệ thống sẽ ném lỗi `BadRequestException` yêu cầu người dùng phải rời gia đình cũ trước khi gia nhập gia đình mới.
- Hỗ trợ tạo mã mời 6 số (Invite Code) cho bé đăng nhập (Kid Join) với thời hạn 24h.
- Cập nhật Auth Guard để phân quyền Role linh hoạt.

## 8. Khắc phục Flaky E2E Tests và Data Isolation

- **Vấn đề**: Các file E2E Test chạy tuần tự (runInBand) trên cùng Database dẫn đến xung đột dữ liệu (Flaky test). API kidJoin trước đây thiếu orderBy nên lấy sai Token của bé.
- **Cách khắc phục**:
  - Cập nhật hàm kidJoin trong uth.service.ts với orderBy: { createdAt: 'asc' } để đảm bảo luôn lấy đúng thứ tự đứa bé.
  - Cập nhật Mock Token để tạo ra Email độc lập cho mỗi file test (VD: est-token-shop sinh ra est-token-shop@example.com).
  - Các file E2E đã hoàn toàn độc lập và pass 100%.

## 9. Cập nhật Tài liệu Sơ đồ (Diagram Fix)

- **Vấn đề**: Cảnh báo `Diagram unnamed. Try "@startuml name"` tại file `sequence_diagram.puml` của module Auth (thuộc `UC_Login`).
- **Cách khắc phục**: Bổ sung định danh `UC_Login_Sequence_Diagram` ngay sau thẻ `@startuml` để đảm bảo tương thích hoàn toàn với các extension/plugin render sơ đồ PlantUML.

## 10. Bổ sung Avatar URL vào Payload Đăng nhập (Login Payload)

- **Cập nhật**: Bổ sung trường `avatarUrl: user.avatarUrl` vào object `user` được trả về khi người dùng đăng nhập thành công trong `auth.service.ts`.
- **Mục đích**: Giúp Frontend (Mobile) có thể hiển thị ảnh đại diện ngay lập tức ở màn hình Cài đặt mà không cần phải thực hiện thêm 1 request API lấy thông tin (Get Me) hay phải lấy gián tiếp từ danh sách thành viên của gia đình. Frontend (`useAuthStore`) cũng đã được cập nhật tương ứng để hứng và lưu trữ trường dữ liệu này.

## 11. Hoàn thiện Tài liệu API (Swagger Exceptions)

- **Cập nhật**: Bổ sung đầy đủ các decorator `@ApiResponse` chứa thông tin về mã lỗi ngoại lệ (400 Bad Request, 401 Unauthorized, 404 Not Found) cho tất cả các endpoint trong `AuthController` cũng như các module khác (`Chore`, `Ledger`, v.v.). Đã cấu hình tool sinh swagger chạy độc lập để ghi đè file `swagger.json` chính xác.
- **Mục đích**: Đảm bảo Swagger UI hiển thị rõ ràng và chi tiết mọi trường hợp lỗi có thể xảy ra, giúp Frontend/Mobile dễ dàng xử lý ngoại lệ và hiển thị thông báo lỗi phù hợp.

## 12. Xử lý lỗi Type Safety (Logout)

- **Cập nhật**: Đã xử lý an toàn lỗi Type Safety liên quan đến kiểu giá trị `undefined` khi gọi hàm `logout` trong `auth.controller.ts`. Thêm guard kiểm tra token để tránh ứng dụng bị crash khi client truyền lên token trống hoặc không hợp lệ.
- **Mục đích**: Đảm bảo an toàn hệ thống và mã nguồn tuân thủ chặt chẽ TypeScript strict mode.

## 13. Nâng cấp Bảo mật: Dynamic Asymmetric JWT & Sliding Session (Lưu ý cho Frontend)

- **Kiến trúc mới (Dynamic RSA Key Pair)**:
  - Thay vì dùng thuật toán `HS256` tĩnh, hệ thống đã chuyển sang dùng `RS256` bất đối xứng.
  - Mỗi lần người dùng đăng nhập, backend sẽ tự động sinh ra một cặp khóa Public/Private Key mới trên RAM (Chỉ tồn tại vài mili-giây). Token sẽ được ký bằng Private Key, còn Public Key sẽ được lưu vào Redis (TTL 7 ngày) với định dạng `user_pub_key:{userId}`.
  - Điều này giải quyết bài toán **Single Device Session**: Khi một người dùng đăng nhập trên thiết bị mới, Public Key trong Redis bị ghi đè, khiến cho Token trên thiết bị cũ lập tức mất hiệu lực (văng app).
- **Thay đổi API (Frontend cần đặc biệt chú ý)**:
  - Các API đăng nhập (`/api/v1/auth/login`, `/api/v1/auth/kid/join`, `/api/v1/auth/google`) **KHÔNG CÒN** trả về trường `refreshToken` nữa. Frontend chỉ cần lưu duy nhất `accessToken`.
  - **Sliding Session (Cơ chế giống Facebook)**:
    - Vòng đời Token đã được cấu hình lên đến **30 ngày** (cực kỳ thoải mái cho người dùng Mobile).
    - Ngưỡng gia hạn (Threshold) được đặt là **20 ngày**. Nghĩa là: Khi gọi API lấy thông tin Profile (`GET /api/v1/auth/me`), nếu Backend phát hiện Token hiện tại chỉ còn sống dưới 20 ngày, Backend sẽ tự động sinh ra Token 30 ngày mới và gắn vào **Response Header** mang tên `x-token`.
  - **Nhiệm vụ của Frontend (Axios Interceptor)**: Cần lắng nghe mọi Request gửi đi, nếu thấy Response trả về có chứa Header `x-token` thì phải tự động bóc lấy chuỗi Token mới này và lưu đè (Overwrite) lên Token cũ trong LocalStorage/Zustand. Từ đó về sau dùng Token mới để gọi API.

## 14. Dọn dẹp Technical Debt & Đồng bộ Websocket

- **Loại bỏ hoàn toàn biến `JWT_SECRET`**:
  - Do toàn bộ hệ thống đã chuyển sang dùng khóa động (Dynamic RSA Keys), biến `JWT_SECRET` trong file `.env` đã chính thức bị **khai tử**. Đã xóa các cấu hình thừa thãi trong `auth.module.ts`.
- **Cập nhật Xác thực Socket.IO (`EventsGateway`)**:
  - Fix bug Websocket không thể kết nối do vẫn dùng cơ chế cũ (đọc `JWT_SECRET`).
  - Cập nhật hàm `handleConnection`: Decode JWT lấy `userId`, sau đó gọi `RedisService` lấy Public Key động của phiên làm việc đó để `verify` chuẩn xác. Đảm bảo bảo mật tối đa cho tính năng Real-time.
  - Đã loại bỏ hoàn toàn trường `familyId` ra khỏi model `InviteCode` (schema.prisma) do phát hiện dư thừa logic (Redundant), giúp tối ưu CSDL và bỏ đi các Index không cần thiết. Trạng thái `familyId` có thể `null` đã được lập tài liệu rõ ràng để chuẩn bị cho luồng Solo Mode trong tương lai.
- **Ngày sinh (Birthday) chuyển sang Tùy chọn (Optional)**:
  - Cập nhật file `schema.prisma`: Đổi `birthday` thành `DateTime?` để luồng Đăng ký của Phụ huynh mượt mà hơn (không bắt buộc nhập ngày sinh ngay từ đầu, mà sẽ cập nhật sau khi tạo Profile cho bé).
  - Đăng nhập Google lần đầu cũng tạo tài khoản phụ huynh mà không yêu cầu ngày sinh. `SocialLoginDto.birthday` vẫn tùy chọn để tương thích client cũ; Mobile chuyển sang onboarding tạo hồ sơ bé sau khi đăng nhập thành công.
  - Bổ sung Guard kiểm tra an toàn trong API `POST /api/v1/auth/link-social`: Nếu tài khoản thuộc về KID (bé) mà chưa có ngày sinh (`birthday === null`), Backend sẽ văng lỗi 400 Bad Request chặn không cho liên kết Google/Apple để đảm bảo kiểm duyệt độ tuổi (<15 tuổi).

## 15. Tính năng Đa thiết bị (Multi-Device Sessions) & Đăng xuất Từ xa (Remote Revocation)

- **Hỗ trợ Đa thiết bị đồng thời**:
  - Mỗi khi đăng nhập (Mobile App, Web PC, Tablet), hệ thống tự động sinh một `sessionId` (UUID) độc lập được đính kèm vào JWT Token (`sid`).
  - Khóa Public Key và Metadata thiết bị được lưu trên Redis theo từng Session: `jwt:public_key:{userId}:{sessionId}` và `jwt:session_meta:{userId}:{sessionId}`.
  - Phụ huynh và Bé có thể thoải mái đăng nhập trên điện thoại và máy tính cùng lúc mà không bị đá văng nhau ra.
- **Các API Quản lý Thiết bị mới bổ sung**:
  - `GET /api/v1/auth/sessions`: Truy xuất danh sách toàn bộ các thiết bị đang hoạt động của tài khoản (tên thiết bị, IP, thời gian online cuối, cờ `isCurrentDevice`). Trả về kiểu chuẩn `SessionResponseDto[]`.
  - `DELETE /api/v1/auth/sessions/:sessionId`: Đăng xuất một thiết bị chỉ định từ xa (VD: Dùng điện thoại kích hoạt đăng xuất trên máy tính PC).
  - `DELETE /api/v1/auth/sessions`: Đăng xuất toàn bộ các thiết bị khác (trừ thiết bị đang thao tác).
- **Chuẩn hóa Type Safety & Clean Code**:
  - Đã định nghĩa DTO `SessionResponseDto` và ép kiểu `const sessions: SessionResponseDto[] = []` trong `auth.service.ts` để đảm bảo tuân thủ TypeScript Strict Mode (khắc phục hoàn toàn lỗi `implicit never[]`).

## 16. Universal Direct Upload via Presigned URLs (AWS S3 + CloudFront CDN)

- **Mô hình Kiến trúc (Direct Upload)**:
  - Thay vì gửi binary file qua Server NestJS làm tiêu tốn RAM và CPU, hệ thống chuyển sang mô hình Ủy quyền trực tiếp (Direct Presigned URLs).
  - Client (Mobile App / Web) gửi Yêu cầu xin Presigned URL lên Backend ➔ Backend dùng `@aws-sdk/s3-request-presigner` ký mã upload có thời hạn 15 phút ➔ Client dùng URL này để đẩy file binary trực tiếp lên AWS S3 qua HTTP `PUT`.
- **Duy nhất 1 API Universal (`POST /api/v1/upload/presigned-urls`)**:
  - Controller: `UploadController` với route prefix `@Controller('api/v1/upload')`.
  - Endpoint: `POST /api/v1/upload/presigned-urls` (Yêu cầu JWT Authentication).
  - Body Request (`PresignedUrlsDto`):
    - `folder`: Tên thư mục trên S3 (Mặc định `'avatars'`, hoặc `'chores'`).
    - `files`: Mảng danh sách các file cần xin URL `[{ fileType: 'image/jpeg' }, ...]`. Hỗ trợ xin URL cho từ **1 đến N file đồng thời** trong đúng 1 Request duy nhất.
  - Body Response (`PresignedUrlsResponseDto`):
    - `data`: Mảng danh sách các cặp `{ uploadUrl, fileUrl }`. Trong đó `uploadUrl` là URL ủy quyền AWS S3 dùng để `PUT` file, và `fileUrl` là đường dẫn CDN CloudFront chính thức (`https://d1a0ai1ujo2axo.cloudfront.net/...`) dùng để lưu vào CSDL.

## 17. Cập nhật Model AssignedChore & Hỗ trợ Ảnh/Icon Nhiệm vụ (imageUrl)

- **Cập nhật Schema CSDL (Prisma & PostgreSQL)**:
  - Bổ sung trường `imageUrl String?` vào model `AssignedChore` trong file `schema.prisma`.
  - Cho phép lưu đường dẫn hình ảnh/icon đại diện của công việc (nhận từ Presigned URL S3 hoặc icon có sẵn).
- **Đồng bộ Packages & DTOs**:
  - Cập nhật Zod Schema `CreateChoreSchema` tại gói `@findkids/ts-types` để chấp nhận thuộc tính `imageUrl?: string`.
  - Cập nhật DTO `CreateChoreDto` tại NestJS `ChoreModule` (`apps/nestjs-core`).
  - Đã chạy `npx prisma db push` đồng bộ trực tiếp vào cơ sở dữ liệu PostgreSQL.

## 18. API Chỉnh sửa Nhiệm vụ (`PATCH /api/v1/chores/:id`) & Tài liệu Sơ đồ Usecase (`docs/`)

- **API Chỉnh Sửa Nhiệm Vụ (`PATCH /api/v1/chores/:id`)**:
  - Endpoint: `PATCH /api/v1/chores/:id` (Yêu cầu JWT Token của Phụ huynh).
  - DTO Request (`UpdateChoreDto`): Cho phép cập nhật linh hoạt (partial update) các trường: `title`, `description`, `kidId`, `starsReward`, `dueDate`, `timeOfDay`, `alarmTime`, `requireProof`, `aiReview`, `imageUrl`, `repeatSchedule`.
  - Service: `ChoreService.updateChore()` ([chore.service.ts: L430-L475](../../../../apps/nestjs-core/src/modules/chore/chore.service.ts#L430-L475)).
  - Xử lý Null Safety: Sử dụng `Prisma.DbNull` khi `repeatSchedule` bị rỗng.
- **Hoàn thiện Bộ Sơ đồ & Tài liệu Usecase trong `docs/`**:
  - Tạo bộ tài liệu sơ đồ chuẩn cho Usecase Chỉnh sửa nhiệm vụ tại `docs/03-Thiet_Ke_Tinh_Nang/UC_ChoreUpdate/` (`activity_diagram.puml`, `sequence_diagram.puml`, `class_diagram.puml`, `code_flow.md`).
  - Cập nhật sơ đồ Use Case tổng thể toàn hệ thống tại `docs/02-Kien_Truc_He_Thong/overall_usecase.puml`.

## 19. Hệ thống Thông báo Thời gian thực (Real-time Socket & Push), Vô hiệu hóa Mã mời 1 lần & Cập nhật `getKidChores`

- **Phát Sự Kiện WebSocket `'chore_created'` & Push Notification Khi Giao Việc (`ChoreService.createChore`)**:
  - Tích hợp gọi `this.eventsGateway.emitToFamily(familyId, 'chore_created', payload)` mỗi khi Phụ huynh giao việc mới cho bé, gửi kèm payload chi tiết (`choreId`, `title`, `kidId`, `kidName`, `parentName`, `message`).
  - Đồng thời đẩy tin nhắn vào hàng đợi BullMQ qua `this.notificationService.queuePush` với nội dung được định dạng thân thiện: `"${kidName} ơi, ${parentName} vừa thêm nhiệm vụ mới hãy vào xem nhé"`.
- **Cải tiến Cơ chế Phát Kép (Dual-Emit) cho Socket.io (`EventsGateway.emitToFamily`)**:
  - Cập nhật `emitToFamily`: Xử lý kiểm tra an toàn `if (familyId)` để phát sự kiện vào Room gia đình (`this.server.to(familyId).emit(...)`).
  - Bổ sung phát fallback/broadcast toàn cục (`this.server.emit(...)`) đính kèm `familyId` trong payload, giúp đảm bảo 100% Client di động (Mobile App) nhận được sự kiện ngay lập tức kể cả khi socket tạm thời chưa join lại vào Room.
- **Cải tiến API Lấy Danh sách Nhiệm vụ của Bé (`ChoreService.getKidChores`)**:
  - Gỡ bỏ điều kiện lọc cứng `repeatSchedule: { equals: Prisma.DbNull }` trong câu truy vấn Prisma `findMany`.
  - Cho phép API trả về đầy đủ tất cả nhiệm vụ của trẻ trong gia đình (bao gồm cả nhiệm vụ một lần và nhiệm vụ lặp lại theo định kỳ), giúp Client kiểm soát và hiển thị đúng lịch trình hàng ngày.
- **Mã mời dùng một lần (`AuthService.joinFamily`)**. Backend tiêu thụ mã còn hiệu lực và kích hoạt hồ sơ bé hoặc phụ huynh trong cùng giao dịch. API chỉ tạo phiên sau khi giao dịch hoàn tất. Yêu cầu dùng lại mã bị trả HTTP 400.

## 20. Cập nhật Thông tin Trạng thái (AccountStatus) & Lồng tiếng (isVoiceOver)

- **Bổ sung vào `AuthUserDto` & API `GET /api/v1/auth/me`**:
  - Đã thêm trường `status` (chuẩn `AccountStatus`: `PENDING`/`ACTIVE`) và `isVoiceOver` (boolean) vào DTO `AuthUserDto` để Swagger và Orval sinh type chính xác cho Frontend.
  - Bổ sung vào câu truy vấn `select` của Prisma trong hàm `AuthService.getMe()`. Giúp Frontend có thể lấy được cấu hình đọc giọng nói (Text-to-Speech) và trạng thái chờ duyệt (PENDING) ngay khi load ứng dụng.

## 21. Tích hợp Kiến trúc Hướng Sự kiện (Event-Driven Auto Group)

- **Cập nhật `AuthService` (Publisher - Máy phát sóng)**:
  - Bổ sung `EventEmitter2`. Trong luồng đăng ký bằng Email (`register`) và luồng Đăng nhập Google (tạo tài khoản mới `verifyGoogleToken`), sau khi bản ghi `Family` được khởi tạo, hệ thống sẽ tự động phát (emit) sự kiện `family.created` ra toàn hệ thống.
- **Mục đích**: Thông báo cho `ChatModule` tự động khởi tạo luồng Group Chat Gia đình mặc định trên DynamoDB. Giải pháp này giúp Module Auth hoàn toàn không phụ thuộc (Decoupled) vào Module Chat, đảm bảo tính đóng gói của Clean Architecture.

## 22. Ngôn ngữ tài khoản

`GET /api/v1/auth/me` trả về `language` và luôn trả `vi` cho Bé. Chỉ Phụ huynh cập nhật lựa chọn qua `PATCH /api/v1/auth/me/language`. Giá trị `initialize: true` chỉ ghi nếu cột còn `null`. Chọn thủ công ghi đè giá trị hiện tại. Các luồng gửi OTP chuyển ngôn ngữ giao diện từ `Accept-Language` cho Worker dùng khi hồ sơ chưa có lựa chọn.
