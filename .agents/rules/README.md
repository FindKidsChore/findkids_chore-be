# FindKids Chore Backend Rules

Các rule này áp dụng cho backend monorepo hiện tại. Root `AGENTS.md`, runtime code, schema database, migration và API contract có độ ưu tiên cao hơn tài liệu cũ.

## Phạm vi

- API chính: NestJS 11 trong `apps/nestjs-core`.
- PostgreSQL/Prisma cho dữ liệu quan hệ và ledger; MongoDB/Mongoose, DynamoDB/Dynamoose, Redis, BullMQ, Socket.IO, LiveKit và gRPC được dùng theo module hiện hữu.
- Không mở rộng hoặc đưa lại hệ thống level, Family Feed/Locket hay Parent Threads nếu chưa có yêu cầu mới rõ ràng.
- Endpoint level còn tồn tại được xem là legacy cho đến khi có kế hoạch migration/xóa contract an toàn.

Thứ tự tham chiếu: root `AGENTS.md` → code/schema/migration → rule theo chủ đề → tài liệu khóa luận.
