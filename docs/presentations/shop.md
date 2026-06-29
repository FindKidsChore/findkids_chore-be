# Báo cáo Tổng kết Tính năng: Module Shop & Real Rewards (Phase 1)

## Phần 1: Danh sách các File đã tạo/chỉnh sửa
- `[MODIFY]` `apps/nestjs-core/src/modules/shop/shop.service.ts`: Cài đặt API `consumeReward` dùng để Bố/mẹ xác nhận đã trao thưởng (VD: mua kẹo, đi xem phim) cho trẻ.
- `[MODIFY]` `apps/nestjs-core/src/modules/shop/shop.controller.ts`: Mở API endpoint `PATCH /api/v1/shop/inventory/:inventoryId/consume` dành riêng cho Parent.

## Phần 2: Luồng tương tác (Flow & Architecture)
Quá trình đổi thưởng ngoài đời thực đi từ lúc bé dùng "sao ảo" để mua (chuyển vào túi đồ) cho đến lúc phụ huynh duyệt trao ngoài đời thực.

```mermaid
sequenceDiagram
    actor K as Bé (Kid)
    actor P as Phụ huynh (Parent)
    participant Core as API (Shop)
    participant DB as Database (Inventory)

    K->>Core: Mua Real Reward bằng Sao
    Core->>DB: Trừ Sao + Lưu vào Inventory (isConsumed: false)
    Note over K,P: Bé báo với Bố/Mẹ là đã đổi quà
    P->>Core: PATCH /inventory/{id}/consume (Xác nhận trao quà)
    Core->>DB: Đánh dấu isConsumed = true
    DB-->>Core: Success
    Core-->>P: Done
```

## Phần 3: Kịch bản Thuyết trình trước Hội đồng (Presentation Pitch)

**Vấn đề đặt ra (Problem):**
Ứng dụng cho phép thưởng sao ảo, nhưng sao ảo chỉ có giá trị khi quy đổi thành hiện thực (đi ăn kem, mua đồ chơi). Tuy nhiên, nếu ấn "Mua" là mất sao ngay lập tức, bố mẹ có thể quên mua quà hoặc trẻ có thể quên đòi. Cần một cơ chế trung gian để làm cầu nối giữa thế giới số và phần thưởng thật.

**Cách giải quyết (Solution):**
Khi bé mua phần thưởng dạng `REAL_REWARD` trong cửa hàng, nó không biến mất mà được đưa vào Túi đồ (Inventory) của bé dưới trạng thái "Chờ nhận" (`isConsumed: false`). Quà này đóng vai trò như một phiếu nợ (Voucher/Ticket). Chỉ khi nào phụ huynh thực sự dẫn bé đi ăn kem hoặc đưa đồ chơi cho bé, phụ huynh mới truy cập vào app và bấm nút "Đã trao" (Consume) để đánh dấu hóa đơn này hoàn tất.

**Điểm nhấn Công nghệ (Technical Highlights):**
- **Quản lý Vòng đời Trạng thái (State Lifecycle Management):** Tận dụng tái sử dụng cột `isConsumed` có sẵn trong bảng `Inventory` thay vì đẻ thêm bảng `Ledger` phức tạp làm phình to DB. Cách giải quyết đơn giản, thanh lịch nhưng mô tả chính xác nghiệp vụ thực tế.
- **Phân quyền rạch ròi:** Chỉ có Role = PARENT mới có thể gọi API Consume, đảm bảo trẻ em không thể "tự biên tự diễn" ấn nhận quà để xóa dấu vết.

**Kết quả & Tương lai (Outcome & Future work):**
Gắn kết bền chặt tương tác thực tế giữa bố mẹ và con cái. Tương lai có thể thêm tính năng "Đóng băng Sao": Khi mua quà sẽ trừ sao, nhưng nếu phụ huynh từ chối trao quà (do bé vi phạm gì đó), có thể hoàn lại (Refund) sao về tài khoản cho bé.
