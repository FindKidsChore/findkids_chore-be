# Kế hoạch: Hạn hoàn thành, nhắc nhiệm vụ và trừ sao khi không thực hiện

- Ngày tổng hợp: 14/12/2026.
- Trạng thái: Đã được yêu cầu triển khai ngày 14/12/2026 trên nhánh `feat/chore-overdue-reminders` ở Backend và Mobile. Tiến độ, giá trị mặc định thực tế và giới hạn kiểm chứng: xem [implementation-status.md](implementation-status.md).
- Phạm vi: Backend Core, Worker, PostgreSQL/Ledger, thông báo, Mobile và tài liệu nghiệp vụ.
- Chốt ngày 15/12/2026: thời gian kết thúc tối thiểu bằng giờ bắt đầu + 30 phút, thay quy tắc cộng 1 giờ trước đó. 08:00/01:00 hoặc 08:00/08:29 đều về 08:30. Để không vượt cuối buổi, bắt đầu muộn nhất là sáng 11:30, chiều 17:30, tối 20:30 và bất cứ lúc nào 23:29; chọn muộn hơn trong buổi tự về mốc này. Áp dụng trên tạo/sửa Mobile và chuẩn hóa API; không đặt giờ bắt đầu thì giữ hạn theo buổi, không thay lịch sử database hoặc quy tắc hạn làm lại.
- Đã duyệt phương án A cho trường hợp thiếu sao: trừ tối đa số dư hiện có, không cho âm; lưu mức phạt dự kiến và thực tế.
- Đã xác nhận phụ huynh được chọn và điều chỉnh ngày giờ hạn làm lại khi từ chối bài; thời lượng 60 phút chỉ là gợi ý, chưa chốt giá trị mặc định.
- Các mục từng để mở bên dưới được giữ làm lịch sử thiết kế; khi triển khai theo yêu cầu, dùng các mặc định nêu trong `implementation-status.md`, gồm giờ yên tĩnh 21:00–08:00 và hạn làm lại tối thiểu 30 phút. Không đồng nghĩa đã bật trên production.

## 1. Mục tiêu

Mở rộng luồng giao việc để bé biết rõ khi nào cần hoàn thành, được nhắc ít nhất ba lần trước khi áp dụng phạt, và bị trừ số sao tương ứng với nhiệm vụ nếu vẫn chưa nộp bài sau thời gian cho phép.

Phải phân biệt việc bé chưa nộp với việc bé đã nộp nhưng đang chờ phụ huynh hoặc AI duyệt. Thời gian chờ duyệt không được trở thành lý do phạt bé.

## 2. Hiện trạng đã đối chiếu mã nguồn

| Thành phần                | Hiện trạng                                                                                                            | Phần cần bổ sung                                                              |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `AssignedChore.alarmTime` | Giờ báo thức/nhắc làm; chưa phải bằng chứng bé bắt đầu làm                                                            | Làm rõ trên giao diện và API                                                  |
| `AssignedChore.dueDate`   | Đã có hạn hoàn thành dạng ngày giờ                                                                                    | Chuẩn hóa cách nhập và áp dụng hạn theo buổi                                  |
| `AssignedChore.timeOfDay` | Có `MORNING`, `AFTERNOON`, `EVENING`, `ANYTIME`                                                                       | Chưa tự áp dụng các khung hạn đề xuất trong tài liệu này                      |
| Nhiệm vụ lặp              | Worker sinh lượt có hạn cuối ngày                                                                                     | Bổ sung giờ kết thúc riêng theo từng ngày                                     |
| Nhắc nhiệm vụ             | Worker quét theo `alarmTime`, chủ yếu cho trạng thái `PENDING`                                                        | Chưa có chuỗi ba lần nhắc quá hạn và quyết định phạt                          |
| `reminderOffset`          | Đã có trường dữ liệu                                                                                                  | Rà soát cách dùng thực tế; không mặc định coi đây là khoảng cách nhắc quá hạn |
| BullMQ `attempts: 3`      | Thử lại khi job lỗi                                                                                                   | Không phải ba lần nhắc nghiệp vụ khác nhau                                    |
| Push                      | Có thể bỏ qua khi không có token, tắt thông báo hoặc chạy mock; job vẫn hoàn tất. Cần kiểm tra kết quả lỗi từng token | Trả kết quả gửi có cấu trúc để không đếm nhầm lần nhắc                        |
| Ledger                    | Đã có loại `PENALTY`; `spendStars` từ chối khi không đủ sao                                                           | Luồng phạt tự động, chống trùng và bảo vệ đồng thời ở database                |
| Trạng thái nhiệm vụ       | `PENDING`, `WAITING_APPROVAL`, `APPROVED`, `REJECTED`                                                                 | Cần biểu diễn lượt kết thúc vì không thực hiện                                |

