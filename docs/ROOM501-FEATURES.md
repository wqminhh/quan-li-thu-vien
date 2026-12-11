# Bằng chứng nâng cấp Phòng 501

> Nhật ký kiểm thử của các mốc trước 11/12/2026. Số ca và ảnh trong tài liệu này thuộc lần chạy khi đó; bản nộp hiện hành dùng [TEST-REPORT](TEST-REPORT.md) và [log 11/12](evidence/2026-12-11/).

## Hàng đợi xử lý tại quầy

Demo dùng hai phiên thủ thư và một phiên sinh viên với giờ Việt Nam giả lập. Tạo lượt 09:00–10:00, để đồng hồ qua 09:15 rồi vào **Điều phối → Cần xử lý → Hủy chỗ quá hạn** và xác nhận. Lượt biến mất ở cả hai phiên thủ thư. Sinh viên khác đặt thành công phần 09:30–10:00.

Từ màn hình Điều phối đang mở, với đúng một lượt quá hạn cần xử lý, luồng chuông cũ có 4 thao tác bấm: mở chuông, mở lượt, bấm hủy, xác nhận. Luồng hàng đợi có 3 thao tác: bấm Cần xử lý, bấm hủy, xác nhận. Đây là số thao tác của kịch bản demo, chưa có số đo từ thủ thư thực tế.

Bằng chứng tại ca `hàng đợi tại quầy chuyển nhóm theo đồng hồ và dùng đúng quyền xử lý` và ảnh `dispatch-queue.png` do `node scripts/check-browser.mjs` tạo trong thư mục `shots`. Cả 16 ca API và luồng Chrome đạt ở mốc này.

## Sinh viên đổi ghế hoặc giờ

Demo hai sinh viên cùng giữ chỗ vào 09:00–10:00. Cả hai mở **Chỗ của tôi → Đổi ghế hoặc giờ**, cùng chọn một ghế trống và xác nhận. Một yêu cầu thành công, yêu cầu còn lại nhận xung đột và giữ nguyên lượt cũ. Cho người thành công đổi sang 09:30–10:30 để thấy lượt trở về **Chờ duyệt**, hạn mới được lưu và nhân viên nhận thông báo.

Đổi ghế cùng giờ giữ kết quả duyệt. Ca `hai sinh viên đổi ghế đồng thời, giữ lượt khi xung đột và duyệt lại khi đổi giờ` xác nhận các quy tắc trên. Ảnh `reschedule-booking.png` ghi màn hình đối chiếu trên điện thoại. Cả 17 ca API và luồng Chrome đạt ở mốc này.

## Biểu đồ giờ cao điểm

Vào **Điều phối → Thống kê sử dụng**, chọn ngày 08–09/12/2026 trong kịch bản giả lập của Chrome. Một ghế dãy A bị tạm ngưng vào 09:00 ngày đầu. Khung 09:00–10:00 có 60/1.260 phút sử dụng ở dãy A và 30/2.640 phút ở dãy B. Biểu đồ hiển thị lần lượt 4,8% và 1,1%, với tỷ lệ cả phòng là 90/3.900 phút, tức 2,3%. Ca Chrome đối chiếu số phút và tỷ lệ với CSV, kiểm tra khoảng ngày trống và tạo ảnh `peak-hours-room501.png`. Cả 17 ca API và luồng Chrome đạt.

Số liệu demo là dữ liệu giả lập. Báo cáo lịch sử tính công suất theo giờ mở cửa, sơ đồ ghế đang công bố và lượt tạm ngưng trong dữ liệu hiện có. Chưa đo số thao tác với thủ thư thực tế hoặc làm nghiệm thu trên hạ tầng của trường.

## Quá hạn và danh sách chờ ghế cá nhân

Tạo hai lượt 12:00–13:00 và 13:00–13:30, điền các ghế còn lại ở dãy A, rồi dùng tài khoản khác tham gia danh sách chờ cho cả hai khung. Với hạn check-in mặc định 15 phút, thủ thư thấy lượt đầu quá hạn lúc 12:15 và thời điểm tự giải phóng 12:20. Khi đồng hồ đến 12:20, ghế được giải phóng và người chờ có thể nhận 12:30–13:00. Lượt chờ khung 13:00–13:30 kết thúc với lý do phần còn lại không đủ thời lượng tối thiểu.

Ca API kiểm tra thông báo chỉ gửi một lần, danh sách chờ đủ hoặc thiếu thời gian, hơn 120 phút đặt ghế trong một ngày, giữ lịch sử phòng nhóm cũ và xử lý ngay lúc khởi động lại. Ca Chrome đóng luồng SSE trong lúc trạng thái thay đổi, rồi kiểm tra trình duyệt tải lại khi kết nối và chụp ảnh `seat-waitlist-expired.png`. Kết quả cục bộ đạt 22/22 ca API và luồng Chrome. Chưa thử trên hạ tầng trường.
