# FindKids Chore - Backend Repository

Backend của **FindKids Chore** phục vụ ứng dụng Mobile cho phụ huynh và trẻ em. Monorepo Turborepo gồm NestJS Core, NestJS Worker và FastAPI cho xử lý AI.

## Kiến trúc Lai thực dụng (Pragmatic Hybrid Architecture)

Dự án kết hợp **nguyên khối theo module** cho nghiệp vụ chính, **tiến trình xử lý nền** cho tác vụ bất đồng bộ và **dịch vụ AI chuyên biệt**. Các module nghiệp vụ trong NestJS Core chạy cùng một tiến trình và dùng chung PostgreSQL để thực hiện giao dịch ACID. Redis phục vụ phiên đăng nhập và hàng đợi. [Tài liệu kiến trúc](docs/02-Kien_Truc_He_Thong/02-KIEN_TRUC_HE_THONG.md)

1. **`nestjs-core` — Nguyên khối theo module (Modular Monolith)**
   - Cung cấp REST API và Socket.IO cho xác thực, gia đình, nhiệm vụ, thống kê, sao và phần thưởng.
   - Dùng Prisma với PostgreSQL và tích hợp các dịch vụ lưu trữ, hàng đợi và gọi điện.

2. **`nestjs-worker` — Tiến trình xử lý nền (Worker Pattern)**
   - Chạy riêng và nhận tác vụ bất đồng bộ từ hàng đợi BullMQ trên Redis.
   - Chạy lịch lặp, gửi email OTP qua Resend và gửi thông báo đẩy qua Firebase FCM.

3. **`fastapi-ai` — Dịch vụ AI chuyên biệt**
   - NestJS gọi qua gRPC để phân tích ảnh minh chứng của các loại nhiệm vụ có hỗ trợ AI.

```mermaid
graph TD
    Client([FindKids Chore Mobile]) -->|REST API / Socket.IO| NestJS

    subgraph Backend["Kiến trúc Lai thực dụng"]
        NestJS[NestJS Core<br/>Modular Monolith]
        FastAPI[FastAPI AI Engine<br/>YOLOv8 Vision]
        Worker[NestJS Worker<br/>Background Jobs]
    end

    NestJS <-->|gRPC Protocol<br/>High Speed Binary| FastAPI
    NestJS -->|Job Enqueue| BullMQ[BullMQ Queue]
    NestJS <-->|Phiên đăng nhập và cache| Redis[(Redis)]
    BullMQ <-->|Store Jobs| Redis
    BullMQ -->|Process Job| Worker

    subgraph Persistence["Dữ liệu nghiệp vụ"]
        NestJS -->|Nghiệp vụ và lịch sử cuộc gọi| Postgres[(PostgreSQL)]
        Worker -->|Lịch lặp và nhắc việc| Postgres
    end

    subgraph External Services
        Worker -->|Push Notification| FCM[Firebase Cloud Messaging]
        Worker -->|Email OTP| Resend[Resend API]
        Client -->|Direct Upload/Download| AWS[AWS S3 & CloudFront]
        Client <-->|Audio / Video| LiveKit[LiveKit SFU]
        NestJS -.->|Kiểm tra thành viên khi cấp token theo thread| Dynamo[(DynamoDB)]
    end
```

## Tính năng

- **Tài khoản và gia đình** — Đăng nhập bằng email hoặc Google cho phụ huynh, mã mời tham gia gia đình cho bé, xác thực OTP và gia hạn phiên.
- **Nhiệm vụ** — Giao một lần hoặc lặp lại cho một hay nhiều bé. Mỗi bé có lượt giao và tiến độ riêng. API giao nhiều bé lưu trong một giao dịch và chống giao trùng khi gửi lại. [Luồng giao nhiệm vụ](docs/03-Thiet_Ke_Tinh_Nang/UC_ChoreAdd/code_flow.md)
- **Minh chứng và duyệt nhiệm vụ** — Bé có thể tải ảnh trực tiếp lên S3. Phụ huynh xem minh chứng hoặc xác nhận trực tiếp trước khi bé nộp. Xác nhận trực tiếp giữ số lượt AI và mỗi lượt được duyệt chỉ cộng sao một lần. [Luồng duyệt nhiệm vụ](docs/03-Thiet_Ke_Tinh_Nang/UC_ChoreApprove/code_flow.md)
- **Sao, phần thưởng và thống kê** — Ledger ghi biến động sao và lọc lịch sử theo nhóm giao dịch. Báo cáo từng bé tổng hợp tiến độ nhiệm vụ và giao dịch sao theo kỳ. [Lịch sử sao](docs/03-Thiet_Ke_Tinh_Nang/UC_Ledger_Management/code_flow.md) · [Thống kê](docs/03-Thiet_Ke_Tinh_Nang/UC_Analytics/code_flow.md)
- **Gọi điện** — LiveKit truyền âm thanh và video. Redis lưu trạng thái phiên gọi, PostgreSQL lưu lịch sử. API cấp token theo cuộc trò chuyện vẫn tra thành viên trong DynamoDB. Tính năng chat hiện đang khóa.
- **Thông báo** — BullMQ điều phối công việc nền cho email OTP và thông báo đẩy. Xem hàng đợi tại `http://localhost:3000/api/queues` khi chạy local.

