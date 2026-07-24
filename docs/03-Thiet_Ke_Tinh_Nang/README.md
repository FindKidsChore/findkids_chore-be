# DANH MỤC THUẬT TOÁN VÀ CƠ CHẾ CỐT LÕI (ALGORITHMS & CORE MECHANISMS)

Thư mục này được lập ra với mục đích **lưu trữ, nghiên cứu và học tập** các tư duy giải quyết vấn đề (Problem-solving), các quyết định lựa chọn kiến trúc (Architecture Decisions), và các thuật toán (Algorithms) quan trọng đã được áp dụng trong dự án FINDKIDS CHORE.

Bất cứ khi nào một tính năng phức tạp được phát triển, lập trình viên BẮT BUỘC phải tài liệu hóa "Tư duy đằng sau những dòng code" vào thư mục này để thế hệ sau (hoặc chính bản thân trong tương lai) có thể đọc lại và hiểu được **TẠI SAO** lại làm như vậy.

## Danh sách các tài liệu nghiên cứu hiện có:

1. **[01-chore-cronjob-just-in-time.md](./01-chore-cronjob-just-in-time.md)**
   - **Chủ đề:** Tối ưu hóa Database cho hệ thống Nhiệm vụ lặp lại (Recurring Tasks).
   - **Từ khóa:** _Just-in-time Materialization, Cronjob, Virtual Projection, DB Bloat._

2. **[02-family-leave-acid-transaction.md](./02-family-leave-acid-transaction.md)**
   - **Chủ đề:** Xử lý rủi ro mất mát/mồ côi dữ liệu khi phá vỡ liên kết trong Cơ sở dữ liệu quan hệ (RDBMS).
   - **Từ khóa:** _ACID, Prisma Transaction, Data Cascading, Orphan Records._

3. **[03-gamification-reward-state.md](./03-gamification-reward-state.md)**
   - **Chủ đề:** Giải quyết bài toán chuyển đổi giá trị Ảo thành giá trị Thật.
   - **Từ khóa:** _State Lifecycle, Inventory Management, Concurrency Control._

4. **[04-ai-grpc-microservices-communication.md](./04-ai-grpc-microservices-communication.md)**
   - **Chủ đề:** Giao tiếp hiệu năng cao giữa hệ thống Core (Node.js) và module Trí tuệ nhân tạo (Python).
   - **Từ khóa:** _gRPC, Protocol Buffers, CPU-Bound vs I/O-Bound, Microservices Decoupling._

5. **[05-concurrency-race-condition-locking.md](./05-concurrency-race-condition-locking.md)**
   - **Chủ đề:** Chống gian lận khi mua đồ (Double-Spending) bằng kỹ thuật khóa cơ sở dữ liệu.
   - **Từ khóa:** _Race Condition, Pessimistic Locking (SELECT FOR UPDATE), Data Integrity._

6. **[10-jwt-sliding-session-stateless.md](./10-jwt-sliding-session-stateless.md)**
   - **Chủ đề:** Tối ưu hóa Authentication với mô hình Không trạng thái và Phiên trượt.
   - **Từ khóa:** _Sliding Session, Stateless JWT, Refresh Token Elimination, Real-time RBAC._

_(Thư mục này sẽ liên tục được cập nhật khi dự án mở rộng thêm các tính năng như AI Training Pipeline, NLP Sentiment Analysis, v.v.)_