Các điểm tích hợp chính:

- `apps/nestjs-core/prisma/schema.prisma`.
- `apps/nestjs-core/src/modules/chore/`.
- `apps/nestjs-core/src/modules/ledger/`.
- `apps/nestjs-core/src/modules/notifications/`.
- `apps/nestjs-worker/src/modules/chore-cron/`.
- `apps/nestjs-worker/src/modules/notifications/`.
- `packages/ts-types/src/chore.schema.ts` và các hợp đồng thông báo liên quan.
- Repository Mobile: kiểm tra form giao việc, màn hình nhiệm vụ, push, realtime và cấu hình Orval trước khi sửa.

## 3. Thời gian và hạn hoàn thành

### 3.1. Ba khái niệm riêng

1. **Buổi thực hiện:** khoảng thời gian gợi ý để bé làm nhiệm vụ.
2. **Giờ nhắc bắt đầu:** tùy chọn do phụ huynh đặt; không bắt buộc phải bằng giờ bắt đầu buổi.
3. **Hạn hoàn thành:** mốc để xét nhiệm vụ quá hạn hoặc bắt đầu áp dụng phạt theo chính sách.

Ví dụ chọn buổi sáng 08:00–12:00 không có nghĩa hệ thống gửi thông báo lúc 08:00, cũng không có nghĩa bé bắt buộc bắt đầu làm lúc 08:00. Nếu phụ huynh đặt báo thức 09:00 thì mới có thông báo nhắc bắt đầu ở mốc đó. Thông báo nhắc bắt đầu không tính vào ba lần nhắc trước khi phạt.

### 3.2. Khung giờ mặc định đề xuất

| Loại           | Khung thực hiện | Hạn mặc định     |
| -------------- | --------------- | ---------------- |
| Buổi sáng      | 08:00–12:00     | 12:00 cùng ngày  |
| Buổi chiều     | 12:00–18:00     | 18:00 cùng ngày  |
| Buổi tối       | 18:00–21:00     | 21:00 cùng ngày  |
| Bất cứ lúc nào | Trong ngày      | Kết thúc ngày đó |

Mốc 06:00 từng được đề xuất đã được thay bằng 08:00 do quá sớm với bé. Mốc 08:00 vẫn là mặc định đang chờ duyệt.

- Phụ huynh có thể đặt hạn cụ thể, ví dụ nhắc bắt đầu 18:00 và cần xong trước 18:30. Hạn cụ thể ưu tiên hơn hạn mặc định của buổi.
- Nhiệm vụ một lần dùng ngày giờ cụ thể; nhiệm vụ lặp lưu quy tắc giờ kết thúc và tạo hạn cụ thể cho từng lượt.
- Thống nhất múi giờ giữa Core, Worker và Mobile; giai đoạn đầu dùng múi giờ ứng dụng Việt Nam `Asia/Ho_Chi_Minh`. Lưu timestamp và chuyển đổi giờ hiển thị đúng, không phụ thuộc ngầm vào múi giờ máy chủ.
- Phân biệt “kết thúc ngày” với đầu ngày kế tiếp để tránh lệch ngày trên Mobile.

## 4. Chính sách nhắc và phạt

### 4.1. Nguyên tắc chung

- Có ít nhất ba lần nhắc nghiệp vụ riêng, mỗi lần cách nhau tối thiểu 10 phút theo đề xuất.
- Job gửi lại do lỗi không được tính là lần nhắc tiếp theo.
- Chỉ xét phạt khi chưa nộp bài và đã đủ điều kiện của cả ba lần nhắc.
- Lần nhắc cuối ghi rõ số sao dự kiến bị trừ và thời điểm xét phạt.
- Sau khi đủ ba lần nhắc thì dừng chuỗi; không nhắc vô hạn khi lỗi hệ thống làm trì hoãn quyết định phạt.
- Phân biệt `dueAt` (hạn hoàn thành) với `penaltyEligibleAt` (thời điểm sớm nhất được xét phạt). Với sáng/chiều, bé vẫn được nộp trong thời gian gia hạn nhắc.

### 4.2. Sáng và chiều: nhắc sau hạn

| Loại             | Lần 1 | Lần 2 | Lần 3 | Xét phạt |
| ---------------- | ----- | ----- | ----- | -------- |
| Sáng, hạn 12:00  | 12:00 | 12:10 | 12:20 | 12:30    |
| Chiều, hạn 18:00 | 18:00 | 18:10 | 18:20 | 18:30    |

