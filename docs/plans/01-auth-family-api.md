# Kế hoạch Thiết kế API: Authentication & Family Management

Tài liệu này mô tả chi tiết các APIs liên quan đến quá trình xác thực (Authentication) và quản lý gia đình (Family Management) dựa trên thiết kế `DESIGN.md`.

## 1. Authentication APIs (Xác thực người dùng)

### 1.1. Đăng nhập / Đăng ký cho Phụ huynh (Parent Auth)

Phụ huynh sử dụng Social Login (Google, Apple) để đăng nhập hoặc tạo tài khoản mới.

- **Endpoint:** `POST /api/v1/auth/parent/social-login`
- **Description:** Xác thực token từ Provider (Google/Apple) và trả về Access Token. Tự động tạo Family Space nếu người dùng mới.
- **Request Body:**
  ```json
  {
    "provider": "GOOGLE | APPLE",
    "token": "string (ID token từ provider)",
    "deviceToken": "string (để nhận Push Notification, optional)"
  }
  ```
- **Response (200 OK):**
  ```json
  {
    "accessToken": "string",
    "refreshToken": "string",
    "user": {
      "id": "uuid",
      "email": "string",
      "fullName": "string",
      "role": "PARENT",
      "familyId": "uuid",
      "isNewUser": "boolean"
    }
  }
  ```

### 1.2. Tạo Mã Mời Tham Gia Gia Đình (Cho Trẻ Em)

Phụ huynh tạo mã gồm 6 chữ số để mời bé tham gia.

- **Endpoint:** `POST /api/v1/auth/invite-code`
- **Authorization:** Bearer Token (Parent)
- **Request Body:**
  ```json
  {
    "childName": "string"
  }
  ```
- **Response (201 Created):**
  ```json
  {
    "inviteCode": "636799",
    "expiresAt": "datetime",
    "childId": "uuid"
  }
  ```

### 1.3. Tạo Mã Mời (Cho Phụ Huynh Khác)

Phụ huynh tạo mã để mời vợ/chồng tham gia chung vào Family Space.

- **Endpoint:** `POST /api/v1/auth/parent/invite-code`
- **Authorization:** Bearer Token (Parent)
- **Response (201 Created):**
  ```json
  {
    "inviteCode": "string (6 số)",
    "expiresAt": "datetime"
  }
  ```

### 1.4. Phụ Huynh Tham Gia Bằng Mã

Dành cho bố/mẹ mới đăng nhập lần đầu và muốn join vào Family Space đã có sẵn bằng mã mời của người kia.

- **Endpoint:** `POST /api/v1/auth/parent/join`
- **Authorization:** Bearer Token (Parent)
- **Request Body:**
  ```json
  {
    "inviteCode": "string (6 số)"
  }
  ```
- **Response (200 OK):**
  ```json
  {
    "success": true,
    "familyId": "uuid"
  }
  ```

### 1.5. Đăng nhập cho Bé (Kids Login via Code)

Bé nhập mã 6 số để tham gia gia đình.

- **Endpoint:** `POST /api/v1/auth/kid/join`
- **Request Body:**
  ```json
  {
    "inviteCode": "string (6 số)",
    "deviceToken": "string (optional)"
  }
  ```
- **Response (200 OK):**
  ```json
  {
    "accessToken": "string",
    "refreshToken": "string",
    "user": {
      "id": "uuid",
      "fullName": "string",
      "role": "KID",
      "familyId": "uuid"
    }
  }
  ```

### 1.6. Thiết lập & Xác thực Mã PIN Phụ huynh (Parent PIN)

Ngăn trẻ em tự ý truy cập giao diện phụ huynh.

- **Endpoint 1 (Set PIN):** `POST /api/v1/auth/parent/pin`
- **Endpoint 2 (Verify PIN):** `POST /api/v1/auth/parent/verify-pin`
- **Request Body:**
  ```json
  {
    "pin": "string (4 số)"
  }
  ```
- **Response (200 OK):** `{"success": true}`

### 1.7. Lấy thông tin cá nhân (Profile) & Sliding Session

Lấy thông tin User hiện tại đang đăng nhập. Đồng thời áp dụng cơ chế **Sliding Session** (tương tự Facebook).

- **Cơ chế Sliding Session:** Token có vòng đời 7 ngày. Nếu token hiện tại sắp hết hạn (còn dưới 24h), hệ thống sẽ tự động sinh Access Token mới và gắn vào header `x-token` của Response. Frontend có trách nhiệm kiểm tra header này và lưu đè lên Token cũ.
- **Endpoint:** `GET /api/v1/auth/me`
- **Authorization:** Bearer Token
- **Response Headers:** `x-token: "string (new access token nếu có)"`
- **Response (200 OK):**
  ```json
  {
    "id": "uuid",
    "email": "string",
    "fullName": "string",
    "role": "PARENT | KID",
    "familyId": "uuid"
  }
  ```

## 2. Family Management APIs (Quản lý Gia đình)

### 2.1. Lấy thông tin Family Space

Lấy danh sách các thành viên trong gia đình (Phụ huynh và Trẻ).

- **Endpoint:** `GET /api/v1/family`
- **Authorization:** Bearer Token (Parent/Kid)
- **Response (200 OK):**
  ```json
  {
    "familyId": "uuid",
    "familyName": "string",
    "members": [
      {
        "id": "uuid",
        "fullName": "string",
        "role": "PARENT | KID",
        "avatarUrl": "string",
        "level": "number (nếu là KID)",
        "totalStars": "number (nếu là KID)"
      }
    ]
  }
  ```

### 2.2. Chỉnh sửa hồ sơ Trẻ em

Phụ huynh hoặc Trẻ em cập nhật thông tin cá nhân.

- **Endpoint:** `PUT /api/v1/family/members/:childId`
- **Authorization:** Bearer Token (Parent)
- **Request Body:**
  ```json
  {
    "fullName": "string (optional)",
    "birthDate": "date (optional)"
  }
  ```
- **Response (200 OK):** `{"success": true}`

### 2.3. Xóa / Vô hiệu hóa Trẻ em

- **Endpoint:** `DELETE /api/v1/family/members/:childId`
- **Authorization:** Bearer Token (Parent)
- **Response (200 OK):** `{"success": true}`
