# Kế hoạch Thiết kế API: Các tính năng Bổ sung (Misc Features)

Tài liệu này chứa các APIs cho các tính năng hệ thống còn lại bao gồm: Upload file, Cài đặt ứng dụng, và các tính năng Game hóa đặc quyền cấp cao (Tặng sao, Mở rương).

## 1. File Upload API (Tải file lên Cloud)

API duy nhất phục vụ tải file hình ảnh lên Cloud (AWS S3 hoặc Cloudinary) để sử dụng cho: Avatar, Ảnh minh chứng làm việc nhà, Ảnh phần thưởng, Ảnh bảng tin.

- **Endpoint:** `POST /api/v1/uploads/image`
- **Authorization:** Bearer Token
- **Request (multipart/form-data):**
  - `file`: Hình ảnh (jpeg, png, webp, max 5MB).
  - `folder`: "avatar" | "chore_proof" | "rewards" | "feed"
- **Response (200 OK):**
  ```json
  {
    "success": true,
    "imageUrl": "https://url-toi-file-tren-cloud.com/image.jpg"
  }
  ```

## 2. Settings API (Cài đặt ứng dụng & Gia đình)

Quản lý các cấu hình tùy biến do Phụ huynh thiết lập.

- **Endpoint:** `PUT /api/v1/family/settings`
- **Authorization:** Bearer Token (Parent)
- **Request Body:**
  ```json
  {
    "startOfWeek": "MONDAY | SUNDAY",
    "theme": "LIGHT | DARK | SYSTEM",
    "language": "vi | en",
    "notificationsEnabled": "boolean"
  }
  ```
- **Response (200 OK):** `{"success": true}`

## 3. High-Level Perks APIs (Đặc quyền Cấp 10)

### 3.1. Chuyển tặng Sao (Transfer Stars)

Đặc quyền dành cho trẻ đạt Cấp 10 (Siêu nhân việc nhà) có thể chuyển sao của mình cho anh chị em trong nhà.

- **Endpoint:** `POST /api/v1/gamification/transfer-stars`
- **Authorization:** Bearer Token (Kid)
- **Request Body:**
  ```json
  {
    "receiverId": "uuid (ID của anh/chị/em)",
    "amount": "number (số sao muốn chuyển)"
  }
  ```
- **Validation:**
  - Trẻ thực hiện chuyển phải đạt `level >= 10`.
  - Số dư (starBalance) phải đủ.
- **Response (200 OK):**
  ```json
  {
    "success": true,
    "remainingBalance": 100
  }
  ```

### 3.2. Mở Rương Bí Ẩn (Mystery Box)

Rương phần thưởng rớt ngẫu nhiên mỗi tuần, cung cấp vật phẩm ảo cực hiếm (chỉ dành cho Cấp 10).

- **Endpoint:** `POST /api/v1/gamification/mystery-box/open`
- **Authorization:** Bearer Token (Kid)
- **Validation:** Hệ thống tự kiểm tra trẻ có đủ điều kiện và có rương khả dụng trong tuần không.
- **Response (200 OK):**
  ```json
  {
    "success": true,
    "rewardItem": {
      "itemId": "uuid",
      "name": "Bụi Tiên Phát Sáng",
      "type": "AVATAR_AURA",
      "imageUrl": "string"
    }
  }
  ```
