# TỔNG KẾT VÀ THUYẾT TRÌNH TÍNH NĂNG: AUTHENTICATION MODULE

## Phần 1: Danh sách các File đã tạo/chỉnh sửa

- `[NEW] src/modules/auth/auth.controller.ts`: Tiếp nhận HTTP Request liên quan đến xác thực (đăng nhập, join family, mã PIN).
- `[NEW] src/modules/auth/auth.service.ts`: Chứa toàn bộ logic xử lý (gọi Prisma, JWT, Google Auth Library).
- `[NEW] src/modules/auth/dto/auth.dto.ts`: Định nghĩa các schema Zod validation cho request body.
- `[NEW] src/modules/auth/strategies/jwt.strategy.ts`: Cấu hình Passport Strategy để giải mã và xác thực token.
- `[NEW] src/modules/auth/strategies/jwt-auth.guard.ts`: Guard bảo vệ các private route.

## Phần 2: Luồng tương tác (Flow & Architecture)

1. **Parent Social Login:**
   - Client gửi Token (Google/Apple) tới `AuthController.socialLogin`.
   - `AuthService` xác thực token qua thư viện bên thứ 3 (Google Auth Library).
   - Truy vấn Prisma DB: Nếu chưa có `User`, tạo mới kèm theo `Family`.
   - Cấp phát JWT Access Token trả về cho Client.
2. **Kid Join (Đăng nhập cho bé):**
   - Phụ huynh tạo mã Invite Code (6 số) qua `AuthController.createInviteCode`.
   - Bé nhập mã này vào `kidJoin`. `AuthService` kiểm tra hạn sử dụng (Expire date) trong bảng `Family`.
   - Nếu hợp lệ, tự động sinh JWT cho bé (Role = KID).
3. **Sliding Session:**
   - API `GET /me` (Lấy thông tin cá nhân) luôn được gọi khi mở app.
   - `AuthService` không chỉ trả về thông tin mà còn tự động sinh ra token mới (Renew) và gắn vào header `x-token` (cơ chế Sliding Session).

## Phần 3: Kịch bản Thuyết trình trước Hội đồng (Presentation Pitch)

**Kính chào Hội đồng,**
Em xin trình bày về tính năng Cốt lõi đầu tiên của hệ thống: **Module Xác thực (Authentication)**.

**1. Vấn đề đặt ra (Problem):**
Ứng dụng của chúng ta phục vụ hai đối tượng hoàn toàn khác biệt: Phụ huynh (cần bảo mật, thanh toán) và Trẻ em (không có email/SĐT, cần sự đơn giản). Một hệ thống đăng nhập truyền thống bằng User/Pass sẽ không khả thi cho trẻ em.

**2. Cách giải quyết (Solution):**
Chúng em đã thiết kế một luồng xác thực "Hai lớp - Đa vai trò":

- Đối với Phụ huynh: Áp dụng **Social Login (SSO)** (Google/Apple) giúp quá trình onboard diễn ra chỉ trong 1 chạm (1-click login), sau đó có thêm lớp **Bảo vệ bằng mã PIN 4 số** để khóa các thao tác nhạy cảm (như duyệt việc nhà, cấu hình thưởng).
- Đối với Trẻ em: Phụ huynh sinh ra một **Mã mời (Invite Code) 6 số** có thời hạn. Trẻ em chỉ cần nhập 6 số này trên máy tính bảng là ngay lập tức được kết nối vào Family Space (Không gian gia đình) mà không cần nhớ bất kỳ thông tin nào khác.

**3. Điểm nhấn Công nghệ (Technical Highlights):**

- **Bảo mật không lưu trữ State (Stateless Security):** Chúng em sử dụng JSON Web Token (JWT) kết hợp với kỹ thuật **Sliding Session**. Mỗi khi user tương tác (ví dụ gọi `/me`), hệ thống tự động gia hạn token trả về qua Header. Điều này vừa giúp giảm tải Database (không cần lưu session), vừa mang lại trải nghiệm liền mạch cho người dùng.
- **Role-Based Access Control (RBAC):** Token được đính kèm Role (`PARENT` / `KID`) và `FamilyId`, giúp các Guards ở tầng Controller (NestJS) tự động chặn quyền truy cập trái phép với kiến trúc Multi-tenant (Cách ly dữ liệu giữa các gia đình).

**4. Kết quả (Outcome):**
Hệ thống xác thực hiện tại đáp ứng hoàn hảo tiêu chí "Bảo mật cho Mẹ - Đơn giản cho Bé", làm tiền đề cực kỳ vững chắc để phát triển các module Nghiệp vụ (Core Business) tiếp theo.
Em xin cảm ơn!
