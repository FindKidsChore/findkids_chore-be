# BỐI CẢNH DỰ ÁN (PROJECT CONTEXT) - CẬP NHẬT HIỆN TẠI

_Tài liệu này tổng hợp lại toàn bộ những công việc đã được cấu hình và thiết lập để giữ ngữ cảnh (context) rõ ràng cho các giai đoạn phát triển tiếp theo._

---

## 1. Kiến trúc Hệ thống (Architecture)

Dự án áp dụng mô hình **Modular Monolith kết hợp Microservices** để tách biệt Backend Node.js và AI Python, được đặt chung trong một Monorepo quản lý bởi **Turborepo**.

- **App 1: `nestjs-core` (Node.js/TypeScript)**
  - Đóng vai trò là API Gateway và xử lý các Business Logic chính (Auth, Chore, Reward, Community, Analytics).
  - Sử dụng **Prisma ORM** tương tác với **PostgreSQL** (Core Data).
  - Kết nối **Redis** + **BullMQ** để xử lý hàng đợi (Background Jobs).
- **App 2: `fastapi-ai` (Python 3.10)**
  - Đóng vai trò là AI Service độc lập xử lý nhận diện hình ảnh chấm điểm tự động.
  - Tương tác với **MongoDB** (lưu trữ Metadata ảnh và phân tích AI tạm thời).
  - Giao tiếp với `nestjs-core` qua gRPC hoặc REST nội bộ.

---

## 2. Những thiết lập DevOps & Môi trường đã hoàn thành

### 2.1. Quản trị Monorepo (Turborepo) - Cấu hình đa ngôn ngữ

Để Turborepo (vốn là công cụ của thế giới JavaScript) có thể chạy đồng thời cả Node.js và Python cùng lúc, chúng ta đã thiết lập một luồng "cầu nối" (bridge) đặc biệt:

1. **Tạo `package.json` ảo cho Python**: Đã bổ sung một file `package.json` bên trong thư mục `apps/fastapi-ai` đóng vai trò như một Proxy.
2. **Khai báo lệnh Script bọc ngoài**: Trong `package.json` ảo đó, định nghĩa lệnh `"dev": ".\\venv\\Scripts\\uvicorn main:app --reload --port 8000"`.
3. **Cấu hình `turbo.json`**: Cấu hình `"persistent": true` và `"cache": false` cho script `"dev"` để báo cho Turborepo biết đây là các Server chạy liên tục, không được Cache.
4. Nhờ cơ chế trên, khi gõ lệnh `npx turbo run dev` ở thư mục gốc, Turbo sẽ tự động quét toàn bộ thư mục `apps/`, tìm thấy chữ `"dev"` trong cả `nestjs-core` lẫn `fastapi-ai` và **khởi động cả 2 service cùng một lúc** một cách song song.
5. Cấu hình UI cho Terminal (`npx turbo run dev --ui=tui`) giúp hiển thị log 2 service tách biệt và gọn gàng.

### 2.2. Xóa bỏ PM2 ở môi trường Local

- Ban đầu đã cài đặt PM2, nhưng sau đó loại bỏ (`ecosystem.config.js`) vì PM2 gây xung đột với đường dẫn ảo của Monorepo trên Windows và làm mất khả năng HMR (Hot-Reload) cực nhanh của Turborepo.
- Chốt lại: **Chỉ dùng Turborepo cho Local Dev**.

### 2.3. Tối ưu hóa Docker Production

- **`nestjs-core`**:
  - Đã tích hợp `pm2` vào Stage cuối cùng của Dockerfile (`pm2-runtime`).
  - Giúp NestJS tự động giám sát và Auto-Restart tiến trình ngay bên trong Container khi lên Production.
