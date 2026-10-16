# Báo cáo Chuyên sâu: Hệ thống Chat & Video Call Gia đình (DynamoDB & LiveKit)

## 1. Mở đầu và Thách thức Đặt ra

Tính năng Nhắn tin (Chat) và Gọi Video (Call) đóng vai trò là "trái tim" kết nối của ứng dụng FindKids Chore. Đây là không gian riêng tư, an toàn tuyệt đối để cha mẹ và con cái trò chuyện, giao việc nhà, và chia sẻ hình ảnh minh chứng. Tuy nhiên, khác với các module CRUD (Create, Read, Update, Delete) thông thường, module Chat đối mặt với ba thách thức kỹ thuật lớn cấp bách:

1. **Hiệu năng Real-time cực hạn**: Tốc độ đọc/ghi tin nhắn phải đạt chuẩn thời gian thực (độ trễ dưới 10ms - 50ms) để không làm gián đoạn luồng suy nghĩ của người dùng.
2. **Khả năng mở rộng vô hạn (Infinite Scalability)**: Tin nhắn gia đình mang tính chất kỷ niệm, không bao giờ bị xóa. Theo thời gian, dữ liệu sẽ phình to theo cấp số nhân lên hàng tỷ bản ghi. Các hệ cơ sở dữ liệu quan hệ (RDBMS) truyền thống như PostgreSQL sẽ nhanh chóng cạn kiệt tài nguyên (Disk I/O, RAM) khi thực hiện các phép `JOIN` phức tạp.
3. **Băng thông Video khổng lồ**: Nếu tự triển khai xử lý đường truyền Video Call trực tiếp qua Backend, hệ thống sẽ sụp đổ (Crash) ngay lập tức do cạn kiệt băng thông mạng và CPU.

Để giải quyết triệt để 3 bài toán trên, dự án đã áp dụng một kiến trúc lai (Hybrid Architecture) kết hợp **DynamoDB Single-Table Design**, **Redis Pub/Sub** và **LiveKit SFU**.

---

## 2. Giải quyết bài toán Dữ liệu bằng DynamoDB Single-Table Design

Thay vì sử dụng PostgreSQL hay MongoDB theo cấu trúc nhiều bảng (Multi-Table), dự án áp dụng mô hình **Single-Table Design** trên **Amazon DynamoDB** (CSDL NoSQL dạng Key-Value).

### A. Triết lý thiết kế (Design Philosophy)

Mục tiêu cốt lõi của Single-Table Design là **Zero-Join** (Truy vấn không kết nối bảng). Mọi dữ liệu cần thiết để hiển thị trên một màn hình của ứng dụng phải được truy xuất qua đúng **MỘT** câu lệnh duy nhất.

### B. Cấu trúc Partition Key (PK) và Sort Key (SK) đa hình (Overloading)

Toàn bộ tin nhắn (Messages) và dữ liệu cấu hình phòng chat (Thread Metadata) được gom vào chung 1 bảng duy nhất `FindKids_Chat`. Chúng tôi "ép kiểu" (overload) cột Sort Key để nó chứa nhiều loại dữ liệu khác nhau:

- **Entity `Message`**:
  - `PK`: `THREAD#<threadId>`
  - `SK`: `MSG#<timestamp>#<uuid>`
  - Giúp lấy toàn bộ tin nhắn của một luồng chat theo thứ tự thời gian chuẩn xác nhất.
- **Entity `ThreadMeta`**:
  - `PK`: `THREAD#<threadId>`
  - `SK`: `META#`
  - Chứa thông tin cấu hình luồng chat, tin nhắn cuối cùng (`lastMessage`), thời gian cập nhật.
