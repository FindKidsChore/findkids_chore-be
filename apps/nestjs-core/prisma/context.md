# DATABASE CONTEXT (PRISMA SCHEMA)

## 1. Mô tả Module

Thư mục này chứa cấu trúc cơ sở dữ liệu (Database Schema) cốt lõi của toàn bộ ứng dụng FindKids Chore, được định nghĩa bằng **Prisma ORM**. Database sử dụng PostgreSQL.

## 2. Kiến trúc cốt lõi (Multi-tenant Isolation)

- Hệ thống áp dụng triệt để kiến trúc **Multi-Tenant (Đa khách hàng)**, trong đó **mỗi Gia đình (`Family`) là một tenant**.
- BẤT KỲ bảng dữ liệu nào (ngoại trừ danh mục mẫu như `TaskTemplate`, `ShopItem`) cũng đều BẮT BUỘC phải tham chiếu đến `familyId` (trực tiếp hoặc gián tiếp) để đảm bảo dữ liệu của nhà này không bao giờ rò rỉ sang nhà khác.

## 3. Các Luồng Dữ Liệu Chính (Data Flows)

### A. Core & Authentication

- `Family`: Lưu thông tin hộ gia đình, chứa cấu hình và `inviteCode` để kết nạp thành viên.
- `User`: Chứa cả Phụ huynh (`PARENT`) và Trẻ em (`KID`). Trẻ em không cần tài khoản riêng (không email/password), đăng nhập thông qua mã invite của gia đình hoặc Profile Selector. Bổ sung trường `isVoiceOver` (Boolean) để lưu cài đặt đọc lồng tiếng bằng giọng nói khi bé làm việc nhà.

### B. Chore (Quản lý việc nhà)

- `AssignedChore`: Ghi nhận việc nhà mà `PARENT` giao cho `KID`. Lưu `requireProof`, `aiReview`, `aiChoreType` (mã loại việc tùy chọn), `reviewSource` (`AI`/`PARENT`) cùng `aiConfidence`, `aiDetectedLabel`, `aiModelVersion`, `aiReviewedAt` để truy vết quyết định.
- Migration `20261119090000_ai_chore_review` bổ sung các trường này. Bản ghi cũ có `aiChoreType = null` nên tiếp tục duyệt thủ công; không tự suy ra mã từ title. AI chỉ tự duyệt kết quả đạt ngưỡng, không tự từ chối.
- Migration `20261128040000_recurring_chore_scope` thêm `endDate`, `excludedDates` và index `(baseChoreId, dueDate)` cho phạm vi sửa/xóa lịch lặp. Migration được tạo trong repo nhưng cần chạy ở môi trường triển khai sau backup/kiểm tra; không thay thế bằng `db push`.
- Migration `20261128050000_task_template_ai_type` thêm `TaskTemplate.aiChoreType` nullable. Các mẫu được seed bằng `seed:chore-templates`; seed dùng upsert theo ID cố định, không xóa mẫu khác. Muốn rollback dữ liệu sau khi dùng tính năng cần phục hồi backup, vì bỏ cột sẽ mất nhãn AI của mẫu.
- Migration `20261128060000_reward_template_catalog` tạo bảng `RewardTemplate` riêng cho gợi ý đổi thưởng. Không chèn các mẫu này vào `ShopItem` để tránh tự mở bán cho trẻ; seed riêng là idempotent. Khi rollback, sao lưu dữ liệu mẫu trước khi bỏ bảng.

### C. Gamification (Hệ thống phần thưởng)

- **Star Balance**: Bé làm việc nhà nhận được Sao (`starBalance`) lưu trực tiếp trong bảng `User`.
- `Transaction`: Bảng Sổ cái (Ledger) ghi nhật ký mọi giao dịch biến động Sao (Earn, Spend, Penalty, Transfer). Dùng để đối soát và chống gian lận.
- `ShopItem` & `Inventory`: Cửa hàng các vật phẩm có thể đổi bằng Sao. Bé mua thành công thì ghi vào `Inventory`.
- `Achievement`: Bảng ghi nhận huy hiệu/thành tích của bé (Ví dụ: Chăm chỉ 7 ngày liên tục).

### D. Analytics & AI Insights

- `Insight`: Lưu trữ lịch sử nhận xét tự động từ AI (khen ngợi, cảnh báo, gợi ý) đối với thái độ làm việc nhà của trẻ (`User`). Bảng này liên kết với `familyId` và `childId`.

## 4. Những lưu ý kỹ thuật (Gotchas/Security)

1. **Lệnh Migration**:
   - Không được dùng `prisma migrate dev` nếu có cảnh báo dữ liệu (trên môi trường non-interactive).
   - Dùng migration có version cho thay đổi schema cần chia sẻ; không dùng `db push` thay cho migration của tính năng này. Chạy `prisma migrate deploy` ở môi trường triển khai sau khi kiểm tra kế hoạch dữ liệu/backup.
   - Bất cứ khi nào đổi file `schema.prisma` (VD: thêm trường `lastLocation`), **BẮT BUỘC** phải chạy lệnh `npx prisma generate` và Restart TypeScript Server trên IDE để tránh lỗi Type Definition (Ví dụ lỗi: `Object literal may only specify known properties, and 'lastLocation' does not exist in type UserUpdateInput`).
2. **ACID Transactions**:
   - Khi cộng/trừ Sao cho bé, LUÔN LUÔN phải dùng Prisma Transaction (`$transaction`) bọc lại cả thao tác update `User.starBalance` và `Transaction.create`. Không bao giờ ghi dữ liệu một cách rời rạc.
3. **Cascading**:
   - Khai báo `onDelete: Cascade` cẩn thận để khi xóa `Family`, toàn bộ dữ liệu của gia đình đó (User, Chore, Transaction) bay màu sạch sẽ, không để lại rác (Orphan data).

## 5. Tình trạng (TODOs)

- **ĐÃ XONG**: Lập lịch Cronjob tự động xử lý thuộc tính `repeatSchedule` sinh ra AssignedChore hằng ngày (ChoreCronService trên nestjs-worker).
- **ĐÃ XONG**: Hệ thống Mua vật phẩm thật (`REAL_REWARD`) lưu vết trạng thái nhận thưởng (Chờ Bố Mẹ duyệt) thông qua API `consumeReward`.
