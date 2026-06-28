# TỔNG KẾT VÀ THUYẾT TRÌNH TÍNH NĂNG: FAMILY MODULE

## Phần 1: Danh sách các File đã tạo/chỉnh sửa

- `[NEW] src/modules/family/family.controller.ts`: Tiếp nhận HTTP Request xem thông tin nhà, sửa/xoá profile thành viên.
- `[NEW] src/modules/family/family.service.ts`: Xử lý logic truy vấn Prisma liên quan đến Family và User.
- `[NEW] src/modules/family/dto/family.dto.ts`: Định nghĩa schema validation cho việc update profile.

## Phần 2: Luồng tương tác (Flow & Architecture)

1. **Lấy thông tin Gia đình:** `GET /family`
   - Client gửi Token. Guard trích xuất `familyId` từ Payload.
   - `FamilyService` query bảng `Family` kèm theo (`include`) bảng `User` để trả về danh sách tất cả các thành viên (Parent & Kids) cùng với điểm số hiện tại của họ.
2. **Quản lý Thành viên (Parent Only):** `PUT /family/members/:childId` và `DELETE /family/members/:childId`
   - Parent có quyền cập nhật Avatar, Tên của bé hoặc xóa tài khoản của bé khỏi Family.
   - Thao tác xóa sử dụng `onDelete: Cascade` từ bảng `User`, đảm bảo xóa sạch dữ liệu liên quan (chores, transactions) mà không để lại rác dữ liệu (orphan records).

```mermaid
sequenceDiagram
    participant P as Parent (Client)
    participant K as Kid (Client)
    participant F as FamilyController & Service
    participant DB as PostgreSQL

    %% Xem thông tin Family
    K->>F: GET /family (kèm Token)
    F->>F: Trích xuất familyId từ Token Payload
    F->>DB: Query Family kèm theo toàn bộ User (Parent & Kids)
    DB-->>F: Trả về danh sách thành viên
    F-->>K: 200 OK (Danh sách thành viên)

    %% Xóa/Sửa thành viên
    P->>F: DELETE /family/members/:childId
    F->>F: RoleGuard kiểm tra (Require: PARENT)
    F->>DB: Xóa User (childId)
    Note over DB: Database Trigger: CASCADE DELETE
    DB->>DB: Xóa tự động toàn bộ Chore & Transaction của childId
    DB-->>F: Xóa thành công
    F-->>P: 200 OK
```

## Phần 3: Kịch bản Thuyết trình trước Hội đồng (Presentation Pitch)

**Kính thưa Hội đồng,**
Module tiếp theo đóng vai trò thiết lập không gian chung cho các thành viên, đó là **Family Space (Không gian gia đình)**.

**1. Vấn đề đặt ra (Problem):**
Một ứng dụng nếu chỉ quản lý đơn lẻ từng người dùng sẽ không tạo ra được tính tương tác. Chúng ta cần một "phòng ảo" nơi phụ huynh và các con được liên kết chặt chẽ với nhau, nhưng đồng thời dữ liệu của gia đình này không được phép rò rỉ sang gia đình khác.

**2. Cách giải quyết (Solution):**
Chúng em xây dựng kiến trúc **Multi-tenant Data Model**. Ở đó, Entity cao nhất là `Family`, và mọi bảng dữ liệu khác (`User`, `Chore`, `ShopItem`) đều bắt buộc phải mang khóa ngoại là `familyId`.
Về mặt tính năng, Module này cho phép Phụ huynh đóng vai trò là "Admin" của gia đình, có toàn quyền quản trị, chỉnh sửa hồ sơ và theo dõi tiến độ tích lũy sao của toàn bộ các con trong một màn hình Dashboard duy nhất.

**3. Điểm nhấn Công nghệ (Technical Highlights):**

- **Implicit Context (Ngữ cảnh ngầm định):** Ở tầng Controller, chúng em tự viết các Custom Decorator `@CurrentUser()` kết hợp với JWT Payload. Điều này có nghĩa là Frontend không bao giờ phải gửi `familyId` lên URL (tránh tình trạng thay đổi ID để hack dữ liệu). Backend sẽ tự động nội suy `familyId` từ Token và ép buộc Query vào DB, bảo đảm tính an toàn bảo mật tuyệt đối.
- **Cascading Deletion (Xóa dây chuyền):** Khi một Parent xóa tài khoản của bé (hoặc xóa cả Gia đình), hệ thống thiết lập Constraint Cascade ở tầng Database Engine (PostgreSQL). Nó đảm bảo xóa sạch hàng nghìn Record việc nhà, lịch sử giao dịch liên quan một cách nhanh nhất mà không phải viết các vòng lặp xóa tốn kém ở Backend.

**4. Kết quả (Outcome):**
Family Module đã tạo ra một nền tảng vững chắc để phát triển các tính năng cộng đồng (Bảng xếp hạng giữa các anh chị em) và đảm bảo an ninh dữ liệu cấp doanh nghiệp cho từng khách hàng (Gia đình).
Em xin cảm ơn!
