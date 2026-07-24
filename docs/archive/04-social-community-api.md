# Kế hoạch Thiết kế API: Social Feed, Chat & Parent Community

Tài liệu này mô tả các APIs phục vụ cho tương tác mạng xã hội nội bộ gia đình (Locket-style, Chat) và diễn đàn cộng đồng cho các phụ huynh (Threads-style).

## 1. Family Social Feed APIs (Bảng tin Gia đình)

### 1.1. Lấy danh sách bài đăng Bảng tin (Feed)

Lấy các ảnh chụp hoàn thành việc nhà hoặc các sự kiện lên cấp, đạt huy hiệu của các thành viên.

- **Endpoint:** `GET /api/v1/social/feed`
- **Query Params:** `?limit=20&cursor=string`
- **Authorization:** Bearer Token (Parent/Kid)
- **Response (200 OK):**
  ```json
  {
    "posts": [
      {
        "postId": "uuid",
        "authorId": "uuid",
        "authorName": "string",
        "postType": "CHORE_EVIDENCE | ACHIEVEMENT_BRAG",
        "imageUrl": "string",
        "content": "string (Ví dụ: 'Alex vừa nhận huy hiệu Anh hùng!')",
        "createdAt": "datetime",
        "reactionCounts": {
          "HEART": 5,
          "FIRE": 2,
          "STAR": 1
        }
      }
    ],
    "nextCursor": "string"
  }
  ```

### 1.2. Thả Cảm xúc (Reactions)

Hỗ trợ thả liên tục nhiều icon cảm xúc (❤️, 🔥, 🌟).

- **Endpoint:** `POST /api/v1/social/feed/:postId/react`
- **Request Body:**
  ```json
  {
    "reactionType": "HEART | FIRE | CLAP | STAR",
    "count": "number (số lượng thả trong 1 batch)"
  }
  ```
- **Response (200 OK):** `{"success": true}`

### 1.3. Khoe Thành tích (Brag to Feed)

Đẩy một Huy hiệu hoặc Vật phẩm vừa đạt được lên Bảng tin.

- **Endpoint:** `POST /api/v1/social/brag`
- **Request Body:**
  ```json
  {
    "bragType": "BADGE | ITEM | LEVEL",
    "referenceId": "string (badgeId hoặc itemId)"
  }
  ```
- **Response (201 Created):** `{"postId": "uuid", "success": true}`

## 2. Family Group Chat APIs (Phòng Chat Gia đình)

### 2.1. Gửi tin nhắn vào Group Chat

Hỗ trợ text, voice message và stickers.

- **Endpoint:** `POST /api/v1/chat/messages`
- **Request Body:**
  ```json
  {
    "messageType": "TEXT | VOICE | STICKER | BRAG_CARD",
    "content": "string (Text hoặc URL audio/sticker)",
    "metadata": "object (Chi tiết của Brag Card nếu có)"
  }
  ```
- **Response (201 Created):** `{"messageId": "uuid", "success": true}`

### 2.2. Lấy lịch sử tin nhắn

- **Endpoint:** `GET /api/v1/chat/messages`
- **Query Params:** `?limit=50&before=datetime`
- **Response (200 OK):**
  ```json
  [
    {
      "messageId": "uuid",
      "senderId": "uuid",
      "senderName": "string",
      "messageType": "TEXT",
      "content": "Tuyệt vời quá!",
      "createdAt": "datetime"
    }
  ]
  ```

## 3. Parent Community APIs (Mạng xã hội Phụ huynh)

### 3.1. Tạo bài viết chia sẻ kinh nghiệm (Post)

- **Endpoint:** `POST /api/v1/community/posts`
- **Authorization:** Bearer Token (Parent)
- **Request Body:**
  ```json
  {
    "content": "string",
    "mediaUrls": ["string"],
    "hashtags": ["KinhNghiemDayCon", "GiaoViecNha"]
  }
  ```
- **Response (201 Created):** `{"postId": "uuid", "success": true}`

### 3.2. Lấy danh sách Bài viết Cộng đồng (Timeline)

- **Endpoint:** `GET /api/v1/community/posts`
- **Query Params:** `?hashtag=string&limit=20&cursor=string`
- **Response (200 OK):**
  ```json
  {
    "posts": [
      {
        "postId": "uuid",
        "authorName": "string",
        "content": "Hôm nay mình thử thưởng thời gian chơi game và rất hiệu quả!",
        "hashtags": ["KinhNghiemDayCon"],
        "likes": 12,
        "comments": 3,
        "createdAt": "datetime"
      }
    ],
    "nextCursor": "string"
  }
  ```

### 3.3. Tương tác với bài viết (Like, Comment, Repost)

- **Like:** `POST /api/v1/community/posts/:postId/like`
- **Comment:** `POST /api/v1/community/posts/:postId/comments`
  - Body: `{"content": "string"}`
- **Repost:** `POST /api/v1/community/posts/:postId/repost`
