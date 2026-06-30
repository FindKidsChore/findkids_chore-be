# TIÊU CHUẨN VẼ SƠ ĐỒ UML BẰNG MERMAID (UML DIAGRAM STANDARDS)

Để phục vụ trực tiếp cho việc trích xuất Sơ đồ đưa vào tài liệu Khóa luận Tốt nghiệp (Thesis) và Nghiên cứu Khoa học, hệ thống sơ đồ (UML) do AI sinh ra phải tuân thủ CHUẨN MỰC HỌC THUẬT.
AI **BẮT BUỘC** phải rà soát và vẽ các biểu đồ theo đúng quy tắc dưới đây, đồng thời **LIÊN TỤC CẬP NHẬT** lại các biểu đồ cũ nếu tính năng bị thay đổi.

## 1. Sequence Diagram (Sơ đồ Tuần tự) - Mô hình Phân lớp
Vì Mermaid Sequence Diagram chỉ hỗ trợ chính thức `actor` và `participant`, AI **BẮT BUỘC** phải kết hợp với tính năng `box` để nhóm (group) các thành phần lại với nhau nhằm thể hiện rõ mô hình kiến trúc phân lớp.
- `actor`: Bắt buộc dùng cho Người dùng, Client (VD: `actor C as Mobile App`).
- `participant`: Dùng cho mọi thành phần hệ thống còn lại (API, Service, Database).
- **Phân lớp bằng Box:** Bắt buộc phải dùng `box` để gom cụm các `participant` theo layer (Ví dụ: `box "Gateway Layer"`, `box "Business Logic"`, `box "Data Layer"`).

*Ví dụ chuẩn:*
```mermaid
sequenceDiagram
    actor U as Người dùng
    
    box "API Gateway Layer"
        participant API as NestJS Controller
    end
    
    box "Business Logic Layer"
        participant Svc as ChoreService
    end
    
    box "Data Layer"
        participant DB as PostgreSQL
    end
    
    U->>API: Gửi Request
    API->>Svc: Xử lý
    Svc->>DB: Truy vấn
```

## 2. Use Case Diagram (Sơ đồ Ca sử dụng)
Vì Mermaid không có loại Use Case Diagram gốc, **BẮT BUỘC** dùng `flowchart LR` kết hợp với hình học chuẩn:
- **Tác nhân (Actor):** Dùng biểu tượng hình chữ nhật hoặc text thường (VD: `Parent[Phụ huynh]`).
- **Use Case:** Dùng hình Oval/Capsule (VD: `UC1([Tạo việc nhà])`).
- **Quan hệ:** Dùng mũi tên nét đứt cho `-. <<include>> .->` và `-. <<extend>> .->`.

*Ví dụ chuẩn:*
```mermaid
flowchart LR
    Parent[Phụ huynh] --> UC1([Tạo việc nhà lặp lại])
    UC1 -. <<include>> .-> UC2([Cài đặt phần thưởng])
```

## 3. Activity Diagram (Sơ đồ Hoạt động)
**BẮT BUỘC** dùng `stateDiagram-v2` vì nó hỗ trợ điểm bắt đầu `[*]` và điểm kết thúc chuẩn UML, hoặc dùng `flowchart TD` nếu luồng quá phức tạp rẽ nhánh.
- Dùng hình thoi `decision` cho các rẽ nhánh điều kiện (If/Else).
- Bắt buộc phải có trạng thái Bắt đầu `[*]` và Kết thúc `[*]`.

*Ví dụ chuẩn:*
```mermaid
stateDiagram-v2
    [*] --> KiemTraQuyen
    KiemTraQuyen --> TaoJob: Hợp lệ
    KiemTraQuyen --> [*]: Báo lỗi (Không hợp lệ)
```

## 4. Class Diagram (Sơ đồ Lớp)
**BẮT BUỘC** dùng `classDiagram` nguyên bản. Chỉ tập trung vào các Class/Model liên quan trực tiếp đến tính năng đang được giải thích. Sơ đồ phải đạt mức độ CHUYÊN SÂU:
- Tên lớp (Class Name), Thuộc tính (Attributes kèm Data Type), và Phương thức (Methods kèm Return Type).
- Khả năng hiển thị (Visibility): `+` (Public), `-` (Private), `#` (Protected).
- Bản chất mối quan hệ (Relationships) kèm Cardinality (1-1, 1-n, n-n): 
  - Kế thừa (Inheritance): `<|--`
  - Hợp thành (Composition - Phụ thuộc vòng đời): `*--`
  - Tập hợp (Aggregation - Độc lập vòng đời): `o--`
  - Liên kết (Association): `-->`

*Ví dụ chuẩn:*
```mermaid
classDiagram
    class User {
        +String id
        -String password
        +login() boolean
    }
    class Family {
        +String familyCode
    }
    class AssignedChore {
        +String status
        +markCompleted() void
    }
    User "1" *-- "0..n" AssignedChore : performs (Composition)
    Family "1" o-- "1..n" User : contains (Aggregation)
```

## 5. Database Diagram (Sơ đồ ERD)
**BẮT BUỘC** dùng từ khóa `erDiagram` gốc của Mermaid.
- Phải thể hiện Tên Bảng (Table), Tên Cột (Column), và Kiểu dữ liệu (Data Type).
- Khóa chính bắt buộc có hậu tố `PK`, khóa ngoại bắt buộc có hậu tố `FK`.
- Các mối quan hệ bắt buộc dùng chuẩn chân chim (Crow's foot notation): `||--o{` (1-n), `||--||` (1-1).

*Ví dụ chuẩn:*
```mermaid
erDiagram
    Family ||--o{ User : "has many"
    Family {
        UUID id PK
        String name
    }
    User {
        UUID id PK
        UUID familyId FK
        String email
    }
```

## 6. Khả năng áp dụng (Enforcement)
Quy tắc này **bắt buộc áp dụng** cho tất cả AI. Mỗi khi code xong tính năng hoặc cập nhật tính năng cũ, AI phải tự động mở các file tài liệu trong `docs/` để vẽ mới hoặc chỉnh sửa lại sơ đồ cho khớp với code thực tế.
