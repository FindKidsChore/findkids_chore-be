# Shared Module Context

## 1. Vai trò và Mục đích (Overview)

`SharedModule` (`src/shared`) là một **Global Module**, đóng vai trò như một "trạm phân phối trung tâm" chứa các tài nguyên dùng chung cho toàn bộ dự án NestJS.
Mục đích cốt lõi của thư mục này là giải quyết bài toán phụ thuộc chéo (cross-dependency) giữa các Feature Modules. Thay vì các module tự import lẫn nhau hoặc import thủ công từng thành phần dùng chung, chúng ta gom tất cả vào `SharedModule` và gắn cờ `@Global()`.

## 2. Quy tắc (Rules)

- **Tiêu chuẩn "Vào Shared"**: Bất cứ thứ gì (utils, database service, logic...) có tần suất sử dụng **từ 2 lần trở lên** ở các module khác nhau thì đều được quy hoạch vào đây.
- **Độc lập tuyệt đối**: Các feature modules (`ChoreModule`, `GamificationModule`, `AuthModule`, v.v.) **TUYỆT ĐỐI KHÔNG** import các module dùng chung (như `PrismaModule`, `AiModule`, `EventsModule`) vào mảng `imports: []` của file `.module.ts` nữa. Chỉ việc nhúng Service tương ứng vào `constructor` của file `.service.ts` để xài trực tiếp.

## 3. Kiến trúc (Architecture)

Hiện tại `SharedModule` đang phân phối các thành phần sau:

### 3.1. Prisma (`src/shared/prisma`)

- Chứa `PrismaService` và `PrismaModule` để tương tác với Database.
- Được di dời từ `src/common/prisma` để hợp nhất vào mô hình Shared. Mọi module tính năng giờ đây có thể tự do gọi Database mà không cần quan tâm đến cấu hình Module.
- `CatalogBootstrapService` được đăng ký tại `AppModule`, chạy ở `onApplicationBootstrap` sau khi Prisma đã kết nối và trước khi API nhận request. Lần đầu bổ sung `TaskTemplate`/`RewardTemplate` từ hai catalog; những lần sau chỉ thêm ID còn thiếu, giữ nguyên nội dung và thời gian tạo của bản ghi đã có. Hai bảng được xử lý trong một transaction; unique ID và `skipDuplicates` bảo vệ khi nhiều instance khởi động đồng thời. Lỗi khởi tạo làm startup thất bại; schema/migrations cần được chuẩn bị trước. Hai script seed thủ công vẫn dùng upsert để cập nhật có chủ đích khi cần đồng bộ lại nội dung catalog.

### 3.2. AI & Computer Vision (`src/modules/ai`)

- Module xử lý kết nối gRPC sang Python (Machine Learning).
- Vị trí vật lý nằm ở `src/modules/ai` (để dễ kiểm soát như một module tính năng), nhưng được phân phối toàn cục thông qua `SharedModule`.

### 3.3. Events / WebSockets (`src/modules/events`)

- Module quản lý Socket.io (bắn sự kiện realtime, push notification).
- Tương tự AI, nó nằm ở `src/modules/events` nhưng được phân phối qua `SharedModule`.

### 3.4. Utilities (`src/shared/utils`)

- Nơi tập kết các hàm tiện ích (Helpers, Formatters, tính toán dùng chung, v.v.) chưa thuộc về một module cụ thể nào.

## 4. Cách sử dụng (Usage)

Chỉ cần đảm bảo `SharedModule` đã được import đúng MỘT LẦN duy nhất tại `AppModule` (`src/app.module.ts`).
Tại bất kỳ Service nào, chỉ việc Inject:

```typescript
constructor(
  private prisma: PrismaService,
  private aiService: AiService,
  private eventsGateway: EventsGateway,
) {}
```
