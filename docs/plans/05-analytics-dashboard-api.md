# Kế hoạch Thiết kế API: Analytics & Dashboards

Tài liệu này mô tả các APIs cung cấp số liệu thống kê (Năng suất, Dòng tiền) và nhận xét tự động (AI Insights) hiển thị trên Bảng điều khiển (Dashboard) của Phụ huynh.

## 1. Analytics & Metrics APIs (Số liệu Thống kê)

### 1.1. Báo cáo Năng suất & Tiến độ (Productivity & Task Completion)

Tính toán tỷ lệ hoàn thành công việc của từng trẻ theo tuần hoặc tháng.

- **Endpoint:** `GET /api/v1/analytics/productivity`
- **Query Params:** `?timeframe=WEEK | MONTH`
- **Authorization:** Bearer Token (Parent)
- **Response (200 OK):**
  ```json
  {
    "familyHappinessIndex": 85,
    "childrenStats": [
      {
        "childId": "uuid",
        "childName": "Nika",
        "completionRate": 90,
        "tasksCompleted": 18,
        "tasksMissed": 2,
        "trendPercentage": 5,
        "trendDirection": "UP"
      }
    ]
  }
  ```

### 1.2. Báo cáo Dòng tiền Sao (Cashflow / Ledger)

Theo dõi lượng Sao kiếm được và lượng Sao đã tiêu (để phụ huynh kiểm soát lạm phát).

- **Endpoint:** `GET /api/v1/analytics/cashflow`
- **Query Params:** `?timeframe=WEEK | MONTH`
- **Response (200 OK):**
  ```json
  {
    "totalStarsEarned": 1200,
    "totalStarsSpent": 850,
    "netStars": 350,
    "topSpenders": [
      {
        "childId": "uuid",
        "childName": "Mark",
        "spent": 500
      }
    ],
    "chartData": [{ "date": "YYYY-MM-DD", "earned": 50, "spent": 100 }]
  }
  ```

## 2. AI Insights APIs (Phân tích Xu hướng)

### 2.1. Lấy Nhận xét Tự động (Automated Insights)

Trả về các nhận xét sinh ra tự động dựa trên thói quen làm việc nhà của bé.

- **Endpoint:** `GET /api/v1/analytics/insights`
- **Authorization:** Bearer Token (Parent)
- **Response (200 OK):**
  ```json
  [
    {
      "insightId": "uuid",
      "childId": "uuid",
      "type": "WARNING | PRAISE | SUGGESTION",
      "message": "Bé thường xuyên bỏ qua Nhiệm vụ Rửa Bát, mẹ hãy thử tăng mức thưởng Sao lên nhé!",
      "relatedChoreId": "uuid_or_null",
      "createdAt": "datetime"
    },
    {
      "insightId": "uuid",
      "childId": "uuid",
      "type": "PRAISE",
      "message": "Bé Mark làm việc xuất sắc vào buổi sáng (Tỷ lệ 100%)",
      "createdAt": "datetime"
    }
  ]
  ```