Ví dụ nhiệm vụ dọn phòng thưởng 5 sao, hạn 12:00: bé nộp lúc 12:15 thì dừng chuỗi nhắc, không bị phạt quá hạn; nhiệm vụ đi vào luồng duyệt bình thường.

### 4.3. Tối và bất cứ lúc nào: nhắc trước hạn để tránh giờ ngủ

| Loại           | Lần 1 | Lần 2 | Lần 3 | Xét phạt  |
| -------------- | ----- | ----- | ----- | --------- |
| Tối, hạn 21:00 | 20:30 | 20:40 | 20:50 | 21:00     |
| Bất cứ lúc nào | 20:30 | 20:40 | 20:50 | Cuối ngày |

Đây là điều chỉnh so với ý tưởng ban đầu “cả ba lần đều sau hạn”. Quy tắc thống nhất được đề xuất là **nhắc đủ ba lần trước khi phạt**; riêng tối và bất cứ lúc nào nhắc sớm để không làm phiền giờ ngủ.

- Bé vẫn được nộp sau lần nhắc thứ ba, trước thời điểm xét phạt.
- Với nhiệm vụ bất cứ lúc nào, không phạt vào 21:00 vì bé vẫn còn thời gian trong ngày.
- Nếu quyết định phạt diễn ra trong giờ ngủ, cập nhật dữ liệu nhưng hoãn push kết quả đến khung giờ cho phép.
- Với hạn riêng hoặc hạn làm lại, hệ thống phải lập lịch phù hợp giờ ngủ; không máy móc tạo chuỗi sau hạn vào ban đêm.
- Cần chốt khung giờ ngủ và thời điểm gửi thông báo hoãn, tránh mặc định rằng 08:00 là giờ được phép đánh thức bé.

### 4.4. Giao sát hạn, restart và gửi trễ

- Nhiệm vụ giao quá sát hạn không được gửi dồn ba thông báo rồi phạt. Đề xuất dời hạn đủ thời gian; nếu không thể thì không áp dụng phạt lượt đó và thông báo phụ huynh.
- Worker restart phải tiếp tục từ trạng thái lưu trong database.
- Nếu một lần nhắc gửi trễ, lần tiếp theo và thời điểm phạt phải lùi tương ứng để giữ khoảng cách tối thiểu và thời gian phản hồi sau lần cuối.
- Các mốc lịch là thời điểm sớm nhất, không phải bảo đảm gửi đúng từng giây. Quét định kỳ có thể tạo độ trễ nhỏ; tuyệt đối không phạt sớm.

## 5. Luồng nộp, chờ duyệt và làm lại

### 5.1. Nộp và chờ duyệt

- Bé nộp hợp lệ trước thời điểm phạt: dừng chuỗi nhắc, chuyển sang `WAITING_APPROVAL` hoặc đi theo kết quả tự duyệt hiện có.
- Không phạt khi đang chờ phụ huynh hoặc AI xử lý.
- Không dùng `updatedAt` để suy đoán thời điểm nộp; cần thời điểm nộp cụ thể phục vụ kiểm chứng và xử lý đồng thời.
- Kiểm tra nhánh AI hiện tại để không phạt trong lúc một lần nộp hợp lệ đang được xử lý. Chặn sớm không đồng nghĩa chấp nhận một yêu cầu nộp thiếu minh chứng hoặc không hợp lệ.
- Nếu việc nộp và quyết định phạt xảy ra đồng thời, kết quả phải được quyết định bằng giao dịch/điều kiện cập nhật ở database, không chỉ dựa vào kiểm tra trước giao dịch.

### 5.2. Bị từ chối sau hạn

Không lấy hạn cũ để phạt ngay lúc từ chối. Mỗi lần yêu cầu làm lại có hạn mới và một chu kỳ nhắc mới.

| Thời điểm ví dụ       | Xử lý                                               |
| --------------------- | --------------------------------------------------- |
| 11:50                 | Bé nộp trước hạn 12:00; dừng nhắc                   |
| 14:00                 | Phụ huynh từ chối, ghi lý do và chọn hạn làm lại    |
| 15:00                 | Hạn làm lại gợi ý, sau 60 phút                      |
| 15:00 / 15:10 / 15:20 | Nếu chưa nộp lại: nhắc lần 1, 2, 3                  |
| 15:30                 | Vẫn chưa nộp lại và đủ điều kiện gửi nhắc: xét phạt |

