# BÁO CÁO VÀ THUYẾT TRÌNH: TÍNH NĂNG AUTHENTICATION, OTP & RBAC

## Phần 1: Danh sách các File đã tạo và chỉnh sửa

- **[NEW/MODIFY]** `apps/nestjs-core/src/modules/auth/auth.controller.ts`: Tiếp nhận HTTP Request liên quan đến xác thực (đăng nhập Google, join family, mã PIN, gửi & xác thực OTP). Bổ sung API `POST /otp/send` và `POST /otp/verify` kèm đầy đủ Swagger Docs.
- **[NEW/MODIFY]** `apps/nestjs-core/src/modules/auth/auth.service.ts`: Chứa toàn bộ logic xử lý (gọi Prisma, JWT, Google Auth Library). Tích hợp `Resend` SDK, sinh mã OTP 6 số, cập nhật vào Database và gửi email tới người dùng. Xử lý logic verify và trả về JWT Token.
- **[NEW/MODIFY]** `apps/nestjs-core/src/modules/auth/dto/auth.dto.ts` & `packages/ts-types/src/auth.schema.ts`: Định nghĩa các schema Zod validation cho request body (`SendOtpSchema`, `VerifyOtpSchema`, v.v.).
- **[NEW]** `apps/nestjs-core/src/modules/auth/strategies/jwt.strategy.ts` & `jwt-auth.guard.ts`: Cấu hình Passport Strategy để giải mã và xác thực token.
- **[MODIFY]** `apps/nestjs-core/prisma/schema.prisma`: Bổ sung trường `otpCode` và `otpExpiresAt` vào model `User` để hỗ trợ lưu trữ trạng thái của quá trình xác thực OTP.
- **[NEW]** `apps/nestjs-core/src/common/decorators/roles.decorator.ts`: Tạo decorator `@Roles()` để gắn Role mong muốn (KID, PARENT) vào Metadata của từng Controller/Route.
- **[NEW]** `apps/nestjs-core/src/common/guards/roles.guard.ts`: Logic phân quyền trung tâm (RBAC), đọc `user.role` từ JWT và đối chiếu với Metadata của Route để cấp phép hoặc ném lỗi 403 Forbidden.

---

## Phần 2: Luồng tương tác (Flow & Architecture)

### 1. Đăng nhập cơ bản & Sliding Session

- **Parent Email/Password Login (MỚI):** Phụ huynh đăng ký tài khoản và đăng nhập bằng Email/Mật khẩu. Mật khẩu được mã hóa an toàn bằng `bcrypt`. Bắt buộc xác thực OTP (`isVerified = true`) trước khi cấp quyền truy cập.
- **Parent Social Login:** Client gửi Token (Google/Apple) tới `AuthController`. `AuthService` xác thực, tạo `User` & `Family` nếu chưa có, và cấp phát JWT.
- **Kid Join (Đăng nhập cho bé):** Phụ huynh tạo Invite Code (6 số). Bé nhập mã này để được tự động sinh JWT (Role = KID).
- **Sliding Session:** API `GET /me` luôn được gọi khi mở app. Nếu token sắp hết hạn (< 24h), hệ thống tự động sinh token mới và gắn vào header `x-token`.

### 2. Xác thực OTP & Phân quyền RBAC

Quy trình xác thực OTP kết hợp phân quyền RBAC hoạt động theo mô hình khép kín:

```mermaid
sequenceDiagram
    actor C as Client (Frontend)
    participant A as AuthController
    participant S as AuthService
    participant R as Resend API
    participant DB as PostgreSQL (Prisma)

    %% Flow gửi OTP
    Note over C,DB: 1. Luồng yêu cầu OTP
    C->>A: POST /otp/send { email }
    A->>S: sendOtp(dto)
    S->>DB: findUnique(email)
    S->>S: Sinh OTP ngẫu nhiên (6 số) & Hạn dùng (15 phút)
    S->>DB: Lưu otpCode & otpExpiresAt vào User record
    S->>R: Gửi mail chứa OTP tới user.email
    S-->>A: { success: true }
    A-->>C: 200 OK (OTP Sent)

    %% Flow xác thực OTP
    Note over C,DB: 2. Luồng xác minh OTP
    C->>A: POST /otp/verify { email, otpCode }
    A->>S: verifyOtp(dto)
    S->>DB: fetch User by email
    S->>S: So khớp mã OTP & Thời gian hết hạn
    S->>DB: Clear otpCode (set null) để chống Replay Attack
    S->>S: Generate JWT Token (Access) không đính kèm Role
    A-->>C: 200 OK + JWT Token

    %% Flow RBAC Guard
    Note over C,DB: 3. Luồng phân quyền (RBAC) trên các API khác
    C->>A: Yêu cầu truy cập API cần quyền PARENT kèm JWT
    A->>A: JwtAuthGuard giải mã Token -> req.user
    A->>A: RolesGuard đọc @Roles() của API (Require: PARENT)
    A->>A: Đối chiếu req.user.role == PARENT
    A-->>C: Chấp nhận request hoặc ném 403 Forbidden
```

