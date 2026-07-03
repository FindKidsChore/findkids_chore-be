# 06. Quản lý Đa Dịch Vụ với Turborepo (Polyglot Monorepo) 🚀

Dự án **FindKids Chore Backend** áp dụng kiến trúc **Microservices** nhưng được tổ chức dưới dạng **Monorepo** (Nhiều dịch vụ nằm chung trong 1 kho lưu trữ Git duy nhất). Để quản lý sự phức tạp này, chúng ta sử dụng **Turborepo**.

Tài liệu này sẽ giải thích cách Turborepo hoạt động, đặc biệt là cách nó "nhạc trưởng" cả **NestJS (TypeScript)** và **FastAPI (Python)** chạy mượt mà cùng nhau.

---

## 1. Turborepo là gì?

Turborepo (do Vercel phát triển) là một hệ thống xây dựng (build system) siêu tốc độ dành cho Monorepo.

**Hiểu đơn giản:** Bạn có 3 ứng dụng (API Gateway, Core Service, AI Service). Thay vì phải mở 3 Terminal khác nhau, `cd` vào từng thư mục rồi gõ lệnh `npm run dev` hoặc `uvicorn`, bạn chỉ cần đứng ở thư mục gốc gõ **MỘT LỆNH DUY NHẤT**. Turborepo sẽ tự động luân chuyển vào từng thư mục và khởi động tất cả song song.

---

## 2. Cấu trúc Thư mục (Monorepo Workspace)

Mặc dù Turborepo sinh ra cho hệ sinh thái Node.js (dựa vào `npm/yarn/pnpm workspaces`), nó vẫn hoàn toàn quản trị được các ngôn ngữ khác như Python nếu ta biết cách cấu hình.

```text
FINDKIDS_CHORE-BE/
├── package.json         (Root) - Định nghĩa pnpm workspaces
├── turbo.json           (Cấu hình cốt lõi của Turborepo)
├── apps/
│   ├── nestjs-gateway/  (Node.js) - Cổng giao tiếp API
│   ├── nestjs-core/     (Node.js) - Xử lý nghiệp vụ, DB
│   └── fastapi-ai/      (Python)  - Xử lý AI nhận diện ảnh
└── packages/
    ├── shared-types/    (Dùng chung type/interface cho TS)
    └── eslint-config/   (Config chuẩn code chung)
```

---

## 3. Bí quyết Nhúng Python (FastAPI) vào Turborepo

Turborepo tìm kiếm và chạy các lệnh dựa trên file `package.json` trong mỗi thư mục.

Để Turborepo "hiểu" được app `fastapi-ai` (vốn dĩ chạy bằng Python), ta chỉ cần đặt một file `package.json` giả (Dummy File) vào trong thư mục `apps/fastapi-ai/`:

```json
// apps/fastapi-ai/package.json
{
  "name": "fastapi-ai",
  "version": "1.0.0",
  "scripts": {
    "dev": "uvicorn main:app --reload --port 8000",
    "build": "echo 'AI Service không cần quá trình build (JIT)!'",
    "start": "uvicorn main:app --host 0.0.0.0 --port 8000"
  }
}
```

Nhờ file `package.json` này, Turborepo sẽ đối xử với service Python giống hệt như một service Node.js thông thường. Khi Turborepo kích hoạt lệnh `dev`, nó sẽ gọi `uvicorn` của Python.

---

## 4. Các Lệnh Thao Tác Cơ Bản

Đứng từ thư mục **Root (Gốc)** của dự án, bạn sẽ sử dụng các lệnh sau:

- **Khởi động toàn bộ dự án:**

  ```bash
  pnpm run dev
  # hoặc
  turbo run dev
  ```

  _(Log của NestJS Gateway, NestJS Core và FastAPI sẽ chảy chung trên một màn hình Terminal duy nhất, có phân biệt màu sắc cực kỳ dễ nhìn)._

- **Chỉ khởi động một dịch vụ cụ thể (VD: Chỉ chạy AI):**

  ```bash
  turbo run dev --filter=fastapi-ai
  ```

- **Cài đặt thư viện:**
  - _Cho NestJS:_ Đứng ở thư mục Root, gõ `pnpm add [tên-thư-viện] --filter=nestjs-core`
  - _Cho Python:_ `cd` vào thư mục `apps/fastapi-ai/` và chạy `pip install [tên-thư-viện]` hoặc `poetry add` như bình thường.

---

## 5. Lợi ích khi dùng Turborepo cho Dự án này

1. **Khởi động 1 chạm (One-click DX):** Không cần nhớ phức tạp lệnh nào chạy trước lệnh nào chạy sau, mọi thứ đã có Turbo lo.
2. **Pipelines & Dependencies:** Ta có thể cài đặt trong `turbo.json` rằng: _"Lệnh `dev` của `nestjs-gateway` chỉ được chạy SAU KHI lệnh `build` của gói `shared-types` hoàn tất"_.
3. **Caching Siêu Tốc (Remote Caching):** Turborepo sẽ "nhớ" lại kết quả của các lần build trước. Nếu bạn không sửa code ở gói `shared-types`, lần sau chạy `turbo run build`, nó sẽ skip gói đó ngay lập tức (Thời gian tốn: 10ms).
4. **Deploy Độc Lập:** Khi đưa lên Production bằng Docker, mỗi app vẫn có `Dockerfile` riêng rẽ hoàn toàn. Bản chất Microservices vẫn được bảo toàn nguyên vẹn.

🎉 Giờ thì bạn đã nắm rõ cách "Nhạc trưởng" Turborepo điều phối dàn giao hưởng đa ngôn ngữ của chúng ta!