- Phụ huynh quyết định ngày và giờ hạn làm lại khi từ chối bài, có thể chọn trong ngày hoặc ngày hôm sau. Hệ thống gợi ý 60 phút sau lúc từ chối để tham khảo; không tự áp dụng hạn gợi ý khi phụ huynh chưa xác nhận.
- Hạn đã chọn phải ở tương lai và phù hợp chính sách giờ ngủ, thời gian thực hiện và chuỗi nhắc. Nếu không hợp lệ, hiển thị lý do và yêu cầu phụ huynh chọn lại; không âm thầm thay hạn.
- Phụ huynh có thể điều chỉnh/gia hạn sau khi đã yêu cầu làm lại, trước khi lượt kết thúc. Khi thay đổi, thông báo bé, vô hiệu hóa lịch nhắc cũ và tính lại lịch theo phiên bản mới như quy tắc gia hạn.
- Gần giờ ngủ thì gợi ý ngày hôm sau, bảo đảm đủ thời gian thực hiện và nhắc.
- Bé nhận lý do từ chối, hạn mới và chính sách sao áp dụng.
- AI từ chối: dùng hạn làm lại mặc định tương tự; nếu AI chuyển sang chờ phụ huynh thì tiếp tục không phạt.
- Bé nộp lại: dừng chuỗi nhắc trong thời gian chờ duyệt.
- Nhiều lần bị từ chối có thể tạo nhiều chu kỳ nhắc; mỗi lượt nhiệm vụ vẫn chỉ có tối đa một lần phạt.
- Lượt của ngày trước được gia hạn sang ngày sau vẫn là lượt cũ, không gộp với nhiệm vụ lặp mới của ngày sau.

## 6. Kết thúc lượt và xử lý sao

### 6.1. Điều kiện phạt

Chỉ phạt khi đồng thời thỏa mãn:

1. Chính sách phạt đang bật cho lượt đó.
2. Là lượt nhiệm vụ thực tế, không phải bản mẫu lịch lặp.
3. Đã đến thời điểm xét phạt và đủ thời gian phản hồi sau lần nhắc cuối.
4. Đủ ba lần nhắc hợp lệ thuộc đúng phiên bản hạn/chu kỳ hiện hành.
5. Bé chưa nộp, không đang chờ duyệt/AI, chưa được duyệt và chưa bị phạt.
6. Nhiệm vụ chưa bị xóa, thay người thực hiện hoặc có thay đổi làm mất hiệu lực lịch cũ.

### 6.2. Số sao và số dư

- Mức phạt dự kiến bằng `starsReward` áp dụng cho lượt nhiệm vụ.
- Cần lưu giá trị chính sách theo lượt và phiên bản; không âm thầm thay mức phạt sau khi đã gửi cảnh báo. Nếu đổi số sao, phải thông báo lại và lập lại chu kỳ phù hợp.
- Bé và phụ huynh thấy lý do, nhiệm vụ, mức dự kiến và mức thực tế trên lịch sử.
- Trừ sao không làm giảm `totalStarsEarned`; giữ đúng ý nghĩa tổng sao từng kiếm được.

**Đã duyệt phương án A — không cho số dư âm:**

Số sao trừ thực tế = giá trị nhỏ hơn giữa mức phạt dự kiến và số dư hiện có tại thời điểm xử lý trong giao dịch. Không phát sinh nợ sao hoặc thu bù khoản thiếu sau này.

| Mức phạt dự kiến | Số dư trước xử lý | Trừ thực tế | Số dư sau xử lý |
| ---------------- | ----------------- | ----------- | --------------- |
| 5 sao            | 8 sao             | 5 sao       | 3 sao           |
| 5 sao            | 5 sao             | 5 sao       | 0 sao           |
| 5 sao            | 2 sao             | 2 sao       | 0 sao           |
| 5 sao            | 0 sao             | 0 sao       | 0 sao           |

Luôn lưu mức phạt dự kiến và thực tế. Khi số dư bằng 0, vẫn lưu kết quả lượt đã bị xử lý, không thử trừ lại khi bé kiếm sao sau này. Cách hiển thị lịch sử mức trừ 0 sẽ chốt ở bước thiết kế; không gọi hàm Ledger hiện tại với amount 0 vì hàm đang yêu cầu số dương.

### 6.3. Trạng thái kết thúc

- Sau khi bị xử lý phạt, lượt kết thúc; không được nộp tiếp để nhận thưởng theo luồng thông thường.
- Đề xuất thêm trạng thái nghiệp vụ như `EXPIRED` kèm kết quả phạt riêng, để phân biệt với `REJECTED` còn được làm lại. Tên enum chính thức sẽ chốt khi thiết kế hợp đồng.
- Đồng bộ trạng thái mới với lọc danh sách, lịch, thống kê, duyệt trực tiếp bởi phụ huynh, sửa/xóa chuỗi và Mobile.
- Nếu sau này cần miễn/hoàn phạt, dùng một hành động được phân quyền và giao dịch bù có truy vết; không sửa/xóa giao dịch phạt cũ. Chức năng này chưa nằm trong phạm vi triển khai cơ bản.