---

## Phần 3: Kịch bản Thuyết trình trước Hội đồng (Presentation Pitch)

**Kính chào Hội đồng,**
Em xin trình bày về tính năng Cốt lõi đầu tiên của hệ thống: **Module Xác thực (Authentication) và Phân quyền (RBAC)**.

**1. Vấn đề đặt ra (Problem):**

> Ứng dụng của chúng ta phục vụ hai đối tượng hoàn toàn khác biệt: Phụ huynh (Parent) - người quản lý, giao việc; và Trẻ em (Kid) - người nhận việc. Một hệ thống đăng nhập truyền thống bằng User/Pass sẽ không khả thi cho trẻ em. Đồng thời, việc đảm bảo trẻ em không thể vô tình hay cố ý truy cập vào các chức năng của phụ huynh (như phê duyệt việc hay đổi quà) là một bài toán bảo mật sống còn. Thao tác cấp lại mật khẩu hoặc xác định danh tính cũng cần an toàn và tránh bị giả mạo.

**2. Cách giải quyết (Solution):**

> Chúng em đã thiết kế một luồng xác thực "Hai lớp - Đa vai trò":
>
> - **Đối với Phụ huynh:** Triển khai luồng **Đăng nhập Email/Mật khẩu truyền thống** để thân thiện với mọi người dùng. Áp dụng song song **Social Login (SSO)** giúp quá trình onboard diễn ra chỉ trong 1 chạm. Đồng thời triển khai **Hệ thống gửi & xác thực OTP qua Email** (15 phút) thay thế cho luồng gửi link rườm rà. Có thêm lớp **Mã PIN 4 số** để khóa các thao tác nhạy cảm.
> - **Đối với Trẻ em:** Phụ huynh sinh ra một **Mã mời (Invite Code) 6 số**. Trẻ em chỉ cần nhập mã này là được kết nối vào Family Space một cách an toàn.
> - **Phân quyền ngầm:** Hệ thống RBAC hoạt động ngầm sẽ đọc `userId` từ JWT và trích xuất Role từ Database, giúp backend chặn đứng ngay lập tức mọi hành vi xâm nhập vượt quyền từ phía bé mà không lộ Role ra ngoài Token.

**3. Điểm nhấn Công nghệ (Technical Highlights):**

> - **Bảo mật không lưu trữ State (Stateless Security) & Sliding Session:** Sử dụng JWT kết hợp Sliding Session. Khi token sắp hết hạn, hệ thống tự động gia hạn ngầm qua Header `x-token`, giảm tải Database mà vẫn giữ trải nghiệm liền mạch.
> - **Zod Validation xuyên suốt:** Validate từ DTO Backend đến Interface Frontend qua package `ts-types` dùng chung.
> - **Chống Replay Attack OTP:** Ngay khi OTP xác thực thành công, DB lập tức set giá trị đó thành NULL, đảm bảo mã OTP chỉ dùng 1 lần duy nhất.
> - **Custom Decorator (@Roles):** Việc gán quyền API giờ đây chỉ đơn giản là đặt một Annotation lên hàm, giúp kiến trúc module hóa và dễ bảo trì.

**4. Kết quả & Tương lai (Outcome & Future work):**

> Hệ thống xác thực hiện tại đáp ứng hoàn hảo tiêu chí "Bảo mật cho Mẹ - Đơn giản cho Bé". Với nền tảng Auth và RBAC vững chắc này, hệ thống đã hoàn toàn sẵn sàng cho việc mở rộng, cụ thể là Module Sổ cái (Ledger) thực hiện các giao dịch điểm số an toàn tuyệt đối.
> Em xin cảm ơn!
