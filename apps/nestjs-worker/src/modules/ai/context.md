# NestJS Worker AI client context

Worker dùng gRPC client chung theo `packages/grpc-protos/src/ai.proto`, `AI_GRPC_URL` và `AI_REQUEST_TIMEOUT_MS`. Client có `analyzeChoreImage`, `generateDashboardInsights` và `detectPromiseIntent`; chỉ `ChoreService` ở Core quyết định duyệt ảnh, cập nhật sao và Ledger. Worker không có quyền tự cộng sao từ kết quả AI.

Response phân tích ảnh có confidence trong khoảng 0–1; giá trị không hợp lệ, timeout hoặc lỗi service được chuẩn hóa thành `AI_SERVICE_UNAVAILABLE`, không tự duyệt. Không log presigned image URL. `GenerateInsights` hiện có RPC/stub nhưng phía FastAPI trả `[]`, chưa được coi là AI insights hoàn chỉnh. Luồng intent của chat là nghiệp vụ độc lập với duyệt ảnh việc nhà.

Sửa gRPC contract ở `packages/grpc-protos/src/ai.proto` rồi đồng bộ mirror `proto/ai.proto` và tái tạo Python stubs. Mọi ca AI không chắc chắn trong nghiệp vụ việc nhà phải được Core chuyển sang phụ huynh duyệt, không tự từ chối.
