# BÁO CÁO TÍNH NĂNG: EVENTS MODULE (SOCKET.IO)

## Phần 1: Danh sách các File đã tạo/chỉnh sửa

- [NEW] `apps/nestjs-core/src/modules/events/events.module.ts`: Khai báo Module sự kiện thời gian thực.
- [MODIFY] `apps/nestjs-core/src/modules/events/events.gateway.ts`: Mở rộng để xử lý Message Chat và Live Tracking GPS.
- [NEW] `apps/nestjs-core/src/modules/events/context.md`: Tài liệu kỹ thuật bối cảnh cho Events Module.
- [MODIFY] `apps/nestjs-core/src/app.module.ts`: Khai báo import `EventsModule` vào hệ thống chính.

## Phần 2: Luồng tương tác (Flow & Architecture)

Hệ thống Events Gateway hoạt động như một trạm thu phát tín hiệu riêng tư. Khi người dùng mở App, App sẽ cố gắng kết nối Socket kèm theo JWT Token. Gateway giải mã Token này để biết người dùng thuộc gia đình nào (`familyId`), sau đó xếp người dùng vào đúng Room tương ứng.
Khi có sự kiện từ các Module khác (như `ChoreService`), Server sẽ chỉ Broadcast dữ liệu tới duy nhất Room của gia đình đó.

```mermaid
sequenceDiagram
    actor C as Client (App)
    
    box "Gateway Layer"
        participant GW as EventsGateway
    end
    
    box "Security Layer"
        participant JWT as JwtService
    end
    
    box "Business Logic Layer"
        participant Srv as Backend Services (Chore, Chat)
    end

    %% Flow Kết nối
    C->>GW: 1. connect(auth: {token: JWT})
    GW->>JWT: 2. verify(token)
    alt Hợp lệ
        JWT-->>GW: User Payload (familyId)
        GW->>GW: 3. client.join(familyId)
        GW-->>C: 4. Connected & Joined Room
    else Không Hợp Lệ
        JWT-->>GW: Error
        GW-->>C: 5. disconnect()
    end

    %% Flow Phát sự kiện chung
    Note over Srv, C: Khi có hành động phát sinh trong gia đình
    Srv->>GW: 6. emitToFamily(familyId, 'new_chore', data)
    GW-->>C: 7. Push Event (Chỉ tới Client cùng familyId)

    %% Flow Chat và Vị trí
    Note over C, GW: Luồng 2: Chat & Live Tracking
    C->>GW: 8. emit('send_message', data)
    GW->>GW: Lấy familyId từ Client Token
    GW-->>C: 9. broadcast('receive_message') tới toàn gia đình
```

## Phần 3: Kịch bản Thuyết trình trước Hội đồng (Presentation Pitch)

**Kính thưa Hội đồng,**
Sau khi giải quyết xong các bài toán nghiệp vụ Cốt lõi, bài toán tiếp theo nhóm em đặt ra là làm thế nào để mang lại trải nghiệm tương tác lập tức (Instant Feedback) cho ứng dụng. Đó là lý do **Events Module (Socket.io Gateway)** ra đời.

**1. Vấn đề đặt ra (Problem):**

> Trong các kiến trúc REST API truyền thống, khi mẹ duyệt bài cho con, làm sao điện thoại của con biết để hiển thị phần thưởng? Cách duy nhất là App của con phải liên tục "hỏi" Server (Pull-polling) mỗi 5 giây. Điều này vừa làm tốn pin điện thoại, vừa gây lãng phí tài nguyên máy chủ vô ích.

**2. Cách giải quyết (Solution):**

> Thay vì vậy, chúng em xây dựng một trạm thu phát WebSocket (Sử dụng Socket.io). Ngay khi có sự kiện (như con nộp việc nhà), Backend sẽ đóng vai trò chủ động "đẩy" (Push) thông báo thẳng xuống điện thoại của Mẹ. Tương tác xảy ra gần như không có độ trễ (real-time).

**3. Điểm nhấn Công nghệ (Technical Highlights):**

> Thách thức lớn nhất của Real-time là Vấn đề Bảo mật và Riêng tư (Data Privacy). Nếu broadcast bừa bãi, nhà này sẽ nhận được thông báo của nhà kia.
> Để khắc phục, chúng em đã kết hợp JWT Authentication trực tiếp vào tầng Transport của Socket. Ngay giây phút Client xin kết nối, Server sẽ giải mã JWT, lấy ra `familyId` và dùng hàm `client.join(familyId)` để "nhốt" kết nối đó vào một Room biệt lập.
> Nhờ kiến trúc Room-based Broadcast này, thông điệp truyền đi được đảm bảo an toàn tuyệt đối 100% trong nội bộ gia đình đó mà không tốn chi phí rà soát trên database.

**4. Kết quả & Tương lai (Outcome & Future work):**

> Kiến trúc này cực kỳ lỏng (Loosely coupled), cho phép chúng em dễ dàng mở rộng để làm nền tảng cho tính năng Chat Real-time (sự kiện `send_message`) và Tracking Vị trí trực tiếp (sự kiện `update_location`) mà không cần phải đập đi xây lại cấu trúc kết nối. Mọi tin nhắn và tọa độ đều được cô lập tuyệt đối trong từng gia đình.