## 📂 Cấu trúc thư mục (Monorepo)

```text
.
├── apps/
│   ├── nestjs-core/         # Core API Service (NestJS)
│   ├── nestjs-worker/       # Background Task Worker (NestJS)
│   └── fastapi-ai/          # AI Service (FastAPI)
├── packages/
│   ├── ts-types/            # Nơi chia sẻ các Zod Schemas và Types chung cho toàn bộ dự án
│   └── grpc-protos/         # Chứa các file .proto định nghĩa giao thức gRPC nội bộ
├── scripts/                 # Các script hỗ trợ CI/CD và Deploy bằng Docker
├── docker-compose.yml       # Cấu hình Docker chung
└── turbo.json               # Cấu hình Turborepo
```

## 🛠 Hướng dẫn chạy dự án (Development)

### Yêu cầu môi trường

- Node.js (>= 22)
- npm (>= 10)
- Python (>= 3.10)
- Docker & Docker Compose (cho Database)

### 1. Cài đặt các gói phụ thuộc

Tại thư mục gốc của dự án, chạy lệnh cài đặt thư viện cho Node.js:

```bash
npm install
```

Tiếp theo, chạy lệnh setup để tự động tạo môi trường ảo (Virtual Environment) và cài đặt thư viện cho các service Python (FastAPI/AI):

```bash
npx turbo run setup
```

### 2. Khởi chạy Database

Khởi động PostgreSQL và Redis nếu chạy các ứng dụng bằng Turbo trên máy.

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d postgres redis
```

### 3. Cập nhật PostgreSQL

Với cơ sở dữ liệu đã có lịch sử migration của dự án, chạy từ thư mục gốc.

```bash
npx prisma migrate status --schema apps/nestjs-core/prisma/schema.prisma
npx prisma migrate deploy --schema apps/nestjs-core/prisma/schema.prisma
npx prisma generate --schema apps/nestjs-core/prisma/schema.prisma
```

Các migration thống kê và giao nhiệm vụ nhiều bé tạo trigger lưu lịch sử và bảng khóa chống giao trùng. [Thiết lập môi trường](docs/05-Trien_Khai_Van_Hanh/00-SETUP_MOI_TRUONG.md)

### 4. Khởi chạy Services ở chế độ Dev

Sử dụng Turbo để chạy toàn bộ các services cùng lúc:

```bash
npx turbo run dev
```

Hoặc nếu chỉ muốn chạy riêng `nestjs-core`:

```bash
cd apps/nestjs-core
npm run start:dev
```

Khi Core chạy local, mở [Swagger UI](http://localhost:3000/api/docs). Xem thêm [mục lục tài liệu](docs/README.md) và [cách xuất OpenAPI cho Mobile](docs/api-specs/README.md).

## Docker trên EC2 và Cloudflare Tunnel

- Dùng cùng `docker-compose.yml` và `docker-compose.prod.yml`. Production yêu cầu `DB_PASSWORD` trong file môi trường của Compose. Đặt `COMPOSE_DATABASE_URL` khi cần truyền URI đã mã hóa ký tự đặc biệt. Các biến riêng của từng ứng dụng nằm trong file `.env` của workspace tương ứng. Worker cần `RESEND_API_KEY` để khởi tạo dịch vụ email.
- Bật profile `tunnel` và đặt `CLOUDFLARE_TUNNEL_TOKEN` khi đã tạo Cloudflare Tunnel. Trong Cloudflare, đặt service của hostname API thành `http://nestjs-core:3000`. Cấu hình chính sách truy cập Swagger và Bull Board trước khi gắn hostname công khai.
- Worker dùng `WORKER_TZ`, mặc định là `Asia/Ho_Chi_Minh`. PostgreSQL, Redis, NestJS và FastAPI giao tiếp qua mạng Docker.

