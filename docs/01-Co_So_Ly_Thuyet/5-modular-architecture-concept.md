# KIẾN TRÚC MODULAR VÀ DEPENDENCY INJECTION TRONG NESTJS

## 1. Bài toán: Rác Code và Mớ bòng bong (Spaghetti Code)

Trong các dự án Backend thông thường, mọi người hay vứt chung tất cả các file xử lý logic, kết nối Database, gửi Email vào một thư mục to.
Khi dự án phình to ra:

- **Circular Dependency (Phụ thuộc vòng):** Module A gọi Module B, Module B lại gọi ngược Module A làm Server bị crash không khởi động được.
- **Hiệu ứng Domino:** Chỉ cần sửa một đoạn code kết nối Database ở chỗ này, hàng chục tính năng khác ở chỗ kia đồng loạt báo lỗi. Xóa một tính năng cũ đi thì sập luôn cả hệ thống.

## 2. Giải pháp: Kiến trúc Modular của NestJS

Dự án FindKids Chore được chia theo cấu trúc **Module hóa (Modular Architecture)** cực kỳ chặt chẽ. Mã nguồn được chia thành 2 thế giới tách biệt hoàn toàn:

### A. Nhóm Tính năng độc lập (Feature Modules)

- Gồm `AuthModule`, `FamilyModule`, `ChoreModule`, `ShopModule`...
- **Luật thép:** Các module này **Tuyệt đối không được phép import lẫn nhau**. Việc nhà (Chore) không được dính líu đến Cửa hàng (Shop).
- Nhờ vậy, nếu sau này muốn gỡ bỏ chức năng Cửa hàng (Shop), ta chỉ cần xóa thư mục `shop/` mà không làm ảnh hưởng đến bất kỳ dòng code nào của hệ thống. Đây gọi là sự Lỏng lẻo trong liên kết (**Loose Coupling**).

### B. Nhóm Dùng chung toàn cục (Shared Module & Global Providers)

Có những thứ mà mọi Feature Module đều cần dùng tới, ví dụ:

- `PrismaService` (để gọi Database).
- `NotificationService` (để gửi Email/Push).
- `AiService` (để gọi gRPC sang Python).

Thay vì phải copy-paste lệnh import mệt mỏi ở mọi nơi, dự án đóng gói tất cả các dịch vụ nền tảng này vào trong một `SharedModule`.
Bí mật nằm ở chỗ `SharedModule` được gắn cờ `@Global()`. Chỉ cần nhúng nó vào `AppModule` ở file gốc, lập tức các dịch vụ nền tảng này sẽ tự động tỏa ra (inject) toàn bộ dự án.

## 3. Cơ chế Tiêm phụ thuộc (Dependency Injection - DI)

DI là linh hồn của kiến trúc dự án.
Thay vì Service tự mình khởi tạo Database (`const db = new Database()`), NestJS sẽ đóng vai trò như một **Người quản gia (IoC Container)**.

Khi một `ChoreService` (Dịch vụ việc nhà) được sinh ra, nó nói với Người quản gia: _"Tôi cần một cái Prisma Database và một cái Notification Queue"_.
Người quản gia (NestJS) sẽ tự động chạy đi lấy `PrismaService` và `NotificationService` từ kho (SharedModule) mang tới và **tiêm (inject)** vào hàm khởi tạo (Constructor) của `ChoreService`.

```mermaid
graph TD
    subgraph Global Shared Resources
    Prisma[(Prisma Database)]
    Queue[(BullMQ Notifications)]
    gRPC[(AI gRPC Client)]
    end

    subgraph Feature Modules (Loose Coupling)
    Auth[Auth Module]
    Chore[Chore Module]
    Shop[Shop Module]
    end

    Prisma -.->|Inject| Auth
    Prisma -.->|Inject| Chore
    Prisma -.->|Inject| Shop

    Queue -.->|Inject| Auth
    Queue -.->|Inject| Chore

    gRPC -.->|Inject| Chore
```

## 4. Tóm tắt lợi ích để đưa vào báo cáo

- **Maintainability (Dễ bảo trì):** Sửa code ở Feature nào chỉ ảnh hưởng đúng Feature đó. Dễ dàng cho nhiều lập trình viên làm việc song song mà không dẫm chân lên code của nhau.
- **Testability (Dễ kiểm thử):** Nhờ cơ chế Tiêm phụ thuộc (DI), khi viết Unit Test, ta dễ dàng "tiêm" các dịch vụ giả (Mock Service) vào để test độc lập mà không cần phải gọi Database hay Gửi Email thật. Dự án đạt tỷ lệ Pass Unit Test 100% là nhờ kiến trúc này.
