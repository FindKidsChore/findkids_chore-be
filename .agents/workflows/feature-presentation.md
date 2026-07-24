# WORKFLOW: TỔNG KẾT VÀ THUYẾT TRÌNH TÍNH NĂNG (FEATURE PRESENTATION)

Để hỗ trợ Lập trình viên trong việc theo dõi tiến độ và đặc biệt là chuẩn bị nội dung báo cáo trước Hội đồng (Council/Board/Giảng viên), AI **BẮT BUỘC** phải thực hiện quy trình tổng kết này ngay sau khi hoàn thành code xong một tính năng (Feature).

## 1. Khi Nào Cần Áp Dụng?

- Ngay sau khi một tính năng hoàn chỉnh đã được code xong, test thành công và người dùng (User) xác nhận hoàn tất.
- Trước khi chuyển sang một Task/Feature hoàn toàn mới.

## 2. Vị trí Lưu trữ và Naming Convention

- AI sẽ lưu (hoặc cập nhật) file báo cáo tại đúng thư mục: `docs/04-Bao_Cao_Chuyen_Sau/`
- Tên file bắt buộc phải trùng với tên của Module đang thực hiện. Ví dụ: `auth.md`, `chore.md`, `ledger.md`.
- Nếu file đã tồn tại trong thư mục, AI BẮT BUỘC phải **cập nhật/gộp (merge)** nội dung mới vào file cũ, không được ghi đè làm mất lịch sử hoặc tạo ra các file trùng lặp (như `auth_presentation.md`).

## 3. Nội dung Bắt buộc của Bản Tổng Kết

Bản tổng kết tính năng **BẮT BUỘC** phải bao gồm 3 phần chính sau:

### Phần 1: Danh sách các File đã tạo/chỉnh sửa

- Liệt kê rõ ràng các file [NEW] (tạo mới), [MODIFY] (chỉnh sửa), [DELETE] (xóa bỏ).
- Kèm theo giải thích ngắn gọn (1 dòng) về vai trò của từng file.

### Phần 2: Luồng tương tác (Flow & Architecture)

- Trình bày chi tiết cách các file/module vừa tạo gọi nhau như thế nào.
- Dữ liệu đi từ đâu, qua những lớp (layers) nào (ví dụ: Controller -> Service -> gRPC Client -> FastAPI -> DB), và kết quả trả về ra sao.
- **BẮT BUỘC** sử dụng **Mermaid sequence diagram** (hoặc class diagram) để biểu diễn luồng dữ liệu một cách trực quan nhất. Không bao giờ được phép bỏ qua sơ đồ Mermaid.
- **LƯU Ý QUAN TRỌNG VỀ SƠ ĐỒ:** Phải tuân thủ tuyệt đối quy tắc tại file `rules/mermaid-diagram-standards.md`. Bắt buộc phân định rõ vai trò của từng Lifeline bằng các từ khóa (`actor`, `boundary`, `control`, `entity`, `database`) thay vì chỉ dùng `participant` mặc định. Điều này giúp Hội đồng giám khảo nhìn rõ tư duy phân lớp kiến trúc (ECB Pattern) của sinh viên.

### Phần 3: Kịch bản Thuyết trình trước Hội đồng (Presentation Pitch)

- Cung cấp một kịch bản/dàn ý thuyết trình chuyên nghiệp, hướng tới đối tượng là Hội đồng đánh giá (có chuyên môn kỹ thuật hoặc nghiệp vụ).
- Dàn ý thuyết trình phải bao gồm:
  - **Vấn đề đặt ra (Problem):** Tại sao tính năng này lại cần thiết?
  - **Cách giải quyết (Solution):** Tính năng này hoạt động như thế nào ở góc độ người dùng (User Perspective)?
  - **Điểm nhấn Công nghệ (Technical Highlights):** Tại sao thiết kế kiến trúc như hiện tại lại tối ưu? (Khoe các công nghệ cốt lõi: ví dụ Microservices, gRPC, Redis, CQRS, Design Patterns, v.v.).
  - **Kết quả & Tương lai (Outcome & Future work):** Tính năng mang lại lợi ích gì và hướng mở rộng (Scale) như thế nào.

---

**LƯU Ý DÀNH CHO AI:** Hãy dùng văn phong chuyên nghiệp, tự tin và mạch lạc trong "Phần 3" để người dùng có thể sao chép trực tiếp hoặc dùng làm kịch bản nói (speech script) trong buổi bảo vệ/thuyết trình.