### EC2 cho demo

Chọn Ubuntu Server 24.04 LTS x86_64, một `t3.medium` On-Demand (2 vCPU, 4 GiB RAM) và EBS `gp3` 30 GiB mã hóa. Có thể giữ Ubuntu 26.04 LTS x86_64 đã chọn trong Console. GitHub Actions build image Linux amd64, EC2 chỉ kéo và chạy image. Kiểm tra mô hình AI trên máy trước buổi demo. Nếu thiếu RAM, chuyển sang `t3.large` (8 GiB). [Thông số T3](https://aws.amazon.com/ec2/instance-types/t3/) · [Docker Engine trên Ubuntu](https://docs.docker.com/engine/install/ubuntu/)

Chọn subnet có đường ra Internet cho Docker, GitHub, Cloudflare và SSM. Với default public subnet, có thể bật Auto-assign public IP để máy có outbound. Security Group để trống inbound, bỏ chọn SSH từ Anywhere, HTTP và HTTPS. Bật IMDSv2 và gắn EC2 instance profile có `AmazonSSMManagedInstanceCore`. Dùng Session Manager khi instance đã online trên Systems Manager. Giữ chế độ CPU credits Standard nếu muốn tránh phí CPU phát sinh do Unlimited. [Session Manager](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/connect-with-systems-manager-session-manager.html)

### GitHub Actions và phát hành qua SSM

1. Workflow **Backend CI and EC2 release** chạy build NestJS, unit test, kiểm thử Chương 5 trên PostgreSQL tạm và kiểm tra Compose. Khi cập nhật `main`, GitHub build rồi đẩy ba image Linux amd64 lên GHCR theo SHA commit. Các image FastAPI được kiểm tra dependency và chạy unit test trước khi phát hành.
2. Cài Docker Engine, Compose v2 và Git trên EC2. Tạo checkout BE tại `/opt/findkids-be` dưới quyền root vì SSM Run Command chạy bằng root. Origin cần đọc được `main`. Repo private có thể dùng khóa triển khai chỉ đọc. Nếu GHCR private, đăng nhập GHCR dưới quyền root bằng token chỉ có quyền đọc package và có quyền truy cập ba image. [Quyền GitHub Container Registry](https://docs.github.com/en/packages/learn-github-packages/about-permissions-for-github-packages)
3. Đặt `.env.prod` ở gốc checkout và các file `.env` ở ba workspace, chỉ cấp quyền đọc cho tài khoản vận hành. Nếu bật Tunnel, đặt `COMPOSE_PROFILES=tunnel` và `CLOUDFLARE_TUNNEL_TOKEN` trong `.env.prod`, trỏ `api.finkidschore.site` về service `http://nestjs-core:3000` trong Cloudflare. Kiểm tra và chuẩn bị schema PostgreSQL trước lần đầu mở API. Workflow sử dụng schema đã chuẩn bị và giữ các volume của Compose project `findkids` qua mỗi lần cập nhật.
4. Tạo GitHub Environment `production`, giới hạn nhánh deploy là `main`, thêm ba biến `AWS_REGION`, `AWS_DEPLOY_ROLE_ARN` và `EC2_INSTANCE_ID`. IAM role của GitHub dùng OIDC với audience `sts.amazonaws.com` và subject `repo:FindKidsChore/findkids_chore-be:environment:production`. Giới hạn `ssm:SendCommand` vào tài liệu AWS `AWS-RunShellScript` và đúng instance. Cho phép `ssm:GetCommandInvocation` để đọc trạng thái. [GitHub OIDC với AWS](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws) · [AWS SSM Run Command](https://docs.aws.amazon.com/systems-manager/latest/userguide/run-command-setting-up.html)
5. Trong Actions chọn workflow, chọn nhánh `main` và bật tùy chọn `deploy` khi muốn phát hành. GitHub chỉ gọi SSM sau khi CI và ba image đều thành công. EC2 chờ health check rồi ghi SHA vào `.deployed-revision`. Nếu lần phát hành lỗi, kiểm tra trạng thái ở SSM. Có thể dùng lại script với SHA đã phát hành trước khi schema tương thích.
