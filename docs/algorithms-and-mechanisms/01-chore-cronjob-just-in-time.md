# THUẬT TOÁN: CHORE CRONJOB & JUST-IN-TIME MATERIALIZATION

## 1. Bài toán đặt ra (The Problem)
Khi thiết kế một ứng dụng nhắc việc lặp lại (Ví dụ: Dọn phòng mỗi T2, T4, T6), hệ thống phải đối mặt với bài toán lưu trữ. 

Có 2 cách thông thường để giải quyết:
- **Cách 1: Pre-generation (Sinh trước).** Ngay khi user bấm "Tạo", server dùng vòng lặp `for` chạy 365 lần, insert 365 dòng vào Database. 
  - *Nhược điểm:* Phình to Database (DB Bloat) khủng khiếp. Nếu user muốn đổi lịch (VD: Đổi sang T3, T5), hệ thống phải mò lại hàng trăm dòng dữ liệu tương lai để Update/Xóa. Vô cùng tốn tài nguyên.
- **Cách 2: Virtual Projection (Hiển thị ảo - Giống Google Calendar).** Chỉ lưu 1 dòng gốc, lúc nào mở App lên xem thì server mới tự tính toán toán học để "vẽ" thêm sự kiện ảo ra màn hình.
  - *Nhược điểm:* Ứng dụng Chore là một hệ thống **Stateful (Có trạng thái)**. Trẻ em cần bấm nút "Hoàn thành", cần nộp ảnh minh chứng. Một sự kiện ảo không có `ID` vật lý trong Database để gắn ảnh hay lưu trạng thái được.

## 2. Giải pháp: Just-in-time Materialization (Vật lý hóa đúng lúc)

Đây là Design Pattern chuẩn mực cho các hệ thống Stateful Task Management.

### Cơ chế hoạt động:
1. **Lưu trữ Mẫu (Template Storage):** Khi phụ huynh tạo việc lặp lại, hệ thống chỉ lưu đúng **1 dòng duy nhất** vào DB, đánh dấu nó là một Mẫu (Template) có chứa quy tắc `repeatSchedule = ["MON", "WED"]`.
2. **Kích hoạt ngầm (Background Worker):** Đưa toàn bộ nhiệm vụ tính toán sang một Server riêng (Worker) để không làm chậm API của người dùng. Worker này chạy một **Cronjob** mỗi phút.
3. **Sinh dữ liệu "Vừa vặn thời gian" (Just-in-time Clone):**
   - Cronjob lấy ngày giờ hiện tại (VD: Thứ 2, lúc 06:00).
   - Tìm trong DB xem có Mẫu nào khớp với lịch này không.
   - Nếu khớp, tiến hành nhân bản (Clone) dòng Mẫu đó ra thành một dòng Nhiệm vụ vật lý mới (Task Instance) chỉ dành riêng cho ngày hôm nay, với trạng thái `PENDING`.

### Ưu điểm vượt trội:
- Trẻ em có một bản ghi DB thực tế để thoải mái tương tác (Cập nhật trạng thái, lưu ảnh).
- Database luôn mỏng nhẹ, không có rác tương lai.
- Giảm thiểu hoàn toàn sai sót khi phụ huynh muốn sửa lịch lặp lại (Chỉ cần sửa dòng Template, các nhiệm vụ ngày mai sẽ tự động áp dụng luật mới).

## 3. Mã giả (Pseudocode / Logic Flow)

```typescript
// Chạy trên Background Worker mỗi phút
@Cron('* * * * *')
function processRecurringChores() {
    let now = getCurrentTime();
    let currentDay = getDayOfWeek(now);

    // 1. Lọc tất cả Templates
    let templates = DB.query("SELECT * FROM AssignedChore WHERE repeatSchedule IS NOT NULL AND baseChoreId IS NULL");

    for (let template of templates) {
        if (template.repeatSchedule.includes(currentDay) && template.alarmTime == now.time) {
            
            // 2. Kiểm tra chống trùng lặp (Idempotency Key)
            let isClonedToday = DB.query("SELECT * FROM AssignedChore WHERE baseChoreId = template.id AND date = today");
            
            if (!isClonedToday) {
                // 3. Clone dữ liệu Just-in-time
                DB.insert(AssignedChore, {
                   title: template.title,
                   baseChoreId: template.id,
                   repeatSchedule: null, // Bản copy thì không được lặp lại nữa
                   status: PENDING
                });
            }
        }
    }
}
```