## 7. Thay đổi nhiệm vụ và lịch lặp

- Gia hạn: tăng phiên bản chính sách/hạn, vô hiệu hóa job cũ và tính lại lịch.
- Đổi bé: không gửi nhắc hoặc phạt người cũ; lập chính sách cho người mới với đủ thời gian thực hiện.
- Xóa/hủy: vô hiệu hóa các xử lý chưa thực hiện; không xóa lịch sử sao đã ghi.
- Sửa cả chuỗi hoặc các ngày tiếp theo: tuân thủ `SINGLE`, `ALL_FOLLOWING`, `ALL` hiện có và cơ chế khóa khi sinh lượt.
- Mỗi lượt lặp có hạn, chu kỳ nhắc, trạng thái nộp/duyệt và quyết định phạt riêng.
- Không áp dụng nhắc/phạt trực tiếp lên bản mẫu, không phạt các ngày đã loại trừ hoặc chuỗi đã kết thúc.
- Không tự mở lại lượt đã kết thúc khi phụ huynh sửa mẫu lịch lặp.

## 8. Thiết kế dữ liệu dự kiến

Tên trường/bảng dưới đây là định hướng, chưa phải schema cuối cùng.

| Nhóm                 | Dữ liệu cần có                                                                            |
| -------------------- | ----------------------------------------------------------------------------------------- |
| Cấu hình nhiệm vụ    | Bật/tắt phạt, buổi, hạn cụ thể hoặc giờ kết thúc lặp, phiên bản chính sách                |
| Chính sách theo lượt | Hạn đang áp dụng, sao phạt dự kiến, lịch ba lần nhắc, thời điểm xét phạt                  |
| Chu kỳ làm lại       | Số thứ tự chu kỳ, lý do, hạn mới, nguồn từ chối, thời điểm bắt đầu                        |
| Nộp bài              | Thời điểm nộp cụ thể và trạng thái xử lý liên quan                                        |
| Lần nhắc             | Lượt, phiên bản, chu kỳ, số lần 1–3, thời điểm dự kiến/thực tế, trạng thái và kết quả gửi |
| Quyết định phạt      | Khóa duy nhất theo lượt, thời điểm, mức dự kiến/thực tế, tham chiếu Ledger, kết quả       |
| Thông báo chờ gửi    | Sự kiện bền vững/outbox, retry và thời điểm gửi lại hoặc gửi sau giờ ngủ                  |

- Khóa duy nhất cho lần nhắc: lượt + phiên bản + chu kỳ + số lần.
- Khóa duy nhất cho quyết định phạt: một quyết định phạt cho mỗi lượt; không chỉ dựa vào `referenceId` tự do của Ledger.
- Bổ sung index theo trạng thái và thời điểm xử lý tiếp theo để quét theo lô, tránh quét toàn bảng mỗi phút.
- Kiểm tra quan hệ và tất cả caller trước khi đổi Prisma; thêm migration có timestamp, không sửa migration đã áp dụng.

## 9. Worker, hàng đợi và độ tin cậy thông báo

### 9.1. Trạng thái và retry

- Lưu các trạng thái logic: chờ xử lý, đã nhận xử lý, chờ gửi, gửi được, cần thử lại, bỏ qua, lỗi cần can thiệp.
- Tách ba lần nhắc khỏi số lần retry kỹ thuật.
- Có backoff và giới hạn retry; hết retry phải có trạng thái theo dõi và cảnh báo vận hành/phụ huynh phù hợp.
- Worker phải đọc lại điều kiện trước gửi và trước phạt; job cũ/sai phiên bản được bỏ qua.
- Lưu sự kiện trong database trước khi đưa sang Redis bằng outbox hoặc cơ chế bền vững tương đương; mất Redis không được làm mất lịch hoặc tạo quyết định phạt sai.

### 9.2. Điều kiện tính một lần nhắc hợp lệ

