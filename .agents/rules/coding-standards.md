# QUY TẮC ĐẶT TÊN VÀ CẤU TRÚC CODE (CODING STANDARDS & ARCHITECTURE)

Để giữ cho mã nguồn dễ đọc, đồng bộ và dễ bảo trì, AI và Lập trình viên **BẮT BUỘC** tuân thủ các quy ước sau.

## 1. Quy Ước Đặt Tên (Naming Conventions)

- **Tên File (File Names):** Sử dụng `kebab-case` kết hợp với hậu tố vai trò. Ví dụ: `user-profile.controller.ts`, `auth.service.ts`, `task.dto.ts`.
- **Tên Class, Interface, Type:** Sử dụng `PascalCase`. Ví dụ: `class UserProfileController`, `type CreateUserDto`, `interface IUserRepository`.
- **Tên Biến, Hàm (Variables, Methods):** Sử dụng `camelCase`. Ví dụ: `getUserById()`, `isAuthenticated`, `totalStars`.
- **Tên Hằng số (Constants):** Sử dụng `UPPER_SNAKE_CASE`. Ví dụ: `MAX_RETRY_COUNT = 3`, `DEFAULT_PAGINATION_LIMIT = 10`.

## 2. Kiến Trúc Sạch (Clean Architecture & SRP)

- **Mô hình Controller - Service - Repository (hoặc ORM trực tiếp):**
  - **Controller:** Chỉ chịu trách nhiệm tiếp nhận Request, kiểm tra DTO (Zod), gọi sang Service và trả về chuẩn Response. Tuyệt đối không viết logic tính toán nghiệp vụ (Business Logic) ở đây.
  - **Service:** Nơi đặt toàn bộ logic nghiệp vụ (gọi Database, gọi Microservice khác qua gRPC, xử lý nghiệp vụ).
  - Không bao giờ viết các câu lệnh truy vấn Database (Prisma/Mongoose queries) trực tiếp vào trong Controller.
- **Single Responsibility Principle (SRP - Đơn Nhánh Trách Nhiệm):** Mỗi Service hoặc hàm (Function) chỉ nên làm một việc duy nhất. Tránh việc tạo ra các Controller/Service "God Class" ôm đồm hàng nghìn dòng code.
- **Dependency Injection:** Sử dụng triệt để Constructor Injection của NestJS.

## 3. Quy tắc Comment Code

- Chỉ viết Comment để giải thích **"TẠI SAO"** lại viết đoạn code như vậy (ví dụ: các Workaround, logic thuật toán phức tạp, hoặc các Business Rule đặc biệt).
- **Không** comment những thứ hiển nhiên (VD: `// Lấy user bằng id` ngay trên hàm `getUserById()`).
- Bắt buộc dùng comment mô tả (`/** ... */`) (JSDoc/TSDoc) cho các hàm Public, Interface, hoặc các Schema dùng chung.

## 4. Kiến Trúc Modular (NestJS Modular Design)

- **Feature Modules (`src/modules/*`)**: Mỗi tính năng nghiệp vụ (Chore, Gamification, Analytics...) phải nằm trong một module độc lập. 
  - Các Feature Modules **TUYỆT ĐỐI KHÔNG** được import chéo (cross-import) lẫn nhau.
  - Không được import trực tiếp các module tiện ích chung (như `PrismaModule`, `AiModule`) vào mảng `imports: []` của Feature Module.
  - Đảm bảo tính "Loose Coupling": Việc xóa hay thay đổi một Feature Module bất kỳ không được làm sập (crash) các module tính năng khác.
- **Shared Module (`src/shared/shared.module.ts`)**: Trạm phân phối DUY NHẤT cho các tài nguyên dùng chung.
  - Những thành phần được dùng lại từ **2 lần trở lên** (Ví dụ: Prisma Database, hàm Utilities, kết nối AI gRPC, Socket.io Events) **BẮT BUỘC** phải được import và export thông qua `SharedModule`.
  - `SharedModule` phải sử dụng decorator `@Global()` để hệ thống tự động tiêm (inject) các Service dùng chung này xuống toàn bộ dự án mà không bắt các module con phải import lại.
