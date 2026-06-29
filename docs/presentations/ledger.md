# TỔNG KẾT VÀ THUYẾT TRÌNH TÍNH NĂNG: LEDGER MODULE (SỔ CÁI)

## Phần 1: Danh sách các File đã tạo/chỉnh sửa

- **[NEW]** `apps/nestjs-core/src/modules/ledger/ledger.controller.ts`: Tiếp nhận HTTP Request (thưởng/phạt thủ công, xem lịch sử, và **Chuyển sao - Transfer**).
- **[NEW]** `apps/nestjs-core/src/modules/ledger/ledger.service.ts`: Xử lý giao dịch ACID trung tâm, tương tác trực tiếp với Prisma `$transaction` và áp dụng **Pessimistic Locking**.
- **[NEW]** `apps/nestjs-core/src/modules/ledger/dto/ledger.dto.ts`: Zod schema validation thông qua package `@findkids/ts-types`.
- **[NEW]** `packages/ts-types/src/ledger.schema.ts`: Định nghĩa schema cho ManualTransaction, HistoryQuery và TransferStars.

## Phần 2: Luồng tương tác (Flow & Architecture)

Module Ledger đóng vai trò như một ngân hàng nội bộ. Dưới đây là luồng giao dịch được gọi từ các Controller:

```mermaid
sequenceDiagram
    actor Client as Người dùng (App)
    
    box "API Gateway Layer"
        participant C as Controller (Ledger/Chore/Shop)
    end
    
    box "Business Logic Layer"
        participant L as LedgerService
    end
    
    box "Data Layer"
        participant DB as PostgreSQL (Prisma)
    end

    %% Luồng Cộng điểm (Earn)
    Note over Client, DB: Luồng 1: Cộng sao (awardStars)
    Client->>C: Yêu cầu cộng điểm
    C->>L: Gọi awardStars(userId, amount)
    L->>DB: Prisma.$transaction START
    DB->>DB: Tăng starBalance (User)
    DB->>DB: Tạo mới Transaction (type=EARN)
    DB-->>L: Commit thành công
    L-->>C: Trả về kết quả

    %% Luồng Trừ điểm (Spend)
    Note over Client, DB: Luồng 2: Trừ sao (spendStars)
    Client->>C: Yêu cầu mua hàng/trừ điểm
    C->>L: Gọi spendStars(userId, amount)
    L->>DB: Prisma.$transaction START
    DB->>DB: SELECT starBalance
    alt starBalance >= amount
        DB->>DB: Giảm starBalance (User)
        DB->>DB: Tạo mới Transaction (type=SPEND)
        DB-->>L: Commit thành công
        L-->>C: Trả về kết quả
        C-->>Client: Thành công (200 OK)
    else starBalance < amount
        DB-->>L: Throw Exception
        L-->>C: Lỗi 400 (Insufficient balance)
        C-->>Client: Báo lỗi không đủ sao
    end
    %% Luồng Chuyển điểm (Transfer)
    Note over Client, DB: Luồng 3: Chuyển sao (transferStars)
    Client->>C: POST /ledger/transfer
    C->>L: Gọi transferStars(senderId, receiverId, amount)
    L->>DB: Prisma.$transaction START
    L->>L: Sort IDs (Chống Deadlock)
    L->>DB: SELECT ... FOR UPDATE (Lock cả 2 User)
    alt senderBalance >= amount
        DB->>DB: Giảm starBalance (Sender)
        DB->>DB: Tăng starBalance (Receiver)
        DB->>DB: Tạo 2 Transaction (TRANSFER)
        DB-->>L: Commit thành công
        L-->>C: Trả về kết quả
        C-->>Client: Chuyển sao thành công
    else senderBalance < amount
        DB-->>L: Throw Exception (Rollback)
        L-->>C: Lỗi 400
        C-->>Client: Báo lỗi không đủ sao
    end
```

## Phần 3: Kịch bản Thuyết trình trước Hội đồng (Presentation Pitch)

**Kính thưa Hội đồng,**
Tiếp nối sự thành công của Hệ thống Xác thực, em xin phép giới thiệu về "Khối óc tài chính" của dự án: **Module Sổ cái (Ledger Module)**.

**1. Vấn đề đặt ra (Problem):**
> Trong bất kỳ ứng dụng Gamification nào, "Tài sản số" (ở đây là số Sao tích lũy của trẻ) là yếu tố nhạy cảm nhất. Nếu xảy ra tình trạng "trừ điểm nhưng không nhận được quà", hoặc "mạng lag dẫn đến một công việc được cộng điểm 2 lần", trẻ sẽ ngay lập tức mất niềm tin vào ứng dụng. Bài toán đặt ra là làm sao để mọi giao dịch cộng/trừ điểm phải tuyệt đối chính xác và an toàn.

**2. Cách giải quyết (Solution):**
> Chúng em đã tách biệt logic tài chính ra khỏi các module thông thường, tạo thành một **Ledger Module** độc lập. Nó hoạt động như một "Ngân hàng nội bộ".
> Khi bé làm xong việc nhà, hay mua đồ trong Cửa hàng, hệ thống bắt buộc phải gửi yêu cầu giao dịch về Ledger Module. Tại đây, chúng em cung cấp sẵn các API cho phép phụ huynh can thiệp thủ công (Thưởng đột xuất hoặc Phạt) kèm theo hệ thống xuất sao kê lịch sử giao dịch rõ ràng, minh bạch cho cả mẹ và bé.

**3. Điểm nhấn Công nghệ (Technical Highlights):**
> - **Cơ chế All-or-Nothing với Database Transaction:** Chúng em áp dụng chuẩn giao dịch ACID bằng cách sử dụng `Prisma.$transaction`. Việc cập nhật số dư của User và lưu lịch sử Transaction luôn diễn ra đồng thời. Nếu máy chủ sập giữa chừng, toàn bộ giao dịch sẽ tự động Rollback (hoàn tác), đảm bảo dữ liệu không bao giờ bị lệch.
> - **Ngăn chặn Double-Spending và Âm điểm bằng Pessimistic Locking:** Trước khi thực thi bất kỳ giao dịch trừ điểm nào (mua đồ hay bị phạt), hệ thống thực hiện Lock dòng (Row-level lock thông qua `SELECT ... FOR UPDATE`). Điều này đảm bảo triệt tiêu hoàn toàn Race Condition (lỗi xảy ra khi 10 request mua hàng gửi đến cùng 1 mili-giây). Đặc biệt trong tính năng Chuyển Sao (Transfer) giữa 2 bé, hệ thống áp dụng **Sort ID** trước khi cấp Lock để tuyệt đối ngăn chặn Deadlock.

**4. Kết quả & Tương lai (Outcome & Future work):**
> Module Ledger đã tạo ra một lớp móng tài chính vững chắc, chuẩn bị hoàn hảo cho hệ thống Quản lý việc nhà thực tế và Shop Module.
> Em xin cảm ơn!
