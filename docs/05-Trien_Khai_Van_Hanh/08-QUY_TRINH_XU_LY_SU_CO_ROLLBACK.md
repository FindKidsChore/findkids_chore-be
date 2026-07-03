# 08. QUY TRÌNH XỬ LÝ SỰ CỐ & ROLLBACK (INCIDENT RESPONSE)

Tài liệu này hướng dẫn kịch bản kinh điển (Firefighting) để xử lý tình huống "cấp cứu" khi vừa phát hành một phiên bản mới lên Server Production nhưng lại phát sinh lỗi nghiêm trọng (Critical Bug) làm sập hệ thống. Mục tiêu tối thượng là: **Cứu người dùng trước, sửa code sau.**

**Ví dụ tình huống giả định:**
Vừa update phiên bản `v1.1.0` lên Server nhưng gặp lỗi sập web. Cần lùi lại phiên bản `v1.0.0` cho người dùng sử dụng bình thường trước, sau đó mới tiến hành fix lỗi cho bản vá `v1.1.1`.

---

## Bước 1: Dập lửa trên Server (Cứu người dùng trước)

Lúc này **TUYỆT ĐỐI KHÔNG ĐƯỢC** luống cuống đi tìm bug để sửa code ngay. Phải lập tức cho Server chạy lại mã nguồn của bản `v1.0.0` đã chạy tốt trước đó.

1. Đăng nhập (SSH) lên Server Production.
2. Mở Terminal của Server, trỏ vào thư mục dự án và gõ lệnh ép Server lùi về bản 1.0.0:

```bash
# Kéo tất cả các tag mới nhất về (nếu cần)
git fetch --all --tags

# Ép Server nhảy về đúng phiên bản v1.0.0 an toàn
git checkout v1.0.0
```

3. Khởi động lại ứng dụng (ví dụ bằng `pm2 restart all` hoặc `docker-compose down && docker-compose up -d`).

👉 **Kết quả:** Hệ thống ngay lập tức hoạt động bình thường trở lại với phiên bản `v1.0.0`. Người dùng ngừng phàn nàn, team có thời gian "dễ thở" để tìm lỗi.

---

## Bước 2: Thong thả tìm và Fix lỗi ở máy cá nhân (Local)

Bây giờ Server đã an toàn. Bạn mở máy tính cá nhân (Laptop) ra để fix cái lỗi của bản 1.1.0. Code trên nhánh `main` lúc này vẫn đang là code lỗi của 1.1.0.

1. Mở Terminal dưới Local, kéo code mới nhất về nhánh `main`:

```bash
git checkout main
git pull origin main
```

2. Tạo một nhánh rẽ ra để cô lập môi trường sửa lỗi:

```bash
git checkout -b fix-bug-version-1.1.0
```

3. Bắt tay vào debug, sửa cái lỗi gây sập ban nãy, chạy thử (test) dưới Local cho đến khi chắc chắn 100% không còn lỗi.

---

## Bước 3: Đóng gói bản vá mới (v1.1.1)

**CẢNH BÁO:** Tuyệt đối **không được** dùng lại tên tag `v1.1.0` (vì nó đã mang tiếng là bản lỗi và đã được lưu lịch sử). Theo chuẩn Semantic Versioning, phải tăng số Patch lên thành `v1.1.1`.

1. Merge code đã fix vào lại nhánh `main`:

```bash
git checkout main
git merge fix-bug-version-1.1.0
```

2. Đánh Tag phiên bản vá mới và đẩy (push) lên GitHub:

```bash
git tag -a v1.1.1 -m "Hotfix for critical bug in v1.1.0"
git push origin main
git push origin v1.1.1
```

---

## Bước 4: Đưa bản vá lên lại Server

Bây giờ bạn đã có bản vá `v1.1.1` hoàn hảo trên GitHub. Lặp lại thao tác ở Bước 1 nhưng lần này là đẩy code tiến lên.

1. Đăng nhập lại lên Server Production.
2. Cập nhật Git và chuyển thẳng lên bản vá:

```bash
# Kéo dữ liệu tag mới về
git fetch --all --tags

# Nhảy từ bản cũ v1.0.0 thẳng lên bản vá v1.1.1
git checkout v1.1.1
```

3. Khởi động lại Server lần cuối cùng.

🎉 **Hoàn hảo!** Bạn vừa thực hiện một quy trình xử lý sự cố chuẩn mực như kỹ sư tại các tập đoàn lớn: Giảm thiểu downtime cho người dùng -> Fix bug an toàn ở môi trường cách ly -> Lên version mới.
