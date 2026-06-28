# WORKFLOW: QUY TRÌNH QUẢN LÝ MONOREPO & PACKAGES

Dự án FindKids Chore sử dụng kiến trúc Monorepo thông qua Turborepo, chia sẻ mã nguồn giữa nhiều ứng dụng (`apps/`) bằng các thư viện dùng chung (`packages/`). 

Để đảm bảo code chạy ổn định và không gặp lỗi biên dịch (Compilation error), AI và Lập trình viên **BẮT BUỘC** tuân thủ các quy tắc dưới đây.

## 1. Khi thay đổi mã nguồn trong thư mục `packages/`

Nếu bạn thêm, sửa, hoặc xóa bất kỳ file nào bên trong:
- `packages/ts-types/`
- `packages/grpc-protos/`
- Hoặc bất kỳ package dùng chung nào khác.

Bạn **BẮT BUỘC** phải chạy lệnh build (ví dụ `npm run build` hoặc `tsc`) ngay bên trong thư mục package đó trước khi viết tiếp code cho thư mục `apps/nestjs-core` hoặc chạy test.

### Tại sao?
Các ứng dụng (`apps/nestjs-core`) không đọc trực tiếp mã nguồn TypeScript (`.ts`) từ `packages/`, mà đọc các file đã được biên dịch vào thư mục `dist/` (hoặc `build/`) thông qua file cấu hình `package.json` (Trường `main` và `types`). Nếu bạn quên build, `apps/` sẽ không nhìn thấy bất cứ thay đổi mới nào của bạn.

### Ví dụ: Cập nhật Schema Zod
```bash
# 1. Thêm code vào packages/ts-types/src/analytics.schema.ts
# 2. Bạn phải cd vào thư mục đó và build:
cd packages/ts-types
npm run build

# 3. Sau khi lệnh build thành công (tạo ra dist/mới), bạn mới được quay lại apps/nestjs-core để dùng type đó.
```

## 2. Thêm Dependencies Mới
Vì là Monorepo dùng Turborepo, khi thêm một thư viện (npm package) mới vào `apps/nestjs-core`, hãy di chuyển vào đúng thư mục của app/package đó rồi chạy lệnh `npm install <tên-thư-viện>`, hoặc chạy từ gốc bằng lệnh filter nếu đang dùng yarn/pnpm workspaces.
Tuyệt đối không chạy lệnh install vô tội vạ ở thư mục root nếu thư viện đó chỉ dành riêng cho 1 backend cụ thể.
