# Hoàn thiện WebRTC LiveKit Call

- [x] Đọc context, audit code hiện tại và chốt kế hoạch FE–BE.
- [x] Tạo nhánh `feature/webrtc-livekit-call`.
- [x] Hoàn thiện signaling Socket.IO, bảo mật và kiểm thử.
- [x] Cập nhật context và bộ tài liệu use case bắt buộc.
- [x] Chạy lint mục tiêu, build và test phù hợp.
- [ ] Kiểm thử tích hợp cuộc gọi trên hai thiết bị thật với LiveKit đang chạy.
- [x] Tổng kết thay đổi; không commit/push khi chưa được yêu cầu.

## Audit hoàn thiện tính năng

- [x] Rà soát lifecycle và race condition signaling.
- [x] Bổ sung Redis atomic lock cho initiate/accept.
- [x] Bổ sung test tranh chấp cuộc gọi.
- [x] Chạy lint, build và test mục tiêu.
- [x] Cập nhật context/tài liệu kỹ thuật.
