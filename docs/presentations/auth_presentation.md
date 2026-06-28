# BÁO CÁO VÀ THUYẾT TRÌNH: TÍNH NĂNG AUTHENTICATION & RBAC (OTP EMAIL)

## Phần 1: Danh sách các File đã tạo và chỉnh sửa

- **[MODIFY]** `apps/nestjs-core/prisma/schema.prisma`
  - Bổ sung trường `otpCode` và `otpExpiresAt` vào model `User` để hỗ trợ lưu trữ trạng thái của quá trình xác thực OTP.
- **[MODIFY]** `packages/ts-types/src/auth.schema.ts`
  - Thêm `SendOtpSchema` và `VerifyOtpSchema` theo chuẩn Zod để validate dữ liệu đầu vào.
- **[MODIFY]** `apps/nestjs-core/src/modules/auth/dto/auth.dto.ts`
  - Kế thừa Zod Schema để sinh ra các DTO class (`SendOtpDto`, `VerifyOtpDto`) cho Swagger và ValidationPipe.
- **[MODIFY]** `apps/nestjs-core/src/modules/auth/auth.controller.ts`
  - Bổ sung API `POST /otp/send` và `POST /otp/verify` kèm đầy đủ Swagger Docs (`@ApiOperation`, `@ApiResponse`).
- **[MODIFY]** `apps/nestjs-core/src/modules/auth/auth.service.ts`
  - Tích hợp `Resend` SDK, sinh mã OTP 6 số, cập nhật vào Database và gửi email tới người dùng. Xử lý logic verify và trả về JWT Token.
- **[NEW]** `apps/nestjs-core/src/common/decorators/roles.decorator.ts`
  - Tạo decorator `@Roles()` để gắn Role mong muốn (KID, PARENT) vào Metadata của từng Controller/Route.
- **[NEW]** `apps/nestjs-core/src/common/guards/roles.guard.ts`
  - Logic phân quyền trung tâm (RBAC), đọc `user.role` từ JWT và đối chiếu với Metadata của Route để cấp phép hoặc ném lỗi 403 Forbidden.
- **[MODIFY]** `apps/nestjs-core/src/modules/auth/context.md`
  - Cập nhật tài liệu lịch sử module theo đúng chuẩn 4 phần của hệ thống.

---

## Phần 2: Luồng tương tác (Flow & Architecture)

Quy trình xác thực OTP kết hợp phân quyền RBAC hoạt động theo mô hình khép kín:

```mermaid
sequenceDiagram
    participant C as Client (Frontend)
    participant A as AuthController
    participant S as AuthService
    participant R as Resend API
    participant DB as PostgreSQL (Prisma)

    %% Flow gửi OTP
    Note over C,DB: 1. Luồng yêu cầu OTP
    C->>A: POST /otp/send { email }
    A->>S: sendOtp(dto)
    S->>DB: findUnique(email)
    DB-->>S: Trả về user info
    S->>S: Sinh OTP ngẫu nhiên (6 số) & Hạn dùng (15 phút)
    S->>DB: Lưu otpCode & otpExpiresAt vào User record
    DB-->>S: OK
    S->>R: Gửi mail chứa OTP tới user.email
    R-->>S: Status (Sent)
    S-->>A: { success: true }
    A-->>C: 200 OK (OTP Sent)

    %% Flow xác thực OTP
    Note over C,DB: 2. Luồng xác minh OTP
    C->>A: POST /otp/verify { email, otpCode }
    A->>S: verifyOtp(dto)
    S->>DB: fetch User by email
    DB-->>S: Trả về user (chứa OTP ở DB)
    S->>S: So khớp mã OTP & Thời gian hết hạn
    S->>DB: Clear otpCode (set null) để chống Replay Attack
    S->>S: Generate JWT Tokens (Access/Refresh) đính kèm Role
    S-->>A: Tokens + Profile
    A-->>C: 200 OK + JWT Tokens

    %% Flow RBAC Guard
    Note over C,DB: 3. Luồng phân quyền (RBAC) trên các API khác
    C->>A: Yêu cầu truy cập API cần quyền PARENT kèm JWT
    A->>A: JwtAuthGuard giải mã Token -> req.user
    A->>A: RolesGuard đọc @Roles() của API (Require: PARENT)
    A->>A: Đối chiếu req.user.role == PARENT
    A-->>C: Chấp nhận request (Tiến vào Service xử lý) hoặc ném 403 Forbidden
```

---

## Phần 3: Kịch bản Thuyết trình trước Hội đồng (Presentation Pitch)

Dưới đây là kịch bản gợi ý để bạn (Lập trình viên) trình bày tính năng này trước Hội đồng:

**1. Vấn đề đặt ra (Problem):**
> *"Kính thưa Hội đồng, hệ thống FindKids Chore của chúng ta xoay quanh hai đối tượng người dùng hoàn toàn khác biệt: Phụ huynh (Parent) - người quản lý, giao việc; và Trẻ em (Kid) - người nhận việc. Việc đảm bảo trẻ em không thể vô tình hay cố ý truy cập vào các chức năng của phụ huynh (như phê duyệt việc hay đổi quà) là một bài toán bảo mật sống còn. Đồng thời, thao tác cấp lại mật khẩu hoặc xác thực định danh cần phải an toàn, tránh bị giả mạo."*

**2. Cách giải quyết (Solution):**
> *"Để giải quyết vấn đề này, nhóm đã triển khai thành công 2 phân hệ cốt lõi trong Module Auth: Thứ nhất là hệ thống gửi và xác thực mã OTP qua Email với thời gian sống ngắn (15 phút) nhằm thay thế hoàn toàn cho cách gửi link truyền thống tiềm ẩn nguy cơ bảo mật. Thứ hai, hệ thống phân quyền RBAC (Role-Based Access Control) hoạt động ngầm. Mỗi người dùng khi đăng nhập thành công sẽ được đính kèm Role vào chuỗi mã hóa JWT. Nhờ đó, backend có thể lập tức chặn đứng mọi hành vi xâm nhập trái phép ở tầng Guard trước khi chúng kịp chạm tới logic nghiệp vụ."*

**3. Điểm nhấn Công nghệ (Technical Highlights):**
> *"Về mặt kỹ thuật, kiến trúc này nổi bật ở 3 điểm:
> Một là việc sử dụng Zod Validation được chia sẻ ở package `ts-types` chung, giúp cả Frontend và Backend nhất quán hoàn toàn về kiểu dữ liệu.
> Hai là chiến lược bảo mật chống Replay Attack ở OTP: Ngay khi OTP được xác thực thành công, Prisma Transaction sẽ lập tức set giá trị đó thành NULL trong CSDL, đảm bảo một mã OTP chỉ dùng được một lần duy nhất.
> Ba là tính Module hóa cao của NestJS thông qua Custom Decorator (`@Roles`). Việc gán quyền cho một API giờ đây chỉ đơn giản là đặt một Tag Annotation lên function, giúp giảm thiểu code lặp (Boilerplate) và tăng tốc phát triển tính năng mới."*

**4. Kết quả & Tương lai (Outcome & Future work):**
> *"Với nền tảng Auth và RBAC vững chắc này, hệ thống đã hoàn toàn sẵn sàng cho Phase 2: Xây dựng Module Sổ cái (Ledger) thực hiện các giao dịch điểm số an toàn tuyệt đối. Trong tương lai, chúng ta có thể dễ dàng scale hệ thống quyền bằng cách bổ sung thêm Permission-based Control mà không làm phá vỡ kiến trúc cũ. Cảm ơn Hội đồng đã lắng nghe!"*
