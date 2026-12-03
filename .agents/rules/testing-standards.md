# Backend Testing

- Unit test dùng Jest và đặt `*.spec.ts` gần code. E2E dùng Jest/Supertest trong `apps/nestjs-core/test/*.e2e-spec.ts`.
- Test theo rủi ro, không tuyên bố ngưỡng coverage 100%/80% nếu CI chưa enforce. Auth, authorization, Ledger, star transaction, webhook/call idempotency và upload cần ưu tiên cao nhất.
- Với thay đổi nghiệp vụ, kiểm thử happy path và failure/boundary path liên quan; thêm concurrency/retry case khi có transaction, lock, webhook hoặc queue.
- Mock dependency ngoài ở unit test. Integration/E2E chỉ được tuyên bố đã chạy khi PostgreSQL/Redis/MongoDB/DynamoDB/Firebase/gRPC/LiveKit cần thiết thực sự khả dụng.
- Lệnh chuẩn:
  - `npm run build --workspace=apps/nestjs-core`
  - `npm run test --workspace=apps/nestjs-core -- --runInBand`
  - `npm run test:e2e --workspace=apps/nestjs-core`
- Script lint có `--fix`; luôn kiểm tra diff sau khi chạy.