- Đề xuất: dịch vụ push chấp nhận gửi tới ít nhất một thiết bị hợp lệ của đúng bé và ghi được kết quả bền vững.
- Không tính các trường hợp: mock, không có token, đã tắt thông báo, toàn bộ token lỗi hoặc job chỉ vừa được enqueue.
- Không coi push được dịch vụ chấp nhận là bằng chứng bé đã nhận/đọc trên điện thoại. Nếu cần yêu cầu xác nhận nhận/đọc thì phải mở rộng giao thức Mobile riêng.
- Nếu chưa đủ ba lần hợp lệ: hoãn phạt, ghi lý do và báo phụ huynh; không dùng thời điểm dự kiến để giả định đã gửi thành công.
- Sửa `PushService` để trả kết quả có cấu trúc và phân loại lỗi tạm thời/vĩnh viễn, lỗi từng token.
- Dùng ID ổn định để hạn chế trùng job; database là nguồn quyết định nghiệp vụ. Push có thể bị giao trùng do sự cố giữa gửi và ghi kết quả, nên Mobile cần chống hiển thị trùng theo ID thông báo khi phù hợp.

### 9.3. Thông báo và realtime

- Loại sự kiện dự kiến: nhắc quá hạn/sắp hết hạn, yêu cầu làm lại, đã phạt, hoãn phạt do lỗi nhắc.
- Payload có ID nhiệm vụ/lượt, chu kỳ, số lần nhắc, hạn, thời điểm phạt và sao dự kiến/thực tế theo loại.
- Nội dung và bản dịch cho bé/phụ huynh phải thống nhất; không dùng thông báo retry làm tăng số lần nhắc.
- Gửi kết quả phạt và cập nhật realtime sau khi transaction thành công; retry phát thông báo không được trừ sao lại.
- Client reconnect phải tải lại trạng thái qua API, không phụ thuộc duy nhất vào Socket.IO.

## 10. Giao dịch sao và xử lý đồng thời

Trong một transaction PostgreSQL:

1. Xác thực lại lượt, gia đình, bé, phiên bản hạn, chu kỳ, các lần nhắc và trạng thái hiện tại.
2. Khóa/cập nhật có điều kiện để tranh chấp nộp bài, duyệt, gia hạn và phạt chỉ tạo ra một kết quả hợp lệ.
3. Đọc/khóa số dư hoặc dùng cập nhật nguyên tử theo phương án A đã duyệt; tính mức trừ thực tế không vượt quá số dư và tránh đọc số dư rồi trừ không được bảo vệ.
4. Kết thúc lượt, ghi quyết định phạt và cập nhật số dư cùng Ledger `PENALTY` khi có khoản trừ thực tế.
5. Ghi sự kiện chờ thông báo trong cùng transaction.

- Dùng khóa duy nhất database và cơ chế khóa/CAS; Redis lock chỉ hỗ trợ, không thay thế tính đúng đắn ở database.
- Kiểm tra cạnh tranh với đổi quà, chuyển sao, phạt thủ công và duyệt thưởng; thống nhất thứ tự khóa để hạn chế deadlock và định nghĩa retry transaction.
- Retry/timeout sau commit không được tạo khoản phạt thứ hai.
- Giữ phân quyền và phạm vi gia đình từ ngữ cảnh xác thực phía server; không tin `familyId`/`kidId` do client gửi nếu chưa kiểm tra.

## 11. API, Mobile và tài liệu

### Backend API

- Kiểm tra DTO/Zod thực tế trong module trước khi mở rộng.
- Cập nhật tạo một nhiệm vụ, giao nhiều bé, sửa một lượt/cả chuỗi, nộp bài, duyệt/từ chối và lấy danh sách/chi tiết.
- Bổ sung dữ liệu để Mobile hiển thị hạn, số lần nhắc hợp lệ, hạn làm lại, thời điểm xét phạt và kết quả.
- Với yêu cầu từ chối của phụ huynh, nhận ngày giờ hạn làm lại do phụ huynh xác nhận và validate ở server; cập nhật trạng thái từ chối cùng hạn mới trong một giao dịch. Thiết kế riêng cách tương thích caller AI và phụ huynh hiện có, không dùng gợi ý mặc định để thay thế lựa chọn của phụ huynh.
- Cập nhật Swagger và test cùng validation/service/controller, không chỉ thêm trường Prisma.

### Mobile

- Kiểm tra form hiện tại đã cho nhập hạn cụ thể hay chưa; không suy đoán từ backend.
- Form giao/sửa việc: buổi, giờ nhắc tùy chọn, hạn, bật/tắt chế độ phạt và giải thích số sao.
- Màn hình bé: hạn rõ ràng, số lần nhắc, thời gian còn lại đến phạt, trạng thái chờ duyệt/làm lại/kết thúc.
- Màn hình từ chối: lý do, bộ chọn ngày/giờ hạn làm lại có thể chỉnh, hạn gợi ý và cảnh báo giờ ngủ; phụ huynh xác nhận hạn trước khi gửi. Hiển thị hạn đã chọn và hỗ trợ gia hạn khi lượt chưa kết thúc.
- Lịch sử sao: hiển thị nguồn tự động, nhiệm vụ, mức phạt dự kiến và thực tế; số dư không âm theo phương án A đã duyệt.
- Xử lý deep link, push khi app đóng/mở, đổi tài khoản trên cùng thiết bị và tải lại sau realtime.
- Build Backend và xuất Swagger trước khi sinh lại Orval; không sửa tay file generated.

