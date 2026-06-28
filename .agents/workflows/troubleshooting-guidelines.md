# SỔ TAY BẮT MẠCH & XỬ LÝ LỖI (TROUBLESHOOTING GUIDELINES)

Tài liệu này chứa các quy trình chuẩn (SOP) để AI hoặc Lập trình viên xử lý nhanh các lỗi đặc thù thường gặp trong dự án này (chạy trên môi trường Windows / NestJS / Prisma). Bất cứ khi nào gặp lỗi tương tự ở Terminal, hãy tự động tra cứu file này và hướng dẫn người dùng làm theo.

---

## 1. Lỗi Prisma Engine bị khóa (Lock) trên Windows
**Triệu chứng:**
Khi chạy lệnh `npx prisma generate` hoặc `npx prisma db push`, Terminal báo lỗi:
> `EPERM: operation not permitted, unlink '...query_engine-windows.dll.node'`

**Nguyên nhân:**
Hệ điều hành Windows không cho phép ghi đè (xóa) một file thực thi khi đang có một tiến trình khác sử dụng nó. Ở đây, server NestJS (đang chạy bằng lệnh `npm run start:dev`) đang khóa file `query_engine` của Prisma.

**Cách khắc phục (AI hãy thông báo cho User):**
1. Nhắc User: Bấm `Ctrl + C` ở Terminal đang chạy Server NestJS để tắt nó đi.
2. AI tự động chạy lại lệnh `npx prisma generate` (lúc này sẽ thành công).
3. Nhắc User: Khởi động lại Server NestJS.

---

## 2. Lỗi "Property does not exist on type PrismaService"
**Triệu chứng:**
Sau khi thêm một Table mới vào `schema.prisma` và chạy `npx prisma db push` thành công, code TypeScript (IDE) vẫn báo lỗi gạch đỏ:
> `Property 'xyz' does not exist on type 'PrismaService'`

**Nguyên nhân:**
Tuy `node_modules/@prisma/client` đã được cập nhật file Types mới, nhưng trình biên dịch TypeScript (TS Server) của trình soạn thảo code (VS Code) đang bị lưu Cache cũ.

**Cách khắc phục (AI hãy thông báo cho User):**
1. Nhắc User: Lỗi này không phải do code sai, mà do IDE bị cache.
2. Hướng dẫn User 1 trong 2 cách sau:
   - Tắt tab file đang mở và mở lại.
   - Bấm `Ctrl + Shift + P` -> Gõ chữ `Restart TS server` -> Chọn `TypeScript: Restart TS server`. Lỗi gạch đỏ sẽ tự động biến mất.

---

## 3. Lỗi PowerShell không nhận toán tử `&&`
**Triệu chứng:**
Khi chạy 2 lệnh liên tiếp (Ví dụ: `git add . && git commit -m "msg"`), Terminal báo lỗi:
> `The token '&&' is not a valid statement separator in this version.`

**Nguyên nhân:**
Môi trường hiện tại là PowerShell (PWSH) chứ không phải Bash. Trong PowerShell, toán tử `&&` không được hỗ trợ theo mặc định.

**Cách khắc phục (AI tự động áp dụng):**
AI phải đổi cú pháp ghép lệnh thành một trong hai cách:
1. Dùng dấu chấm phẩy `;` thay cho `&&`. Ví dụ: `git add . ; git commit -m "msg"`
2. Bọc trong `cmd /c`. Ví dụ: `cmd /c "git add . && git commit -m 'msg'"` (Lưu ý cẩn thận việc thoát nháy kép `"` bên trong).
