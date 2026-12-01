# Kế hoạch Phân quyền Database (Read-Only) cho Worker

Theo nguyên tắc "Đặc quyền tối thiểu" (Least Privilege), ứng dụng `nestjs-worker` không cần thiết và không nên có quyền thao tác Ghi (Insert/Update/Delete) vào Database chung để tránh nguy cơ lỗi mã nguồn hoặc bị tấn công làm sai lệch dữ liệu.

Tài liệu này lưu trữ các bước để thiết lập quyền Read-Only cho Worker trong tương lai.

## Bước 1: Tạo Script phân quyền PostgreSQL

Tạo một file `.sql` (ví dụ: `scripts/postgres/init-readonly-user.sql`) với nội dung sau. File này có thể được ánh xạ (mount) vào thư mục `/docker-entrypoint-initdb.d/` của container Postgres để tự động chạy khi khởi tạo DB trắng, hoặc chạy thủ công vào DB hiện tại.

```sql
-- 1. Tạo User cho Worker (Chỉ Đọc)
CREATE USER worker_readonly WITH PASSWORD 'worker_secret_password';

-- 2. Cấp quyền kết nối tới Database hiện tại
GRANT CONNECT ON DATABASE findkids_chore TO worker_readonly;

-- 3. Cấp quyền sử dụng schema public
GRANT USAGE ON SCHEMA public TO worker_readonly;

-- 4. Cấp quyền SELECT trên tất cả các bảng HIỆN TẠI trong schema public
GRANT SELECT ON ALL TABLES IN SCHEMA public TO worker_readonly;

-- 5. (Rất Quan trọng) Đảm bảo các bảng tạo MỚI trong tương lai cũng tự động cấp quyền SELECT
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO worker_readonly;
```

## Bước 2: Cập nhật biến môi trường cho Worker

Sau khi user `worker_readonly` được tạo, thay đổi biến môi trường `DATABASE_URL` của `nestjs-worker` (trong `.env` hoặc `docker-compose.yml`) để sử dụng tài khoản mới:

```bash
# Thay vì dùng tài khoản admin (postgres)
DATABASE_URL=postgresql://worker_readonly:worker_secret_password@postgres:5432/findkids_chore?schema=public
```

## Lưu ý triển khai (Dành cho DB đang chạy)

Nếu hệ thống đang chạy và đã có dữ liệu (Volume `postgres_data` đã tồn tại), tính năng `docker-entrypoint-initdb.d` sẽ bỏ qua script khởi tạo. Khi đó, cần phải chạy script phân quyền này theo cách thủ công bằng cách chui vào container:

```bash
docker exec -it <ten-container-postgres> psql -U postgres -d findkids_chore -f /đường/dẫn/đến/script.sql
```

Hoặc kết nối bằng công cụ như DBeaver, TablePlus để chạy trực tiếp khối SQL trên.