### Tài liệu

- Cập nhật activity/sequence/state diagram cho tạo việc, quá hạn, nộp, duyệt/từ chối và Ledger.
- Bổ sung nhánh vào tài liệu `UC_ChoreApprove`, `UC_ChoreSubmit`, `UC_ChoreAdd`, `UC_ChoreUpdate` khi triển khai.
- Cập nhật module context theo kiến trúc và invariant thực tế; tài liệu không thay thế mã nguồn/tests.

## 12. Các giai đoạn triển khai

| Giai đoạn                | Công việc                                                                                                 | Kết quả cần đạt                            |
| ------------------------ | --------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| 1. Chốt nghiệp vụ        | Duyệt khung giờ, chính sách nhắc, giờ ngủ, làm lại và bật/tắt; áp dụng phương án A đã duyệt khi thiếu sao | Bộ quy tắc thống nhất và ví dụ được duyệt  |
| 2. Rà soát và thiết kế   | Kiểm tra caller Core/Worker/Mobile, chốt dữ liệu, hợp đồng, khóa và migration                             | Thiết kế cụ thể có thể review              |
| 3. Database và Core      | Migration bổ sung, chính sách theo lượt, API hạn và hạn làm lại, Ledger an toàn                           | Giao dịch sao và hợp đồng API hoàn chỉnh   |
| 4. Worker và thông báo   | Lập lịch bền vững, ba lần nhắc, retry, phục hồi, phạt, outbox và realtime                                 | Luồng tự động chịu được lỗi và xử lý trùng |
| 5. Mobile và tài liệu    | Sinh Orval, cập nhật form/màn hình/push, sơ đồ nghiệp vụ                                                  | Luồng phụ huynh và bé sử dụng được         |
| 6. Kiểm thử và phát hành | Test logic, database concurrency, thiết bị thật và bật theo giai đoạn                                     | Đạt tiêu chí nghiệm thu trước bật phạt     |

Không triển khai production hoặc chạy migration có nguy cơ mất dữ liệu trong bước lập kế hoạch này. Không sửa `task.md`, tạo branch, commit hoặc push nếu chưa được yêu cầu.

## 13. Kiểm thử và tiêu chí nghiệm thu

### Nghiệp vụ

- Đúng khung giờ sáng/chiều/tối/bất cứ lúc nào; không tự nhắc lúc 08:00 khi chưa đặt báo thức.
- Hạn riêng ưu tiên hơn hạn mặc định; lịch lặp có hạn đúng từng ngày.
- Đủ ba lần nhắc riêng, đúng khoảng cách; retry không tăng số lần.
- Bé nộp trước hạn hoặc trong khoảng cho phép thì không phạt.
- Không phạt khi chờ duyệt/AI; từ chối sau hạn tạo hạn mới.
- Làm lại nhiều lần, gia hạn qua ngày và nhiệm vụ mới ngày sau không lẫn lượt.
- Gia hạn, đổi bé, đổi sao, xóa và sửa chuỗi vô hiệu hóa lịch cũ đúng.
- Nhiệm vụ sát hạn, khung giờ ngủ, cuối ngày và múi giờ được xử lý rõ.
- Mỗi lượt chỉ bị xử lý phạt một lần; không nộp/duyệt thưởng sau khi kết thúc theo luồng thường.

### Độ tin cậy và database

- Không token, mock, tắt push, lỗi toàn phần/một phần, retry hết và dịch vụ gửi trễ không làm phạt sai.
- Restart, nhiều Worker, job trùng, mất Redis, lỗi sau commit và outbox retry không tạo phạt trùng.
- Nộp/duyệt/gia hạn/xóa đồng thời với phạt có kết quả nhất quán.
- Số dư và Ledger khớp khi cùng lúc đổi quà/chuyển sao/phạt thủ công.
- Kiểm thử khóa duy nhất, rollback và concurrency trên PostgreSQL thật; mock unit test không đủ để kết luận các invariant này.
- Kiểm thử phương án A đã duyệt với số dư 0, thấp hơn, bằng và cao hơn mức phạt; bảo đảm không âm, lưu đúng hai mức dự kiến/thực tế và không thu bù khi bé nhận thêm sao sau này.
- Không lộ dữ liệu giữa gia đình hoặc gửi push nhầm tài khoản trên thiết bị dùng chung.

