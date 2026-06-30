# Kế hoạch Thiết kế Database: PostgreSQL (Prisma ORM)

Tài liệu này định nghĩa cấu trúc chi tiết của các bảng (Tables) trong cơ sở dữ liệu **PostgreSQL** thông qua `schema.prisma`. Đây là trái tim của hệ thống lưu trữ các dữ liệu mang tính sống còn như Tài khoản, Công việc và Tiền tệ (Ledger).

## 1. Cấu hình Prisma

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}
```

## 2. Các Model Quản lý Gia đình & Người dùng (Core)

```prisma
enum Role {
  PARENT
  KID
}

model Family {
  id         String   @id @default(uuid())
  name       String   // VD: "Nhà của Cam"
  inviteCode String   @unique // Mã 6 số để mời thành viên
  settings   Json?    // Cấu hình gia đình (StartOfWeek, Theme, Language)
  createdAt  DateTime @default(now())
  updatedAt  DateTime @updatedAt

  // Quan hệ (Relations)
  users          User[]
  assignedChores AssignedChore[]
  transactions   Transaction[]
}

model User {
  id        String   @id @default(uuid())
  familyId  String
  family    Family   @relation(fields: [familyId], references: [id])

  role      Role
  name      String
  email     String?  @unique // Chỉ dùng cho Parent nếu đăng nhập qua Google/Apple
  password  String?  // Có thể rỗng nếu login qua Social hoặc là KID
  avatarUrl String?  // Link ảnh hoặc link Model 3D Avatar
  pinCode   String?  // Mã PIN (chỉ dùng cho Parent)

  // Các trường Gamification (Dành riêng cho KID)
  starBalance      Int @default(0) // Số sao hiện có trong ví
  totalStarsEarned Int @default(0) // Tổng sao tích lũy từ đầu (để tính Level)
  level            Int @default(1) // Cấp độ hiện tại (1 - 10)
  activeDays       Int @default(0) // Tổng số ngày có hoạt động (Điều kiện lên cấp)
  currentStreak    Int @default(0) // Chuỗi ngày làm việc liên tiếp
  retroTickets     Int @default(0) // Số vé điểm danh bù còn lại trong tuần

  lastActiveAt  DateTime? // Dùng để tính chuỗi và reset vé bù
  deviceTokens  String[]  // Array lưu token để push notification

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  // Quan hệ (Relations)
  choresAsKid    AssignedChore[] @relation("KidChores")
  choresAsParent AssignedChore[] @relation("ParentChores")
  inventory      Inventory[]
  achievements   Achievement[]
  transactions   Transaction[]
}

enum TransactionType {
  EARN
  SPEND
  PENALTY
  TRANSFER
}

model Transaction {
  id          String   @id @default(uuid())
  familyId    String
  family      Family   @relation(fields: [familyId], references: [id])
  userId      String
  user        User     @relation(fields: [userId], references: [id])

  type        TransactionType
  amount      Int      // Số lượng sao (+ hoặc -)
  description String?  // VD: "Hoán thành rửa bát", "Đổi quà"
  referenceId String?  // Có thể là choreId, itemId

  createdAt   DateTime @default(now())
}
```

## 3. Các Model Quản lý Công việc (Chores)

```prisma
enum ChoreStatus {
  PENDING
  WAITING_APPROVAL
  APPROVED
  REJECTED
}

enum TimeOfDay {
  MORNING
  AFTERNOON
  EVENING
  ANYTIME
}

// Thư viện mẫu việc nhà (Preset)
model TaskTemplate {
  id               String   @id @default(uuid())
  title            String
  icon             String
  recommendedStars Int      // Số sao khuyến nghị (chống lạm phát)
  category         String?  // VD: "Vệ sinh", "Học tập"

  createdAt        DateTime @default(now())
}

// Việc nhà thực tế được giao
model AssignedChore {
  id       String @id @default(uuid())
  familyId String
  family   Family @relation(fields: [familyId], references: [id])

  kidId    String
  kid      User   @relation("KidChores", fields: [kidId], references: [id])
  parentId String
  parent   User   @relation("ParentChores", fields: [parentId], references: [id])

  title          String
  starsReward    Int         // Giới hạn max 100 sao tại Application Level
  status         ChoreStatus @default(PENDING)
  timeOfDay      TimeOfDay   @default(ANYTIME)
  alarmTime      String?     // Định dạng "HH:mm"
  streakTarget   Int         @default(7)
  parentFeedback String?     // Nhận xét khi duyệt/từ chối
  dueDate        DateTime
  proofImageUrl  String?     // URL ảnh minh chứng bé tải lên
  repeatSchedule Json?       // VD: ["MON", "WED"]

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
}
```

## 4. Các Model Gamification & Cửa hàng (Rewards)

```prisma
enum ItemType {
  REAL_REWARD
  AVATAR_HEAD
  AVATAR_FACE
  AVATAR_BODY
  AVATAR_BACK
  AVATAR_AURA
}

// Danh mục vật phẩm (Bán trong cửa hàng)
model ShopItem {
  id          String   @id @default(uuid())
  name        String
  type        ItemType
  priceStars  Int      // Nếu = 0, item này không bán (Hàng VIP thưởng Level)
  unlockLevel Int      @default(1) // Yêu cầu cấp độ
  buffEffect  Json?    // Cấu trúc: { type: "speed_boost", value: 10 }
  imageUrl    String?

  inventory   Inventory[]
}

// Kho đồ của bé
model Inventory {
  id         String   @id @default(uuid())
  userId     String
  user       User     @relation(fields: [userId], references: [id])

  itemId     String
  item       ShopItem @relation(fields: [itemId], references: [id])

  isEquipped Boolean  @default(false) // Chỉ có thể trang bị 1 item cho mỗi ItemType (Slot)

  createdAt  DateTime @default(now())
}

// Danh hiệu & Huy hiệu đã đạt được
model Achievement {
  id         String   @id @default(uuid())
  userId     String
  user       User     @relation(fields: [userId], references: [id])

  badgeType  String   // Định danh huy hiệu (VD: "streak_7_days")
  unlockedAt DateTime @default(now())
}
```

---

_Lưu ý: Để đảm bảo bảo mật và kiến trúc đa khách hàng (Multi-tenant), khi query dữ liệu thông qua Prisma, luôn bắt buộc truyền kèm `where: { familyId: currentUser.familyId }` (Ngoại trừ bảng `TaskTemplate` dùng chung)._
