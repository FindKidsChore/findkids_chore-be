# SƠ ĐỒ THỰC THỂ KẾT HỢP (DATABASE ERD)

*(Tài liệu này vô cùng quan trọng khi viết Chương: Thiết kế Cơ sở dữ liệu trong Khóa luận)*

Do dự án sử dụng mô hình Cơ sở dữ liệu Đa hình (Polyglot Persistence) kết hợp giữa PostgreSQL (Dữ liệu cấu trúc) và MongoDB (Dữ liệu phi cấu trúc), chúng ta cần chia rõ 2 phần.

## 1. PostgreSQL (Dữ liệu Cốt lõi & Giao dịch)

Sơ đồ ERD (Entity Relationship Diagram) dưới đây thể hiện các liên kết Khóa chính (PK) và Khóa ngoại (FK) cực kỳ chặt chẽ của các mô hình Cốt lõi: Gia đình, Người dùng, Công việc, và Giao dịch tiền tệ.

```mermaid
erDiagram
    Family ||--o{ User : "has many"
    Family {
        String id PK
        String name
        String familyCode
    }

    User ||--o{ AssignedChore : "assigns (Parent)"
    User ||--o{ AssignedChore : "performs (Kid)"
    User ||--o{ Transaction : "makes"
    User ||--o{ Inventory : "owns"
    User {
        String id PK
        String familyId FK
        String role "PARENT/KID"
        Int starBalance
    }

    AssignedChore ||--o{ AssignedChore : "inherits from baseChore"
    AssignedChore {
        String id PK
        String parentId FK
        String childId FK
        String baseChoreId FK
        String status "PENDING, COMPLETED..."
        Json repeatSchedule
    }

    Transaction {
        String id PK
        String userId FK
        Int amount
        String type "EARN, SPEND"
    }

    Inventory {
        String id PK
        String userId FK
        Boolean isConsumed
    }
```

## 2. MongoDB (Dữ liệu Lớn & Mở rộng)

MongoDB không có Khóa ngoại (FK) cứng ngắc, do đó ERD của nó chủ yếu thiên về Mô hình Document. Các Collection ở đây chịu trách nhiệm lưu trữ lượng dữ liệu khổng lồ sinh ra liên tục.

- **AiProcessLog:** Lưu lại từng bức ảnh, điểm phân tích của YOLOv8. Dùng để train AI sau này.
- **ChatMessages:** Lịch sử trò chuyện trong phòng (Room) của Gia đình.
- **FamilyFeed:** Bảng tin mạng xã hội nội bộ (Giống Locket).