- **Entity `UserThread`**:
  - `PK`: `USER#<userId>`
  - `SK`: `THREAD#<threadId>`
  - Giúp lấy danh sách tất cả các luồng chat mà một người dùng đang tham gia (Access Pattern: Get User's Threads) cực nhanh.

### C. Kết quả (Outcome)

Nhờ cơ chế băm khóa (Hashing) của DynamoDB, thời gian phản hồi (Time Complexity) luôn được giữ ở mức **O(1)**. Dù bảng dữ liệu có chứa 1 nghìn hay 1 tỷ tin nhắn, tốc độ truy vấn vẫn không hề suy giảm, giải quyết dứt điểm bài toán Infinite Scalability.

### D. Tự động hóa tạo Nhóm Gia Đình (Event-Driven Architecture)

Để đảm bảo UX tốt nhất mà không vi phạm nguyên tắc Clean Architecture (gây Circular Dependency giữa Auth/Family và Chat module), dự án áp dụng kiến trúc **Hướng sự kiện (Event-Driven)** thông qua `EventEmitter2`:

- Ngay khi Phụ huynh đăng ký tài khoản (tạo `Family`), `AuthService` sẽ phát tín hiệu `family.created`.
- Khi Phụ huynh thêm con cái, `FamilyService` phát tín hiệu `family.member.added`.
- `ChatService` đóng vai trò Subscriber, âm thầm lắng nghe các dải tần này để tự động khởi tạo luồng Chat Mặc định (Default Family Group) trên DynamoDB và nhét thành viên vào nhóm. Mọi thứ diễn ra hoàn toàn tự động và lỏng lẻo (Loosely Coupled).

---

## 3. Quản lý Real-time qua Socket.io & Redis Adapter

Để đáp ứng tiêu chuẩn Real-time, toàn bộ logic tương tác giữa Server và Client được bọc trong `EventsGateway` (WebSockets qua thư viện Socket.io).

### A. Luồng gửi tin nhắn (Event-driven Architecture)

1. **Giao thức lai**: Người dùng gửi tin nhắn qua HTTP POST REST API thay vì Socket. Điều này đảm bảo tính đáng tin cậy (Reliability), dễ dàng đính kèm File/Ảnh và bắt lỗi Validation qua `Zod`.
2. **Broadcast**: Ngay khi DynamoDB ghi nhận thành công, Backend chủ động gọi `EventsGateway` phát (Emit) sự kiện `receive_message` xuống cho toàn bộ các thành viên đang có mặt trong Room (được định danh bằng `FAMILY#id`).

### B. Khả năng Scale ngang (Horizontal Scaling) với Redis

Khi hệ thống có hàng ngàn người dùng, một máy chủ Node.js duy nhất không thể gánh nổi lượng kết nối Socket (Sticky Session issue). Chúng tôi buộc phải chạy nhiều bản sao (Instances) của Backend.
Để giải quyết bài toán: _"Bố kết nối máy chủ A gửi tin nhắn, làm sao con kết nối máy chủ B nhận được?"_, chúng tôi tích hợp **RedisIoAdapter**. Mọi tin nhắn sẽ được đẩy vào kênh **Redis Pub/Sub**, tự động luân chuyển xuyên suốt các container NestJS khác nhau với độ trễ gần như bằng 0.

---

## 4. Giải quyết bài toán Gọi Video bằng LiveKit SFU và Zero Trust

Công nghệ WebRTC truyền thống là lựa chọn tuyệt vời cho P2P (Mạng ngang hàng 1-1), nhưng nó bộc lộ điểm yếu chết người khi số lượng người trong phòng tăng lên (Hiệu ứng nghẽn mạng do luồng truyền tải n-squared).

Để tối ưu, dự án áp dụng mô hình kiến trúc **SFU (Selective Forwarding Unit)** thông qua mã nguồn mở **LiveKit**. Ở mô hình này, thiết bị di động chỉ cần ném duy nhất 1 luồng Video/Audio của mình lên Server SFU, sau đó Server sẽ có nhiệm vụ "phân phối" lại luồng đó cho các máy khác.

### Cơ chế bảo mật Zero Trust (Không khoan nhượng)

Video Call đối mặt với rủi ro rò rỉ hình ảnh trẻ em cực cao nếu kẻ gian dò được mã phòng (`roomName`). Backend NestJS đóng vai trò là **Trạm Cấp Phép (Auth Server)** với 2 lớp bảo vệ Zero Trust trước khi sinh ra Access Token cho LiveKit:

1. **Lớp 1 (DynamoDB)**: Quét bảng Chat xem User có thực sự là thành viên của `threadId` đang yêu cầu hay không.
2. **Lớp 2 (PostgreSQL / Prisma)**: Ngăn chặn triệt để tấn công "Gọi chéo gia đình" (Cross-family Attack). Thuật toán kiểm tra chéo `familyId` của cả người gọi và người nghe. Bất kỳ sự bất đồng bộ nào cũng dẫn đến việc vứt bỏ request (HTTP 403 Forbidden).

Chỉ khi vượt qua 2 lớp khiên này, Backend mới sử dụng cặp khóa bảo mật (API Key & Secret) để ký ra chuỗi `JWT Token`. Mobile App sử dụng Token này kết nối **trực tiếp** đến máy chủ LiveKit SFU (độc lập hoàn toàn với Backend REST API). Nhờ kiến trúc phân tán này, NestJS được giải phóng hoàn toàn khỏi tải trọng Media rườm rà.

---

## 5. Tích hợp AI (FastAPI-AI) bảo vệ Trẻ em qua gRPC

Module Chat không hoạt động cô lập mà luôn nằm dưới sự giám sát của hệ thống Trí tuệ Nhân tạo thông qua giao thức **gRPC** siêu tốc (sử dụng HTTP/2 và Protobuf để giảm thiểu tối đa độ trễ giao tiếp giữa NestJS và Python FastAPI).

- **Kiểm duyệt nội dung (Text/Image Moderation)**: Mọi tin nhắn văn bản đều chạy qua mô hình NLP để lọc từ ngữ thô tục. Tương lai sẽ tích hợp YOLOv8 để làm mờ ảnh nhạy cảm (NSFW) trước khi hiển thị cho bé.
- **Tự động nhận diện ý định (Intent Recognition)**: AI hoạt động như một quản gia ảo. Nếu đọc được dòng tin nhắn của Phụ huynh: _"Lau nhà đi con"_, AI sẽ ngay lập tức bắt Intent, ước lượng số điểm thưởng hợp lý và nảy lên một "Bong bóng gợi ý tạo việc nhà" (Suggest Task Bubble) ngay trong khung chat, giúp Phụ huynh tạo Chore chỉ với 1 cú chạm.
- **Nút Khẩn Cấp (SOS Panic Button)**: Tính năng an toàn sinh mạng. Xuyên thủng mọi lớp chặn "Giờ giới nghiêm" (Bedtime Mode) để gửi thông báo khẩn cấp (Push Notification mức độ Critical) kèm Vị trí trực tiếp (Live Location) của bé đến toàn bộ thiết bị của cha mẹ.

Tổng kết lại, Module Chat & Video Call của dự án không chỉ đơn thuần là việc truyền tải dữ liệu, mà nó là sự kết tinh của các công nghệ bảo mật, tối ưu hiệu năng cơ sở dữ liệu và Trí tuệ nhân tạo nhằm mang lại một môi trường thực sự an toàn và hữu ích cho sự phát triển của trẻ.

---

## 6. Tổng kết Cập nhật: Tính năng Đã đọc tin nhắn (Read Receipts & Unread Count)

### Phần 1: Danh sách các File đã tạo/chỉnh sửa

- [MODIFY] `apps/nestjs-core/src/modules/chat/chat.service.ts`: Cập nhật hàm `sendMessage` và `getMessages` để gỡ bỏ điều kiện chặn Group Chat. Bổ sung logic fetch `familyId` qua Prisma để lấy danh sách thành viên trong gia đình nhằm cập nhật `unreadCount` và gom `readReceipts`.
- [MODIFY] `apps/nestjs-core/src/modules/chat/context.md`: Cập nhật lại tài liệu nghiệp vụ cho tính năng đánh dấu đã đọc hỗ trợ Chat Nhóm.

### Phần 2: Luồng tương tác (Flow & Architecture)

Quá trình cập nhật số lượng tin nhắn chưa đọc và lấy danh sách người đã xem (Read Receipts) diễn ra theo luồng sau:

```mermaid
sequenceDiagram
    autonumber
    actor U as User (Sender)
    boundary C as ChatController
    control S as ChatService
    database P as PostgreSQL (Prisma)
    database D as DynamoDB (Chat Table)

    U->>C: Gửi tin nhắn mới (Group Chat)
    C->>S: sendMessage(threadId, content)
    S->>D: Lưu tin nhắn mới vào PK: THREAD#<id>
    S->>P: Lấy danh sách thành viên gia đình (familyId)
    P-->>S: Trả về userIds [UserA, UserB, UserC]
    loop Mỗi người nhận (recipientId)
        S->>D: Update unreadCount + 1 (PK: USER#<recipientId>)
    end
    S-->>C: Thành công
```

### Phần 3: Kịch bản Thuyết trình trước Hội đồng (Presentation Pitch)

**Vấn đề đặt ra (Problem):**
Trong môi trường giao tiếp gia đình, việc biết được người thân đã nhận và đọc tin nhắn hay chưa là một yếu tố tâm lý vô cùng quan trọng (Read Receipts). Tuy nhiên, với cấu trúc cơ sở dữ liệu phi quan hệ (NoSQL), việc theo dõi trạng thái "đã xem" cho từng cá nhân trong một nhóm chat (Group Chat) là một bài toán khó, dễ dẫn đến hiện tượng thắt cổ chai (bottleneck) nếu phải quét (scan) toàn bộ bảng.

**Cách giải quyết (Solution):**
Chúng em đã thiết kế luồng xử lý "Đã xem tin nhắn" đồng bộ cho cả Chat 1-1 và Chat Nhóm Gia đình. Khi một thành viên vào đọc tin nhắn, hệ thống chỉ cập nhật duy nhất một bản ghi cá nhân của họ trên DynamoDB. Khi load tin nhắn, hệ thống sẽ gom (batch) các bản ghi này để trả về trạng thái "Ai đã xem đến đâu", cho phép Frontend hiển thị chính xác các avatar nhỏ xíu báo hiệu trạng thái "Seen" giống như Messenger hay Zalo.

**Điểm nhấn Công nghệ (Technical Highlights):**
Thiết kế của chúng em tận dụng triệt để kiến trúc **Single-Table Design** trên **DynamoDB**. Mọi dữ liệu từ tin nhắn đến trạng thái chưa đọc (`unreadCount`), hay ID tin nhắn đã đọc cuối cùng (`lastReadMessageId`) đều được lưu trữ theo cấu trúc `PK = USER#<id>` và `SK = THREAD#<id>`. Nhờ đó, tốc độ đọc/ghi trạng thái Seen là **O(1)**. Để giải quyết việc tìm thành viên của nhóm chat mà không cần dùng đến Global Secondary Index (GSI) đắt đỏ, chúng em kết hợp truy vấn nhanh từ PostgreSQL thông qua Prisma (Bởi vì dữ liệu cấu trúc gia đình mang tính chất quan hệ (Relational)). Đây là một minh chứng cho thấy sự kết hợp linh hoạt của kiến trúc **Polyglot Persistence**.

**Kết quả & Tương lai (Outcome & Future work):**
Tính năng không chỉ giải quyết triệt để vấn đề thông báo (chấm đỏ) bị sai lệch mà còn giúp trải nghiệm người dùng liền mạch hơn. Trong tương lai, chúng em có thể mở rộng cơ chế này qua WebSockets (Socket.io) để phát (broadcast) sự kiện "Đang gõ..." hoặc "Vừa xem xong" ngay trong thời gian thực (Real-time).

---

## 7. Hoàn thiện vòng đời cuộc gọi LiveKit

### Phần 1: File đã tạo/chỉnh sửa

- [MODIFY] `events.gateway.ts`: signaling an toàn, Redis TTL/busy state, distributed lock và cleanup.
- [MODIFY] `redis.service.ts`: bổ sung primitive `SET EX NX` cho atomic lock đa instance.
- [MODIFY] `call.controller.ts`: đồng bộ định dạng thread `FAMILY_<id>`.
- [NEW] `events.gateway.spec.ts`: kiểm thử happy path, cross-family, group accept/reject đồng thời.
- [MODIFY] Mobile `call.tsx`, `IncomingCallBanner.tsx`, `useCallStore.ts`: native media lifecycle và state machine.

### Phần 2: Luồng kiến trúc

```mermaid
sequenceDiagram
    actor Caller as Người gọi
    boundary CallerApp as Mobile Caller
    control Gateway as EventsGateway
    database Redis as Redis Call State
    boundary CalleeApp as Mobile Callee
    control LiveKit as LiveKit SFU

    Caller->>CallerApp: Chọn Audio/Video
    CallerApp->>Gateway: call_initiate(callId, threadId)
    Gateway->>Redis: Atomic lock session và busy keys có TTL
    Gateway-->>CalleeApp: call_incoming
    CalleeApp->>Gateway: call_accept(callId)
    Gateway->>Redis: SET NX quyền accept, cập nhật CONNECTED
    Gateway-->>CallerApp: call_accepted
    CallerApp->>LiveKit: Publish media
    CalleeApp->>LiveKit: Publish media
    LiveKit-->>CallerApp: Remote tracks
    LiveKit-->>CalleeApp: Remote tracks
```

### Phần 3: Kịch bản thuyết trình

**Vấn đề:** LiveKit chỉ vận chuyển media, không tự cung cấp chuông gọi, accept/reject hay cơ chế chống gọi chéo gia đình.

**Giải pháp:** Hệ thống tách signaling sang Socket.IO, cấp quyền media qua REST/LiveKit token và lưu lifecycle ngắn hạn trong Redis. Caller identity luôn lấy từ JWT đã xác thực, còn mọi recipient đều được kiểm tra theo `familyId`.

**Điểm nhấn:** Kiến trúc này tách Control Plane (NestJS + Socket.IO + Redis) khỏi Media Plane (LiveKit SFU), hỗ trợ scale ngang, giảm tải NestJS và giữ hình ảnh trẻ em trong phạm vi gia đình. Redis `SET EX NX` bảo đảm chỉ một recipient thắng group call ngay cả khi hai request accept đến hai NestJS instance cùng lúc; rejection key theo từng user tránh lost update khi cả nhóm từ chối đồng thời.

**Kết quả:** Hai thiết bị có thể gọi, nhận, từ chối, báo bận, timeout và cúp máy đồng bộ; mobile chủ động quản lý quyền, audio session và cleanup media native.
