# TIÊU CHUẨN VẼ SƠ ĐỒ PLANTUML (PLANTUML DIAGRAM STANDARDS)

Nhằm phục vụ xuất ảnh dán vào tài liệu Khóa luận (Word), các sơ đồ PlantUML lưu trong thư mục `docs/03-Thiet_Ke_Tinh_Nang/` phải được AI sinh ra theo tiêu chuẩn học thuật cao nhất.

## 1. Sequence Diagram (Sơ đồ Tuần tự) - Mô hình ECB

Được phép và **BẮT BUỘC** dùng chuẩn gốc của PlantUML cho mô hình Entity-Control-Boundary.

- Dùng `actor` cho người dùng.
- Dùng `boundary` cho Gateway, Controller, API (Giao diện biên).
- Dùng `control` cho Service, Worker, Job Logic (Xử lý cốt lõi).
- Dùng `entity` cho Models, Objects.
- Dùng `database` cho PostgreSQL, MongoDB, Redis.

_Ví dụ chuẩn:_

```plantuml
@startuml auth_sequence
actor "Client" as user
boundary "AuthController" as api
control "AuthService" as svc
database "PostgreSQL" as db

user -> api: POST /login
api -> svc: validate()
svc -> db: query user
@enduml
```

## 2. Activity Diagram (Sơ đồ Hoạt động)

Bắt buộc dùng cú pháp Activity Diagram Beta (Mũi tên mới) của PlantUML.

- Điểm bắt đầu là `start`, điểm kết thúc là `stop` hoặc `end`.
- Rẽ nhánh bằng `if (...) then (...)` và `else (...)`.
- Có thể kết hợp `swimlane` (phân làn) để chia rõ trách nhiệm của Client và Server.

_Ví dụ chuẩn:_

```plantuml
@startuml login_activity
|Client|
start
:Nhập OTP;
|Server|
if (OTP hợp lệ?) then (Yes)
  :Tạo Session;
else (No)
  :Báo lỗi;
endif
|Client|
stop
@enduml
```

## 3. Class Diagram (Sơ đồ Lớp)

Bắt buộc thể hiện CỰC KỲ CHI TIẾT và CHUYÊN SÂU. Chỉ đưa vào sơ đồ các Class/Model liên quan trực tiếp đến tính năng đang phân tích (không vẽ tràn lan cả Database).

- Phải có các marker `+` (public), `-` (private), `#` (protected).
- Bắt buộc khai báo đầy đủ các trường thuộc tính (Attributes) kèm kiểu dữ liệu chuẩn (`String`, `Integer`, `DateTime`), và các phương thức (Methods).
- Bắt buộc thể hiện bản chất các mối quan hệ (Relationships) kèm Cardinality (1-1, 1-n, n-n):
  - Kế thừa (Inheritance/Generalization): `<|--`
  - Hợp thành (Composition - Phụ thuộc vòng đời): `*--`
  - Tập hợp (Aggregation - Không phụ thuộc vòng đời): `o--`
  - Liên kết (Association): `-->`

_Ví dụ chuẩn:_

```plantuml
@startuml chore_class_diagram
class User {
  - String id
  + String role
  + login(): Boolean
}
class Family {
  - String name
  - String inviteCode
}
class AssignedChore {
  - String status
  - DateTime dueDate
  + markCompleted(): void
}
User "1" *-- "0..n" AssignedChore : performs (Composition)
Family "1" o-- "1..n" User : contains (Aggregation)
@enduml
```

## 4. Database Diagram (Sơ đồ ERD)

Bắt buộc sử dụng cú pháp Entity Relationship để vẽ sơ đồ CSDL. Sơ đồ phải thể hiện được tính Đa Cơ sở dữ liệu (Polyglot Persistence) nếu có.

- Khóa chính BẮT BUỘC phải đánh dấu là `PK` (hoặc bôi đỏ/in đậm).
- Khóa ngoại BẮT BUỘC phải đánh dấu là `FK` (hoặc gạch chân).
- Phải ghi rõ kiểu dữ liệu (Data Type) như `UUID`, `VARCHAR`, `TIMESTAMP`.
- Quan hệ chuẩn: `||--o{` (1-n), `||--||` (1-1), `}o--o{` (n-n).

_Ví dụ chuẩn:_

```plantuml
@startuml
!define TABLE(name,desc) class name as "desc" << (T,#FFAAAA) >>
!define PK(x) <b><color:red>x</color></b>
!define FK(x) <u>x</u>

TABLE(Family, "Family") {
  PK(id) : UUID
  name : VARCHAR
}
TABLE(User, "User") {
  PK(id) : UUID
  email : VARCHAR
  FK(familyId) : UUID
}
Family ||--o{ User : "1 : N"
@enduml
```

## 5. Khả năng áp dụng (Enforcement)

- Mọi sơ đồ PlantUML phải bắt đầu bằng `@startuml` và kết thúc bằng `@enduml`.
- AI phải tự động sinh file `.puml` vào thư mục `docs/03-Thiet_Ke_Tinh_Nang/UC_<Tên_Usecase>/` tương ứng mỗi khi hoàn thành code tính năng. Tên thư mục BẮT BUỘC phải đặt theo tiền tố `UC_` (ví dụ: `UC_BuyReward`, `UC_FamilyChat`), tuyệt đối không được dùng các tên feature chung chung.
