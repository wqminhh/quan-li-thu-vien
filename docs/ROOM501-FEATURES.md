# Bằng chứng nâng cấp Phòng 501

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

## Đặt và bảo trì phòng nhóm

Phòng nhóm dùng cùng giao dịch SQLite và quy tắc chống trùng với ghế. Hạn mức đặt online là 120 phút mỗi ngày cho một sinh viên trên tất cả phòng nhóm. Mốc đặt trước là 7 ngày hoặc ít hơn nếu thư viện cấu hình ngắn hơn. Phòng 501 vẫn dùng sơ đồ 33 ghế đã xác nhận. Phòng nhóm chỉ hiện khi quản trị công bố một phòng đã cấu hình.

Kịch bản demo dùng hai phòng nhóm giả lập. Sinh viên 1 đặt phòng 12:00–13:00 nhưng không đến. Sinh viên 2 vào danh sách chờ trước 12:00 và được mời lúc 12:15 để nhận 12:30–13:00. Sau khi nhận, lượt vẫn cần duyệt theo quy trình hiện tại. Tiếp theo, nhân viên lên lịch sửa máy lạnh trong khung đó, xem lượt bị ảnh hưởng và chọn phòng thay thế đủ sức chứa. Nếu lựa chọn đã bận, giao dịch từ chối và giữ các lượt cũ để nhân viên xem lại.

Luồng phòng nhóm dùng thông báo trong web. Danh sách chờ theo phòng đã chọn, và phần giờ lẻ không đủ thời lượng tối thiểu sẽ không được mời. Nếu đang có người sử dụng phòng, thủ thư cần kết thúc lượt đang dùng trước khi khóa phòng.

Kết quả cục bộ đạt 20/20 ca API. Các ca mới kiểm tra hai người tranh một phòng, hạn mức và mốc 7 ngày, tự giải phóng rồi mời nhận phần giờ còn lại, và ghi nhận bảo trì nguyên tử khi phương án bị xung đột. Chrome xác nhận luồng từ nút danh sách chờ đến chuyển phòng không cần tải lại trang, tạo ảnh `room-maintenance.png` trong `shots`.