- **`fastapi-ai`**:
  - Đã cài đặt thêm `gunicorn` vào `requirements.txt`.
  - Thay thế lệnh chạy mặc định trong Docker bằng lệnh khởi tạo Gunicorn kèm theo `4 Uvicorn Workers`.
  - Loại bỏ hoàn toàn sự phụ thuộc vào các công cụ của Node.js bên trong môi trường Python, đảm bảo Container tinh gọn và tối đa hóa hiệu suất CPU bằng GIL (Global Interpreter Lock).

---

## 3. Hệ thống Tài liệu (Documentation)

Toàn bộ tài liệu quy hoạch kiến trúc (Planning) và thiết kế hệ thống được cấu trúc chuẩn mực theo tiêu chuẩn Enterprise & Báo cáo Học thuật tại thư mục `docs/`:

- **`docs/01-Co_So_Ly_Thuyet/`**: Lý thuyết công nghệ nền tảng (Microservices, gRPC, Redis, BullMQ, Polyglot Persistence...).
- **`docs/02-Kien_Truc_He_Thong/`**: Kiến trúc hệ thống tổng thể, Sơ đồ ERD Database (PostgreSQL & MongoDB), C4 Models, Cost Optimization, Security Plan.
- **`docs/03-Thiet_Ke_Tinh_Nang/`**: Các Usecase chức năng chi tiết (`UC_Login`, `UC_ChoreAdd`, `UC_ChoreApprove`, `UC_ChoreUpdate`, `UC_AiScoring`,...). Mỗi Usecase bao gồm đầy đủ 3 sơ đồ chuẩn học thuật (`activity_diagram.puml`, `sequence_diagram.puml`, `class_diagram.puml`) và file truy vết `code_flow.md`.
- **`docs/04-Bao_Cao_Chuyen_Sau/`**: Các tài liệu báo cáo chuyên sâu và giải pháp nâng cao (Realtime events, Exception handling, i18n,...).
- **`docs/05-Trien_Khai_Van_Hanh/`**: Hướng dẫn Docker, CI/CD, vận hành DevOps trên các môi trường Dev/Staging/Prod.
- **`docs/PROJECT_CONTEXT.md`**: Tài liệu bối cảnh và trạng thái hiện tại của dự án.

---

## 4. Trạng thái Hiện tại (Current State)

### 4.1. Tiến độ Kỹ thuật & Mã nguồn

- Hệ thống khởi chạy hoàn hảo bằng lệnh: `npx turbo run dev` (`--ui=tui`).
- Cả hai service (`nestjs-core` và `fastapi-ai`) đang giao tiếp trơn tru trên môi trường Dev qua gRPC/REST.
- **Tiến độ nghiệp vụ (Business Logic Code)**: Đã triển khai hoàn chỉnh các Module chính:
  - **Auth & Users**: Đăng ký, đăng nhập JWT, quản lý phiên, xác thực OTP email.
  - **Family & Community**: Quản lý thành viên gia đình, mã mời tham gia gia đình, trò chuyện Locket/Chat thời gian thực (MongoDB + Socket.io).
  - **Chore & Tasks**: Quản lý việc nhà, giao nhiệm vụ, cập nhật trạng thái việc nhà (`PENDING`, `WAITING_APPROVAL`, `APPROVED`, `REJECTED`), phê duyệt và thưởng điểm.
  - **Ledger & Reward**: Hệ thống điểm/sao, đổi thưởng, giao dịch sổ cái (ACID Transaction bằng Prisma).
  - **AI Scoring & Verification**: Chấm điểm tự động và nhận diện hình ảnh qua FastAPI YOLO & NLP.
  - **Background Jobs**: Quản lý hàng đợi và tác vụ ngầm bằng BullMQ (@nestjs/bullmq, Redis).
- Đã chuẩn hóa toàn bộ Swagger Docs + Zod Validation và tuân thủ nghiêm ngặt các quy tắc trong `.agents/`.

### 4.2. Ghi chú Tích hợp Frontend - Backend & UX/UI (Integration Context)

