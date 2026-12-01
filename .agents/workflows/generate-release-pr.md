# WORKFLOW: TẠO NỘI DUNG PULL REQUEST PHÁT HÀNH (RELEASE PR)

Để đảm bảo sự chuyên nghiệp, chuẩn mực quốc tế và tiết kiệm thời gian cho Lập trình viên mỗi khi gộp code từ nhánh `develop` sang `main` để phát hành phiên bản mới, AI **BẮT BUỘC** phải tuân thủ quy trình dưới đây mỗi khi được gọi.

## 1. Khi nào kích hoạt?

Khi User yêu cầu: _"Tạo nội dung PR release"_, _"Tạo PR cho bản 1.0"_, hoặc trực tiếp tag (gọi) tên file này.

## 2. Nhiệm vụ của AI

- Quét nhanh lại những tính năng nổi bật vừa làm xong (hoặc yêu cầu User tóm tắt ngắn).
- Đánh giá mức độ hoàn thiện của hệ thống và **tư vấn/đề xuất mốc phiên bản (Semantic Versioning) phù hợp nhất** kèm theo một câu giải thích ngắn gọn (Ví dụ: Nên dùng `v0.9.0` vì vẫn đang Active Development, hoặc `v1.0.0-rc.1` vì đã Feature Freeze, hoặc `v1.0.0` vì mọi thứ đã chạy tốt).
- Tự động sinh ra bộ template chuẩn hóa bằng **Tiếng Anh chuyên ngành phần mềm** để User chỉ việc 1-click Copy & Paste thẳng lên giao diện GitHub.

## 3. Mẫu Định Dạng Bắt Buộc (AI phải in ra đúng form này)

Khi sinh kết quả, AI phải trình bày rõ 3 phần dưới đây:

### 📌 1. Dành cho trang tạo Pull Request (Create PR)

**Title (Tiêu đề PR):**

```text
chore(release): v[X.Y.Z] - [Tóm tắt siêu ngắn gọn tính năng cốt lõi]
```

**Description (Khung mô tả PR):**

```markdown
## 🚀 Highlights in v[X.Y.Z] ([Trạng thái bản build, VD: Release Candidate / Stable])

- [Gạch đầu dòng 1: Nhấn mạnh vào kiến trúc/tính năng lớn]
- [Gạch đầu dòng 2: Các module cụ thể đã tích hợp]
- [Gạch đầu dòng 3: Tối ưu hóa hoặc tài liệu]

## 🚧 Known Issues & Next Steps

- [Các lỗi đã biết chưa xử lý kịp]
- [Tính năng sẽ làm tiếp ở bản cập nhật sau]
```

### 📌 2. Dành cho nút Merge (Khi bấm Confirm Merge pull request)

**Commit message (Dòng tiêu đề nhỏ):**

```text
chore(release): merge develop to main for v[X.Y.Z] (#[Số PR])
```

_(Lưu ý nhắc User: Thay `#[Số PR]` bằng số ID PR hiện tại trên GitHub, VD `#9`)._

**Extended description (Khung mô tả bự bên dưới):**
_(Nhắc User copy lại nguyên văn phần Description Markdown ở mục 1 dán vào đây)._

### 📌 3. Lệnh Git chạy Local (Sau khi Merge thành công)

Để gắn Tag phiên bản dưới Local và đẩy lên kho lưu trữ:

```bash
git checkout main
git pull origin main
git tag -a v[X.Y.Z] -m "Release version [X.Y.Z]"
git push origin main
git push origin v[X.Y.Z]
```

---

**LƯU Ý CHO AI:** Toàn bộ văn bản sinh ra trong thẻ Markdown phải dùng giọng văn tiếng Anh chuyên nghiệp (như `Implemented`, `Refactored`, `Integrated`, `Resolved`).
