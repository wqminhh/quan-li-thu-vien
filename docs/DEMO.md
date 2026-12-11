# Kịch bản trình bày và hỏi đáp

**Kịch bản thử cho mã ứng dụng hiện tại; chưa chốt tag nộp.** Tài liệu trình chiếu trong [submission](submission/README.md) thuộc mốc cũ, sẽ cập nhật sau khi hoàn tất ứng dụng. Thời lượng trình bày theo thông báo của học phần.

## Chuẩn bị

Checkout commit trình bày sau khi chốt, chạy `npm ci`, rồi `npm run dev:demo` (dùng `data-demo/` riêng). Lấy mật khẩu được tạo cho lần chạy này từ terminal; chọn tài khoản thử trong giao diện rồi nhập mật khẩu đó. Mở một phiên sinh viên, một phiên thủ thư và một phiên kỹ thuật. Không dùng dữ liệu cá nhân thật khi diễn tập. Trình bày rõ ảnh ghế/dụng cụ là tùy chọn; SSO và hạ tầng trường chưa xác minh.

| Bước | Thao tác | Bằng chứng muốn chỉ ra |
| ---: | --- | --- |
| 1 | Giới thiệu hai phòng, hai luồng đặt ghế và Phòng kỹ thuật | Phạm vi là **từng ghế**, không đặt cả phòng |
| 2 | Sinh viên chuyển Phòng 501 ↔ 512, chọn giờ và một ghế | 33/35 vị trí, mã và trạng thái theo cả khung |
| 3 | Xác nhận mã/phòng/giờ rồi đặt; mở Chỗ của tôi | HTTP thành công, lịch riêng hiện đúng |
| 4 | Thủ thư mở Cần xử lý, duyệt rồi xác nhận có mặt | Hai thao tác khác nhau; sinh viên thấy cập nhật SSE |
| 5 | Hai yêu cầu cùng ghế hoặc đổi sang ghế bận | Chỉ một thắng; lỗi 409 giữ lượt cũ |
| 6 | Sinh viên gửi yêu cầu mượn; nhân viên kỹ thuật duyệt/giao/trả | Số lượng và quyền kỹ thuật; thủ thư không có quyền |
| 7 | Mở log no-show, danh sách chờ và biểu đồ/CSV | Cùng quy tắc thời gian, số phút và dữ liệu |
| 8 | Trình bày kiến trúc, kế hoạch so với thực tế, hạn chế | Chỉ vào `PLAN.md`, `RISKS.md`, `TEST-REPORT.md` |

## Câu hỏi cần trả lời được

1. Vì sao SQLite chặn trùng lúc ghi? Giải thích khoảng nửa mở và hai phiên thấy dữ liệu cũ.
2. Duyệt ghế khác xác nhận có mặt thế nào? Chỉ `booking_approvals`, `visits`, `checkin_deadline`.
3. Máy chủ dừng lúc quá hạn thì sao? Chỉ đường quét ngay sau khởi động và giới hạn vận hành.
4. SSE truyền gì? Revision, client tải lại API theo quyền; không phát danh tính qua stream.
5. Vì sao tách Phòng kỹ thuật? Chỉ các endpoint dụng cụ và ca quyền 403.
6. Kế hoạch 4 tuần có đúng thực tế không? Trình bày snapshot 04/12 và các mốc 07–11/12, không nhận đã có lịch sử trước đó.
7. Mã tài sản trong DB gắn với đồ thật thế nào? Cần đối chiếu và dán nhãn; số lượng đã được chủ dự án cung cấp.

## Phần mới cần trình bày

1. Kỹ thuật mở **Mượn dụng cụ**: bốn thẻ loại, số còn/tổng; nhập tên và số lượng, không nhập mã món. Kiểm tổng tăng đúng và sinh viên gửi yêu cầu.
2. Kỹ thuật mở **Lịch sử sử dụng** theo ngày: thấy sinh viên/mã ghế, không có nút sửa; thử API đổi lượt trả 404. Thủ thư vẫn xem lịch ở Điều phối.
3. Mô tả **Quên mật khẩu**: chức năng hiện khi có email gateway; ca tự động dùng gateway thử, chưa gửi mail trường.
4. Nếu giảng viên hỏi bốn tuần: mở PLAN, chỉ ra snapshot 04/12 và các mốc thật, không nói có lịch sử trước đó.
