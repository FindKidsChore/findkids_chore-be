# Kế hoạch Thiết kế API: Chore Management & Approval

Tài liệu này mô tả chi tiết các APIs để quản lý việc nhà (Chores) và luồng phê duyệt từ Phụ huynh, tuân thủ giới hạn 100 sao và chuỗi nhiệm vụ.

## 1. Chore Management APIs (Quản lý việc nhà)

### 1.1. Lấy danh sách thư viện việc nhà mẫu (Presets)

- **Endpoint:** `GET /api/v1/chores/presets`
- **Authorization:** Bearer Token (Parent)
- **Response (200 OK):**
  ```json
  [
    {
      "presetId": "uuid",
      "title": "Rửa chén bát",
      "iconUrl": "string",
      "recommendedStars": 20,
      "category": "HYGIENE"
    }
  ]
  ```

### 1.2. Tạo việc nhà mới (Create Chore)

- **Endpoint:** `POST /api/v1/chores`
- **Authorization:** Bearer Token (Parent)
- **Request Body:**
  ```json
  {
    "title": "string",
    "iconUrl": "string (optional)",
    "stars": "number (Max: 100)",
    "assignees": ["uuid (childId)"],
    "dueDate": "date",
    "timeOfDay": "MORNING | AFTERNOON | EVENING",
    "alarmTime": "string (VD: '20:00', optional)",
    "isRecurring": "boolean",
    "recurringDays": ["MONDAY", "WEDNESDAY"],
    "streakTarget": "number (mặc định: 7)"
  }
  ```
- **Validation:** Nếu `stars` > 100, trả về lỗi 400 Bad Request.
- **Response (201 Created):** `{"choreId": "uuid", "success": true}`

### 1.3. Lấy danh sách việc nhà của Trẻ

- **Endpoint:** `GET /api/v1/chores`
- **Query Params:** `?childId=uuid&date=YYYY-MM-DD`
- **Authorization:** Bearer Token (Parent/Kid)
- **Response (200 OK):**
  ```json
  [
    {
      "choreId": "uuid",
      "title": "string",
      "stars": 20,
      "status": "PENDING | WAITING_APPROVAL | APPROVED | REJECTED",
      "timeOfDay": "MORNING",
      "streakProgress": {
        "current": 3,
        "target": 7
      }
    }
  ]
  ```

## 2. Chore Execution APIs (Thực hiện việc nhà - App Trẻ)

### 2.1. Đánh dấu hoàn thành việc nhà (Nộp bằng chứng)

Trẻ nhấn hoàn thành và tải ảnh minh chứng (nếu có).

- **Endpoint:** `POST /api/v1/chores/:choreId/complete`
- **Authorization:** Bearer Token (Kid)
- **Request (multipart/form-data):**
  - `file`: Hình ảnh bằng chứng.
- **Response (200 OK):** Chuyển trạng thái sang `WAITING_APPROVAL`.
  ```json
  {
    "success": true,
    "status": "WAITING_APPROVAL",
    "evidenceUrl": "string"
  }
  ```

## 3. Approval APIs (Phê duyệt việc nhà - App Phụ huynh)

### 3.1. Lấy danh sách Hàng đợi Phê duyệt (Approval Queue)

- **Endpoint:** `GET /api/v1/chores/approvals`
- **Authorization:** Bearer Token (Parent)
- **Response (200 OK):**
  ```json
  [
    {
      "choreId": "uuid",
      "title": "string",
      "childName": "string",
      "evidenceUrl": "string",
      "completedAt": "datetime",
      "aiConfidence": "number (0-100)"
    }
  ]
  ```

### 3.2. Xử lý Phê duyệt (Duyệt / Từ chối / Thưởng một phần)

- **Endpoint:** `POST /api/v1/chores/:choreId/approve`
- **Authorization:** Bearer Token (Parent)
- **Request Body:**
  ```json
  {
    "action": "APPROVE | REJECT | PARTIAL",
    "partialStars": "number (Chỉ dùng khi action=PARTIAL)",
    "feedback": "string (Lý do từ chối hoặc khen ngợi)"
  }
  ```
- **Response (200 OK):**
  ```json
  {
    "success": true,
    "awardedStars": 20,
    "streakBonusApplied": "boolean (true nếu đạt ngày cuối chuỗi)"
  }
  ```
