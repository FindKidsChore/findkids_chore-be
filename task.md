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

## Call Production Readiness

- [x] Tạo nhánh `feature/call-production-readiness`.
- [x] Xây call-session status/heartbeat/resume/end API.
- [x] Phát push incoming/cancel/end và quản lý device token.
- [x] Lưu call history/missed call bền vững.
- [x] Xử lý timeout/cleanup bằng heartbeat TTL.
- [ ] Bổ sung webhook LiveKit để đối soát trạng thái phòng từ hạ tầng.
- [x] Bổ sung unit test mục tiêu và cập nhật tài liệu kỹ thuật.
