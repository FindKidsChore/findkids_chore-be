# CƠ CHẾ: BẢO TOÀN DỮ LIỆU BẰNG ACID TRANSACTION TRONG RDBMS

## 1. Bài toán đặt ra (The Problem)
Trong hệ thống CSDL Quan hệ (PostgreSQL), dữ liệu ràng buộc với nhau qua Khóa ngoại (Foreign Keys). Cụ thể, một công việc nhà (`AssignedChore`) bắt buộc phải thuộc về một Phụ huynh (`User.Role=PARENT`).

Khi Phụ huynh quyết định Rời Gia đình (Leave Family) hoặc Xóa tài khoản:
- Nếu xóa luôn tài khoản Phụ huynh $\rightarrow$ Ràng buộc `ON DELETE CASCADE` trong Prisma sẽ kích hoạt.
- Hậu quả: Toàn bộ công việc nhà do người này từng giao sẽ biến mất. Trẻ em bị mất sạch Lịch sử làm việc nhà và Điểm số gắn với các công việc đó. Sự phẫn nộ của người dùng sẽ đẩy lên đỉnh điểm.

## 2. Giải pháp: Data Cascading Protection với ACID Transaction

Thuật toán "Bàn giao tài sản" trước khi rời đi được áp dụng để bảo vệ tính toàn vẹn của Lịch sử. Cụ thể, hệ thống phân loại trạng thái dữ liệu ra thành 3 nhóm rủi ro:

1. **Vô thưởng vô phạt (PENDING, REJECTED, OVERDUE):** Đây là những công việc trẻ chưa làm, hoặc làm hỏng. Xóa bỏ chúng không ảnh hưởng đến số điểm hiện tại.
2. **Nhạy cảm (PENDING_APPROVAL):** Trẻ ĐÃ LÀM XONG và đang hồi hộp chờ duyệt để lấy điểm. Nếu xóa, công sức của trẻ đổ sông đổ biển. BẮT BUỘC phải bàn giao quyền duyệt sang cho Phụ huynh còn lại (Parent 1) trong gia đình.
3. **Lịch sử bất khả xâm phạm (COMPLETED):** Đã làm xong, đã có điểm. BẮT BUỘC phải đổi `parentId` sang Parent 1 để giữ lại dấu vết (Audit Log).

### Vì sao phải sử dụng Interactive Transaction (`$transaction`)?
Có 4 thao tác Database độc lập cần diễn ra:
- Truy vấn (1) Xóa PENDING.
- Truy vấn (2) Cập nhật PENDING_APPROVAL.
- Truy vấn (3) Cập nhật COMPLETED.
- Truy vấn (4) Xóa tài khoản Parent.

Nếu hệ thống thực hiện Tuần tự (Sequential), và rủi ro máy chủ bị sập nguồn ngay sau Truy vấn (2) thì sao? Tài khoản Parent chưa bị xóa, nhưng công việc đã bị chuyển lung tung, dữ liệu rơi vào trạng thái "Nửa vời" (Data Inconsistency).

Sử dụng Cấu trúc **ACID (Atomicity, Consistency, Isolation, Durability)**, cụ thể là thuộc tính Atomicity (Nguyên tử): *"Tất cả cùng thành công, hoặc tất cả cùng thất bại"*. Bất kỳ một dòng code nào trong block transaction sinh ra lỗi, Database sẽ tự động Rollback (đảo ngược) đưa mọi thứ về trạng thái ban đầu.

## 3. Sơ đồ xử lý (Mermaid)

```mermaid
flowchart TD
    Start[Parent yêu cầu rời Family] --> Check{Còn Parent nào khác không?}
    Check -- Không --> Block[Từ chối: Bạn là người cuối cùng]
    Check -- Có --> TX[Mở BEGIN TRANSACTION]
    
    TX --> Q1[Xóa các Chore chưa làm]
    TX --> Q2[Chuyển quyền duyệt Chore PENDING_APPROVAL]
    TX --> Q3[Đổi chủ sở hữu các Chore COMPLETED]
    TX --> Q4[Xóa tài khoản Parent hiện tại]
    
    Q4 --> Validate{Có lỗi nào xảy ra không?}
    Validate -- Có (VD: Mất mạng DB) --> Rollback[ROLLBACK: Hủy bỏ toàn bộ thao tác]
    Validate -- Không --> Commit[COMMIT: Ghi vĩnh viễn vào ổ cứng]
    
    Commit --> End[Thành công]
    Rollback --> Error[Báo lỗi cho Client]
```
