# Kế hoạch Thiết kế API: Gamification & Rewards Engine

Tài liệu này mô tả các APIs xử lý logic Game hóa (cấp độ, điểm danh, huy hiệu) và hệ thống Cửa hàng phần thưởng (đổi quà, trang bị Avatar).

## 1. Gamification Engine APIs (Hệ thống Game hóa)

### 1.1. Điểm danh hằng ngày (Daily Check-in) & Điểm danh bù (Retroactive)

- **Endpoint:** `POST /api/v1/gamification/checkin`
- **Authorization:** Bearer Token (Kid)
- **Request Body:**
  ```json
  {
    "date": "YYYY-MM-DD",
    "isRetroactive": "boolean (true nếu dùng vé bù)"
  }
  ```
- **Response (200 OK):**
  ```json
  {
    "success": true,
    "awardedStars": 5,
    "currentStreak": 3,
    "retroTicketsRemaining": 2
  }
  ```

### 1.2. Kiểm tra & Kích hoạt Thăng cấp (Level Up Trigger)

API nội bộ hoặc được gọi sau mỗi lần nhận sao để kiểm tra điều kiện thăng cấp (Tổng Sao + Active Days).

- **Endpoint:** `POST /api/v1/gamification/check-level`
- **Request Body:** `{"childId": "uuid"}`
- **Response (200 OK):**
  ```json
  {
    "leveledUp": true,
    "newLevel": 4,
    "title": "Dũng sĩ gọn gàng",
    "unlockedPerks": ["Khung Vàng", "Giảm giá 5%"]
  }
  ```

### 1.3. Lấy danh sách Huy hiệu (Badges)

Lấy danh sách huy hiệu đã mở khóa và chưa mở khóa của Trẻ hoặc Phụ huynh.

- **Endpoint:** `GET /api/v1/gamification/badges`
- **Query Params:** `?targetType=KID | PARENT | COOP&targetId=uuid`
- **Response (200 OK):**
  ```json
  [
    {
      "badgeId": "string",
      "name": "Ngọn Lửa Nhỏ",
      "iconUrl": "string",
      "isUnlocked": true,
      "unlockedAt": "datetime"
    }
  ]
  ```

### 1.4. Lấy lộ trình Danh hiệu (Titles Roadmap)

Trả về danh sách tất cả 10 Cấp độ (Levels) kèm theo tên Danh hiệu và đặc quyền của từng cấp để Mobile App hiển thị thanh tiến trình (Roadmap) tạo động lực cho bé.

- **Endpoint:** `GET /api/v1/gamification/titles`
- **Response (200 OK):**
  ```json
  [
    {
      "level": 1,
      "title": "Người mới bắt đầu",
      "requiredStars": 50,
      "requiredActiveDays": 1,
      "perksDescription": "Khung Avatar Mầm Non"
    },
    {
      "level": 2,
      "title": "Tập sự việc nhà",
      "requiredStars": 250,
      "requiredActiveDays": 3,
      "perksDescription": "Khung Đồng, Buff Siêu Tốc (+10% Sao)"
    },
    {
      "level": 3,
      "title": "Trợ thủ đắc lực",
      "requiredStars": 700,
      "requiredActiveDays": 7,
      "perksDescription": "Khung Avatar Bạc"
    },
    {
      "level": 4,
      "title": "Dũng sĩ gọn gàng",
      "requiredStars": 1500,
      "requiredActiveDays": 21,
      "perksDescription": "Khung Vàng, Giảm giá Cửa hàng 5%"
    },
    {
      "level": 5,
      "title": "Ngôi sao nhỏ",
      "requiredStars": 2750,
      "requiredActiveDays": 35,
      "perksDescription": "Tên phát sáng (Glowing Name)"
    },
    {
      "level": 6,
      "title": "Chiến binh chăm chỉ",
      "requiredStars": 4550,
      "requiredActiveDays": 65,
      "perksDescription": "Mở khóa Phụ kiện, Buff May Mắn (5% x2 Sao)"
    },
    {
      "level": 7,
      "title": "Quản gia nhí",
      "requiredStars": 7000,
      "requiredActiveDays": 90,
      "perksDescription": "Avatar Động (Animated Avatar)"
    },
    {
      "level": 8,
      "title": "Chuyên gia ngăn nắp",
      "requiredStars": 10200,
      "requiredActiveDays": 120,
      "perksDescription": "Nhạc nền riêng, Buff Đầu Tư (Lãi 2%/tuần)"
    },
    {
      "level": 9,
      "title": "Bậc thầy tự giác",
      "requiredStars": 14250,
      "requiredActiveDays": 150,
      "perksDescription": "Vương miện hiển thị cạnh tên"
    },
    {
      "level": 10,
      "title": "Siêu nhân việc nhà",
      "requiredStars": 19250,
      "requiredActiveDays": 180,
      "perksDescription": "Viền Lửa, Buff Hào Quang (Rương Bí Ẩn)"
    }
  ]
  ```

