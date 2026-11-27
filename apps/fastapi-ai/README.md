# FindKids Chore AI

## Bật thử AI Vision hai tầng (chưa bật mặc định)

Cho phép theo loại việc ở Core bằng `TWO_TIER_CHORE_TYPES`. Pilot hiện chỉ bật `MAKE_BED,CLEAN_DESK,WASH_DISHES`; `CLEAN_ROOM`, `FEED_PET`, `FOLD_CLOTHES`, `TAKE_OUT_TRASH` để phụ huynh duyệt, kể cả nhiệm vụ AI đã tạo. Không tiêu lượt AI cho việc tạm tắt.

1. Tầng 1 hiện dùng `yolov8n.pt` tìm vật thể COCO: `bed` cho dọn giường, `dining table` cho dọn bàn, `bowl/cup/sink` cho rửa chén bát. Chỉ khi có vật thể liên quan đủ tin cậy mới gửi ảnh đầy đủ sang Gemini; YOLO không xác nhận việc hoàn thành. Gemini đánh giá trạng thái theo rubric, Core chỉ duyệt khi verdict đủ ngưỡng. Không thấy vật thể trả `NO_TARGET` và không tiêu lượt. Checkpoint tự train `models/findkids-chore-v1.pt` vẫn giữ nguyên, có thể chọn lại bằng `OBJECT_MODEL_PATH` sau khi kiểm thử.
2. Để trình bày khóa luận, chọn `VLM_PROVIDER=gemini` (mặc định của pipeline v2), đặt `GEMINI_VLM_MODEL` theo model đã chọn và `AI_API_KEY` **chỉ ở server** (dùng chung với recap/ý định chat). Với YOLOv8n, FastAPI gửi ảnh JPEG toàn khung cùng rubric tới Gemini để nhìn được bối cảnh xung quanh vật thể; không gửi URL ảnh, tên hoặc ID bé. Cần tránh ảnh lộ thông tin riêng tư trong khung hình. Cần mạng tới Gemini, quota và quyền sử dụng ảnh phù hợp. **Không gửi ảnh thật của trẻ qua Free Tier khi chưa giải quyết quyền riêng tư/đồng ý**; theo [bảng giá Gemini](https://ai.google.dev/gemini-api/docs/pricing), dữ liệu Free Tier có thể dùng để cải thiện sản phẩm, khác Paid Tier. Không ghi key hoặc ảnh vào log.
   Adapter cục bộ vẫn giữ nguyên: đặt `VLM_PROVIDER=local`, chạy VLM ở cùng network namespace với FastAPI. Ví dụ trên máy tương thích có [vLLM](https://docs.vllm.ai/en/stable/cli/serve/) và đã tải [Qwen2-VL-2B-Instruct](https://huggingface.co/Qwen/Qwen2-VL-2B-Instruct): `vllm serve /models/Qwen2-VL-2B-Instruct --host 127.0.0.1 --port 8080 --served-model-name Qwen2-VL-2B-Instruct`. Không tự động chuyển sang Gemini/local khi provider kia lỗi; lỗi không tiêu lượt AI.
3. Chạy smoke tại `apps/fastapi-ai`: `python scripts/smoke_two_tier.py` kiểm tra ảnh trắng, không cần VLM. Tiếp theo dùng hai ảnh **được phép dùng**, lần lượt `python scripts/smoke_two_tier.py --chore MAKE_BED --image <anh-dat.jpg> --expect AI_APPROVED` và ảnh chưa đạt với `--expect AI_NOT_COMPLETED`. Có ảnh mà không đi qua VLM thì script **không** báo smoke VLM thành công. Đối chiếu phản hồi tiếng Việt trên điện thoại trước khi thử với bé.
4. Triển khai migration mới của Core lên **DB thử nghiệm được chọn rõ ràng** trước khi chạy binary mới (kể cả khi tắt cờ); cập nhật Prisma Client, Core/Worker và Mobile. Test DB tạm độc lập từ root BE: `node apps/nestjs-core/scripts/smoke-ai-attempts.cjs` (cần Docker image postgres:15-alpine, đã build Core). Không chạy reset DB. Khi hai smoke đạt, đặt `TWO_TIER_VISION=true` ở **cả FastAPI và Core**, cấu hình host ảnh như bên dưới, khởi động lại. Ví dụ ngân sách: FastAPI `AI_ANALYSIS_TIMEOUT_SECONDS=30`, Core `AI_REQUEST_TIMEOUT_MS=35000`, Mobile submit 45s; đây là cấu hình thử, không phải số đo. HTTP 200 ở `/health/ready` của v2 nghĩa là YOLO đã nạp và provider được cấu hình; với Gemini, **không** bảo đảm API key hợp lệ, mạng ổn hay còn quota. Chỉ smoke với ảnh được phép dùng mới xác nhận request Gemini thật.
5. Log chẩn đoán: tìm cùng `submission` ở FastAPI/Core; đọc `route`, `result`, `confidence`, `duration_ms` và số lượt. Không bật log ảnh, prompt có ảnh hoặc URL đã ký. AI bận, timeout, JSON sai hoặc không đủ chắc chắn → không tiêu lượt. Push cần Redis + worker và thiết bị đã đăng ký. Nếu cần dừng pilot, tắt Core trước rồi FastAPI; giữ migration và dữ liệu. Các việc đang có lượt v2 sẽ chuyển phụ huynh khi nộp tiếp; việc mới quay về luồng cũ. Không dùng rollback schema để tắt tính năng.

## Chế độ cũ (mặc định)

Chế độ cũ vẫn nạp `YOLO_MODEL_PATH=models/findkids-chore-v1.pt`, chỉ dùng YOLO, không hỏi VLM. Chế độ hai tầng nạp `OBJECT_MODEL_PATH` (hiện là `yolov8n.pt`); chỉ một engine được nạp mỗi lần khởi động. Service mở HTTP readiness ở cổng 8000 và gRPC ở cổng 50051. Chạy **một** Uvicorn worker để tránh nạp nhiều model và tranh chấp cổng gRPC.

## Cấu hình và chạy

1. Cài dependencies từ `requirements.txt` trong môi trường Python riêng.
2. Sao chép `.env.example` thành `.env`; giữ bí mật trong máy chạy, không commit.
3. Cấu hình `ALLOWED_IMAGE_HOSTS` bằng tên host **chính xác** của CDN/S3 chứa ảnh bằng chứng (cách nhau bằng dấu phẩy). Để trống thì không tải ảnh và mọi ca chuyển phụ huynh duyệt. Không nhập URL hoặc wildcard.
4. Từ thư mục này chạy `python scripts/generate_proto.py` khi `packages/grpc-protos/src/ai.proto` thay đổi, rồi `python scripts/smoke_model.py` và `python -m unittest discover -s tests -v`.
5. Chạy `uvicorn main:app --host 0.0.0.0 --port 8000 --workers 1`; kiểm tra `GET /health/ready` trả 200 và `healthy: true`.

Backend NestJS cần `AI_GRPC_URL`, `AI_REQUEST_TIMEOUT_MS` và `AI_APPROVAL_THRESHOLD`. Ngưỡng duyệt được kiểm tra cả ở FastAPI và NestJS; `AI_APPROVAL_THRESHOLD=0.80` là mặc định. Không mở gRPC công khai ra Internet; giới hạn mạng nội bộ giữa các service.

## Quy tắc duyệt

Hiện chỉ ba mã `MAKE_BED`, `CLEAN_DESK`, `WASH_DISHES` dùng AI hai tầng với YOLOv8n. Bốn mã còn lại chuyển phụ huynh duyệt; không xóa enum hoặc dữ liệu cũ. Ảnh phải có vật thể liên quan và Gemini phải trả verdict hợp lệ đủ ngưỡng. YOLOv8n không tự chứng minh việc hoàn thành; kết quả mơ hồ không tiêu lượt. Hệ thống không tự từ chối hay trừ sao.

Model là bộ phân loại chứng cứ hình ảnh, không chứng minh tuyệt đối trẻ đã làm việc; cần thử trên ảnh thực của từng lớp trước khi bật rộng rãi. Tên nhiệm vụ có thể sửa và không được dùng để suy ra nhãn.

## Triển khai cùng Backend

Chạy migration `20261119090000_ai_chore_review` bằng `npx prisma migrate deploy` trong `apps/nestjs-core` trước khi chạy phiên bản API/worker mới. Các nhiệm vụ cũ không được tự gán mã AI; tiếp tục duyệt thủ công. `docker-compose.yml` và `docker-compose.dev.yml` có cấu hình kết nối nội bộ; cần thiết lập `ALLOWED_IMAGE_HOSTS` theo host ảnh đang dùng trước khi thử duyệt AI.

Kiểm thử tích hợp tối thiểu: tạo nhiệm vụ với một mã hỗ trợ, bắt buộc ảnh, bật AI; gửi ảnh đúng/ảnh sai/ảnh không rõ; xác nhận chỉ ca đúng và đủ tin cậy nhận `reviewSource=AI`, `aiModelVersion` và sao được cộng đúng một lần. Kiểm tra thêm gửi lại request, duyệt phụ huynh đồng thời, ảnh URL lỗi và service AI ngừng hoạt động. Chưa coi bộ unit test là thay thế cho kiểm thử ảnh/DB thật.
