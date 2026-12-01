# NestJS Core AI client context

`AiModule` đăng ký một gRPC client từ `packages/grpc-protos/src/ai.proto`, dùng `AI_GRPC_URL` và timeout `AI_REQUEST_TIMEOUT_MS`. `ChoreService` gọi `AiService.analyzeChoreImage(proofImageUrl, aiChoreType)`; mã loại việc nhà là enum ổn định, không suy ra từ tiêu đề có thể sửa.

`TWO_TIER_VISION=true`: FastAPI hiện dùng YOLOv8n tìm vật thể COCO cho `MAKE_BED,CLEAN_DESK,WASH_DISHES`, rồi Gemini đánh giá trạng thái ảnh; checkpoint 14 nhãn tự train vẫn giữ để có thể chọn lại. Core chỉ tin route VLM đủ điểm và nhãn vật thể đúng loại việc mới tự duyệt. Bốn mã `CLEAN_ROOM`, `FEED_PET`, `FOLD_CLOTHES`, `TAKE_OUT_TRASH` tạm chuyển phụ huynh duyệt kể cả việc đã tạo. Client nhận verdict v2 và có circuit breaker; số lượt chỉ ghi trong ChoreService sau verdict hợp lệ. Cùng submissionId không tăng lượt/cộng sao hai lần; lời khuyên lưu ở aiFeedback. Lượt 3 chưa đạt chuyển phụ huynh và tạo ý định push trong cùng transaction. Không coi enqueue là bằng chứng thiết bị đã nhận.

`AnalyzeImage` trả `isApproved`, confidence trong khoảng 0–1, message, nhãn phát hiện và phiên bản mô hình. Client chuẩn hóa/kiểm tra response; confidence không hợp lệ, timeout hoặc gRPC lỗi phải trở thành kết quả không duyệt (`AI_SERVICE_UNAVAILABLE`). Không log presigned image URL.

Chỉ `ChoreService` quyết định trạng thái và sao: cần `AI_APPROVED`, nhãn dương khớp loại việc, phiên bản mô hình và confidence >= `AI_APPROVAL_THRESHOLD` mới được tự duyệt. Mọi kết quả khác chuyển `WAITING_APPROVAL` để phụ huynh xét; không tự `REJECTED`. Quy tắc cộng sao và Ledger nằm trong `chore` module, không nằm ở gRPC client.
