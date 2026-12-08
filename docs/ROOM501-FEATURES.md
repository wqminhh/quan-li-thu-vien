# Bằng chứng nâng cấp Phòng 501

## Hàng đợi xử lý tại quầy

Demo dùng hai phiên thủ thư và một phiên sinh viên với giờ Việt Nam giả lập. Tạo lượt 09:00–10:00, để đồng hồ qua 09:15 rồi vào **Điều phối → Cần xử lý → Hủy chỗ quá hạn** và xác nhận. Lượt biến mất ở cả hai phiên thủ thư. Sinh viên khác đặt thành công phần 09:30–10:00.

Từ màn hình Điều phối đang mở, với đúng một lượt quá hạn cần xử lý, luồng chuông cũ có 4 thao tác bấm: mở chuông, mở lượt, bấm hủy, xác nhận. Luồng hàng đợi có 3 thao tác: bấm Cần xử lý, bấm hủy, xác nhận. Đây là số thao tác của kịch bản demo, chưa có số đo từ thủ thư thực tế.

Bằng chứng tại ca `hàng đợi tại quầy chuyển nhóm theo đồng hồ và dùng đúng quyền xử lý` và ảnh `dispatch-queue.png` do `node scripts/check-browser.mjs` tạo trong thư mục `shots`. Cả 16 ca API và luồng Chrome đạt ở mốc này.

## Sinh viên đổi ghế hoặc giờ

Demo hai sinh viên cùng giữ chỗ vào 09:00–10:00. Cả hai mở **Chỗ của tôi → Đổi ghế hoặc giờ**, cùng chọn một ghế trống và xác nhận. Một yêu cầu thành công, yêu cầu còn lại nhận xung đột và giữ nguyên lượt cũ. Cho người thành công đổi sang 09:30–10:30 để thấy lượt trở về **Chờ duyệt**, hạn mới được lưu và nhân viên nhận thông báo.

Đổi ghế cùng giờ giữ kết quả duyệt. Ca `hai sinh viên đổi ghế đồng thời, giữ lượt khi xung đột và duyệt lại khi đổi giờ` xác nhận các quy tắc trên. Ảnh `reschedule-booking.png` ghi màn hình đối chiếu trên điện thoại. Cả 17 ca API và luồng Chrome đạt ở mốc này.