## 2. Rewards & Store APIs (Cửa hàng Phần thưởng)

### 2.1. Quản lý Quà tặng Thực tế (Parent Configures Real Rewards)

- **Endpoint:** `POST /api/v1/rewards/real-items`
- **Authorization:** Bearer Token (Parent)
- **Request Body:**
  ```json
  {
    "name": "Đi công viên",
    "cost": 150,
    "imageUrl": "string"
  }
  ```
- **Response (201 Created):** `{"itemId": "uuid", "success": true}`

### 2.2. Lấy danh sách Cửa hàng (Store Catalog)

Bao gồm cả Quà thực tế của bố mẹ và Phụ kiện Avatar của hệ thống.

- **Endpoint:** `GET /api/v1/rewards/store`
- **Query Params:** `?type=REAL | AVATAR`
- **Response (200 OK):**
  ```json
  [
    {
      "itemId": "uuid",
      "type": "AVATAR",
      "category": "HAT",
      "name": "Mũ Đầu Bếp",
      "cost": 100,
      "buffDescription": "+2 Sao cho việc Bếp núc"
    }
  ]
  ```

### 2.3. Đổi quà (Redeem Item)

- **Endpoint:** `POST /api/v1/rewards/redeem`
- **Authorization:** Bearer Token (Kid)
- **Request Body:** `{"itemId": "uuid"}`
- **Response (200 OK):**
  ```json
  {
    "success": true,
    "remainingStars": 250,
    "inventoryId": "uuid"
  }
  ```

### 2.4. Phê duyệt & Trao quà (Mark Reward as Given)

Phụ huynh xác nhận đã mua/trao quà thực tế cho bé.

- **Endpoint:** `POST /api/v1/rewards/deliver`
- **Authorization:** Bearer Token (Parent)
- **Request Body:** `{"inventoryId": "uuid"}`
- **Response (200 OK):** `{"success": true}`

## 3. Avatar Dressing Room APIs (Phòng thay đồ)

### 3.1. Lấy trạng thái Avatar hiện tại (Equipped Slots)

- **Endpoint:** `GET /api/v1/avatar/equipped`
- **Authorization:** Bearer Token (Kid/Parent)
- **Response (200 OK):**
  ```json
  {
    "baseCharacter": "JELLY_MONSTER",
    "slots": {
      "head": "itemId_or_null",
      "face": "itemId_or_null",
      "body": "itemId_or_null",
      "back": "itemId_or_null",
      "aura": "itemId_or_null"
    }
  }
  ```

### 3.2. Thay đổi Trang phục (Equip Items)

- **Endpoint:** `PUT /api/v1/avatar/equip`
- **Authorization:** Bearer Token (Kid)
- **Request Body:**
  ```json
  {
    "slot": "HEAD | FACE | BODY | BACK | AURA",
    "itemId": "uuid"
  }
  ```
- **Response (200 OK):** `{"success": true}`
