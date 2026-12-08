# Bằng chứng nâng cấp Phòng 501

## Hàng đợi xử lý tại quầy

Demo dùng hai phiên thủ thư và một phiên sinh viên với giờ Việt Nam giả lập. Tạo lượt 09:00–10:00, để đồng hồ qua 09:15 rồi vào **Điều phối → Cần xử lý → Hủy chỗ quá hạn** và xác nhận. Lượt biến mất ở cả hai phiên thủ thư. Sinh viên khác đặt thành công phần 09:30–10:00.

Từ màn hình Điều phối đang mở, với đúng một lượt quá hạn cần xử lý, luồng chuông cũ có 4 thao tác bấm: mở chuông, mở lượt, bấm hủy, xác nhận. Luồng hàng đợi có 3 thao tác: bấm Cần xử lý, bấm hủy, xác nhận. Đây là số thao tác của kịch bản demo, chưa có số đo từ thủ thư thực tế.

Bằng chứng tại ca `hàng đợi tại quầy chuyển nhóm theo đồng hồ và dùng đúng quyền xử lý` và ảnh `dispatch-queue.png` do `node scripts/check-browser.mjs` tạo trong thư mục `shots`. Cả 16 ca API và luồng Chrome đạt ở mốc này.