- **Vấn đề trải nghiệm trên màn hình "Nhiệm vụ" (Phụ huynh - Tab "Nhiệm vụ" với trạng thái `PENDING`)**:
  - Hiện tại bên màn hình "Nhiệm vụ" của Phụ huynh, tại tab "Nhiệm vụ", các task có trạng thái `PENDING` (đang chờ) không có chế độ xem chi tiết nhiệm vụ (View Task Details). Khi bấm vào task `PENDING`, hệ thống chuyển sang form chỉnh sửa nhiệm vụ (Edit Task).
  - **Quy ước & Định hướng tối ưu:**
    - Backend đã/đang cung cấp đầy đủ endpoint lấy chi tiết nhiệm vụ (`GET /tasks/:id` hoặc `/chores/:id`) cho tất cả các trạng thái bao gồm `PENDING`.
    - Cần thống nhất luồng UX giữa Frontend và Backend: Khi Phụ huynh nhấn vào một nhiệm vụ `PENDING`, nên hiển thị màn hình Xem chi tiết (Task Details) trước để kiểm tra thông tin (mô tả, số điểm, hạn chót, ảnh mẫu...), kèm theo nút chuyển sang chế độ Chỉnh sửa (Edit) nếu cần, nhằm nâng cao tính tiện dụng và nhất quán của toàn app.

### 4.3. Cải tiến Luồng Nộp/Duyệt Việc nhà & Phát sự kiện Thời gian thực (Chore Submission & Realtime Dual-Emit)

- **Chuẩn hóa Mô hình Trạng thái (Chore Status Simplification)**:
  - Loại bỏ hoàn toàn trạng thái trung gian `IN_PROGRESS` khỏi quy trình và cơ sở dữ liệu. Vòng đời nhiệm vụ rút gọn thành: `PENDING` ➔ `WAITING_APPROVAL` ➔ `APPROVED`/`REJECTED`.
- **Duyệt thủ công bắt buộc (Mandatory Manual Verification)**:
  - Khi Bé hoàn thành và nộp nhiệm vụ, dù nhiệm vụ **có hoặc không yêu cầu ảnh chứng minh** (`requireProof = true` hoặc `false`), hệ thống không tự động duyệt (`Auto-approve`) mà luôn chuyển sang trạng thái `WAITING_APPROVAL` để Phụ huynh kiểm tra.
  - Tự động làm sạch thông tin phản hồi cũ (`parentFeedback = null`) mỗi khi Bé nộp lại việc.
- **Hệ thống Sự kiện Thời gian thực (Real-time Socket.io Dual-Emit)**:
  - Phát sự kiện thời gian thực theo phòng gia đình (`familyId`) cho toàn bộ chu trình: `chore_created`, `chore_submitted`, `chore_approved`, `chore_rejected`, `chore_updated`, `chore_deleted`, `chore_reminder`.
  - Event payload của `chore_submitted` tích hợp sẵn `kidName` và `message` động (ví dụ: _"Bé vừa hoàn thành việc... và cần Phụ huynh kiểm tra duyệt!"_) giúp UI của cả Phụ huynh và Bé được đồng bộ lập tức mà không cần polling hay tải lại trang.

---

## 5. Bước tiếp theo (Next Steps)

1. **Tối ưu trải nghiệm UI/UX & Giao tiếp API FE-BE**: Phối hợp rà soát luồng hiển thị chi tiết nhiệm vụ (`PENDING` task) và các hành vi tương tác trên màn hình "Nhiệm vụ" của phụ huynh.
2. **Kiểm thử & Đảm bảo hiệu năng**: Xây dựng Unit/Integration Test cho các module cốt lõi của NestJS và viết kịch bản kiểm thử tải K6 Load Test theo `.agents/rules/testing-standards.md`.
3. **Đồng bộ Tài liệu Học thuật**: Duy trì cập nhật thường xuyên tài liệu thiết kế và các sơ đồ PlantUML trong `docs/03-Thiet_Ke_Tinh_Nang/` theo đúng quy trình `ai-development-workflow.md`.