### Lệnh kiểm tra dự kiến

```powershell
npm run build --workspace=apps/nestjs-core
npm run test --workspace=apps/nestjs-core -- --runInBand
npm run test:e2e --workspace=apps/nestjs-core
npm run build --workspace=apps/nestjs-worker
npm run test --workspace=apps/nestjs-worker -- --runInBand
```

Chạy thêm kiểm tra Mobile theo scripts thực tế sau khi đọc repository. Nếu chạy lint có `--fix`, phải kiểm tra diff. Chỉ xác nhận tích hợp Redis/PostgreSQL/Firebase/AI khi dependency thực sự có và bài kiểm thử đã chạy. Hiện tài liệu này chưa có kết quả chạy các kiểm tra triển khai.

## 14. Migration, phát hành và khôi phục

- Thêm migration timestamp mới, ưu tiên bổ sung schema để code cũ còn hoạt động; kiểm tra tác động enum/trạng thái mới với các client trước khi ghi dữ liệu đó.
- Nhiệm vụ cũ mặc định tắt phạt; không quét quá khứ để phạt hàng loạt. Phụ huynh chủ động bật với hạn mới hợp lệ.
- Sao chép cấu hình vào lượt lặp mới; không âm thầm áp dụng chính sách mới lên lượt đã được cảnh báo theo chính sách khác.
- Thứ tự dự kiến: migrate schema bổ sung → Core/Worker tương thích nhưng tính năng tắt → Swagger/Orval/Mobile → kiểm chứng staging → bật từng giai đoạn.
- Theo dõi job lỗi, lượt hoãn phạt, độ trễ nhắc, số phạt trùng bị chặn và đối soát Ledger.
- Nếu có lỗi: tắt lập lịch/phạt mới và vô hiệu hóa job đang chờ theo phiên bản, giữ dữ liệu và Ledger.
- Không drop bảng/cột/enum có dữ liệu hoặc quay về binary không hiểu trạng thái mới một cách mù quáng. Ưu tiên bản sửa tương thích và kế hoạch đọc dữ liệu cũ/mới.
- Nếu có phạt sai, khôi phục bằng giao dịch bù đã đối soát và được phân quyền, giữ liên kết giao dịch gốc; không xóa lịch sử.

## 15. Trạng thái quyết định và các mục còn cần duyệt

| STT | Nội dung                         | Đề xuất hiện tại                                                                                                                                             |
| --- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Khung giờ theo buổi              | Sáng 08:00–12:00, chiều 12:00–18:00, tối 18:00–21:00, bất cứ lúc nào hết ngày                                                                                |
| 2   | Số lần và khoảng cách nhắc       | Ba lần nghiệp vụ, cách nhau tối thiểu 10 phút                                                                                                                |
| 3   | Sáng/chiều                       | Nhắc sau hạn tại +0/+10/+20 phút, xét phạt +30 phút                                                                                                          |
| 4   | Tối/bất cứ lúc nào               | Nhắc 20:30/20:40/20:50; xét phạt lúc 21:00 hoặc cuối ngày tương ứng                                                                                          |
| 5   | Giờ ngủ, hạn riêng, giao sát hạn | Không gửi push trong giờ ngủ; dời lịch/hạn hoặc không phạt nếu không đủ thời gian; cần chốt khung cụ thể                                                     |
| 6   | Bị từ chối                       | **Đã xác nhận:** phụ huynh chọn/điều chỉnh ngày giờ hạn làm lại. Gợi ý thêm 60 phút và khung giờ ngủ vẫn chờ duyệt; không tự áp dụng gợi ý khi chưa xác nhận |
| 7   | Thiếu sao                        | **Đã duyệt A:** trừ tối đa số dư hiện có, không cho âm; lưu mức phạt dự kiến/thực tế, không phát sinh nợ hoặc thu bù                                         |
| 8   | Điều kiện đủ lần nhắc            | Ít nhất một thiết bị hợp lệ được dịch vụ push chấp nhận; chưa chứng minh bé đã đọc                                                                           |
| 9   | Sau phạt                         | Kết thúc lượt, không nộp tiếp để nhận thưởng; hoàn/miễn phạt là mở rộng riêng                                                                                |
| 10  | Cách bật tính năng               | Phụ huynh chủ động bật theo nhiệm vụ; nhiệm vụ cũ mặc định tắt                                                                                               |

Phương án A đã được duyệt và là yêu cầu triển khai. Sau khi duyệt các mục còn mở mới chốt schema, hợp đồng và triển khai. Các phương án còn mở phải được phản ánh đúng trong code và nghiệm thu, không tự coi giá trị đề xuất là đã được chấp thuận.
