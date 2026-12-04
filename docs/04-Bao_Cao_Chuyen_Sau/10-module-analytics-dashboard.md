# TỔNG KẾT TÍNH NĂNG: ANALYTICS DASHBOARD

## Phần 1: Sơ đồ Kiến trúc Tổng thể (Visual Diagram)

### 1. Luồng xem thống kê từng bé

Màn **Hồ sơ bé → Xem thống kê** dùng `GET /analytics/children/:kidId/summary`. `ChildStatisticsModule` được đăng ký trong `AppModule`. Backend kiểm tra quyền phụ huynh, phạm vi gia đình và khoảng ngày rồi tổng hợp số liệu PostgreSQL ngay trong request. [Luồng báo cáo từng bé](../03-Thiet_Ke_Tinh_Nang/UC_Analytics/code_flow.md)

### 2. Sơ đồ xử lý nền của Analytics

```mermaid
sequenceDiagram
    box "Producer Layer"
        participant Cron as Cronjob (Producer)
    end

    box "Message Broker Layer"
        participant Redis as BullMQ (Queue)
    end

    box "Consumer Layer"
        participant Worker as Analytics Processor (Consumer)
    end

    box "Data Layer"
        participant DB as Prisma (PostgreSQL)
    end

    Note over Cron: Kích hoạt lúc 0:00 hằng ngày
    Cron->>DB: Lấy danh sách Family
    loop Mỗi Family
        Cron->>Redis: Job 'calculate_family_stats' (Payload: familyId)
    end

    Note over Worker: Chạy ngầm độc lập (nestjs-worker)
    Redis->>Worker: Consume Job
    Worker->>DB: Đếm nhiệm vụ đã duyệt và tổng sao tích lũy
    Note over Worker: Ghi kết quả vào log của worker
```

## Phần 3: Kịch bản Thuyết trình trước Hội đồng (Presentation Pitch)

**1. Vấn đề đặt ra (Problem):**
Phụ huynh cần biết bé đã hoàn thành bao nhiêu nhiệm vụ và đã kiếm hoặc dùng bao nhiêu sao trong một khoảng ngày mà không phải mở từng nhiệm vụ hay giao dịch.

**2. Cách giải quyết (Solution):**
Màn thống kê theo từng bé hiển thị tỷ lệ hoàn thành, số lượt bỏ lỡ và chờ duyệt, tiến độ theo thứ và theo nhiệm vụ. Thẻ **Sao** tổng hợp giao dịch trong kỳ, còn huy hiệu trên đầu màn hiển thị số dư hiện tại.

**3. Điểm nhấn Công nghệ (Technical Highlights):**
Core giới hạn phạm vi theo bé, gia đình và khoảng ngày. Báo cáo gộp các lượt nhiệm vụ đã xác nhận được, kể cả lượt quá hạn đã lưu qua trigger. Ngày hạn nhiệm vụ và ngày ghi giao dịch sao được dùng cho hai nhóm số liệu tương ứng.
