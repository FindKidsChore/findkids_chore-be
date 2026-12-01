# 🚀 Code Flow: Family Promises (Gamification)

## 📌 Tổng Quan

Tính năng "Lời hứa Gia đình" (Family Promises) cho phép phụ huynh tạo ra các mục tiêu kèm phần thưởng cho bé ngay trong nhóm Chat. Có hai luồng chính:

1. **Luồng Thủ Công (Explicit)**: Phụ huynh chủ động gửi một tin nhắn dạng Khế ước (PROMISE).
2. **Luồng AI Nhận Diện (Implicit)**: AI tự động phân tích tin nhắn thông thường và gợi ý tạo Khế ước.

## 📂 Danh sách Thư viện NPM

- `@nestjs/event-emitter`: Dùng để publish/subscribe các sự kiện nội bộ trong hệ thống (Event-Driven).
- `@nestjs/bullmq` & `bullmq`: Dùng để tạo Message Queue cho Background Jobs (đẩy tác vụ AI sang Worker).
- `@grpc/grpc-js` & `@nestjs/microservices`: Dùng để giao tiếp gRPC giữa NestJS Worker và FastAPI AI.
- `google-genai`: Dùng ở `fastapi-ai` để gọi model Gemini (LLM).

## 🔀 Flow 1: Nhận diện Ý định bằng AI (Implicit Flow)

### 1. Gửi tin nhắn và Tiền lọc (Pre-filter)

- File: [chat.service.ts](../../../../apps/nestjs-core/src/modules/chat/chat.service.ts#L165-L175)
- Hàm: `sendMessage`
- Logic: Khi User gửi tin nhắn `TEXT`, hệ thống dùng Regex (các từ khóa như "hứa", "thưởng", "nếu", ...) để lọc nhanh. Nếu khớp, emit sự kiện nội bộ `chat.intent.detect`.

### 2. Đẩy Job vào Queue

- File: [intent.listener.ts](../../../../apps/nestjs-core/src/modules/chat/intent.listener.ts#L18-L35)
- Logic: Lắng nghe sự kiện `chat.intent.detect` và đẩy payload (messageId, content) vào BullMQ `ai-intent`.

### 3. Xử lý Job tại Worker (Gọi gRPC)

- File: [intent.processor.ts](../../../../apps/nestjs-worker/src/modules/ai/intent.processor.ts#L19-L23)
- Logic: Nhận Job từ BullMQ. Gọi qua gRPC (`AiService.detectPromiseIntent`).

### 4. Phân tích AI bằng LLM

- File: [ai_service.py](../../../../apps/fastapi-ai/app/grpc_server/ai_service.py)
- Hàm: `DetectPromiseIntent`
- Logic: Sử dụng Gemini 2.5 Flash với Structured Output (JSON) để phân tích xem câu chat có chứa "lời hứa" không. Nếu có, bóc tách phần thưởng và mục tiêu.

### 5. Phản hồi và Gợi ý

- File: [intent.processor.ts](../../../../apps/nestjs-worker/src/modules/ai/intent.processor.ts#L24-L35)
- Logic: Nhận kết quả từ gRPC. Nếu `isPromise = true`, Worker gọi HTTP POST về lại `nestjs-core` (API `/internal/system-message`) để hệ thống nhắn một câu gợi ý tạo Khế ước vào Chat.

---

## 🔀 Flow 2: Đánh dấu Hoàn thành (Tracking & Achieve)

### 1. Lưu Trữ Khế ước

- Khi phụ huynh tạo Khế ước (PROMISE), messageId được đẩy vào `activePromiseIds` trong bản ghi `META#` của Thread.
- File: [chat.service.ts](../../../../apps/nestjs-core/src/modules/chat/chat.service.ts#L65-L70) (Hàm `sendMessage`).

### 2. Lắng nghe Sự kiện (Event-Driven)

- File: [promise.listener.ts](../../../../apps/nestjs-core/src/modules/chat/promise.listener.ts)
- Sự kiện `ledger.stars.added`: [Dòng 21-82](../../../../apps/nestjs-core/src/modules/chat/promise.listener.ts#L21-L82). Khi bé được cộng Sao, cập nhật tiến độ cho các lời hứa loại `STAR_TARGET`.
- Sự kiện `chore.approved`: [Dòng 89-136](../../../../apps/nestjs-core/src/modules/chat/promise.listener.ts#L89-L136). Khi việc nhà được duyệt, cập nhật tiến độ cho các lời hứa loại `CHORE_COUNT` và `SPECIFIC_CHORE`.

### 3. Hoàn thành

- Khi tiến độ đạt mục tiêu, hàm `achievePromise` được gọi, xóa id khỏi `activePromiseIds` và bắn tin nhắn Chúc mừng.
