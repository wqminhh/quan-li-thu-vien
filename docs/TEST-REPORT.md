# Kiểm thử và tự nghiệm thu

## Bổ sung tại v1.0.1-cse3045

| Ca | Yêu cầu | Kết quả |
| --- | --- | --- |
| T08 | US-01a / FR-01 | Trước sửa, 09:30 vẫn xuất hiện cho lượt 60 phút dù ghế bận từ 10:00. Sau sửa, 09:30 chỉ xuất hiện khi chọn 30 phút. Ca kiểm thêm giờ liền kề, mốc đóng cửa và ngày nghỉ. |
| B01 mở rộng | FR-02 / NFR-01 | Khi cố tình trì hoãn phản hồi, bản đồ báo bận và nút đặt bị khóa. Chọn 09:30 giữ 30 phút, sơ đồ và hộp xác nhận cùng hiện 09:30–10:00. Hai phiên vẫn đồng bộ qua SSE. |

Đã chạy lại **8/8 ca API và SQLite**, cùng bài kiểm Chrome hai phiên ở 390 px và 1440 px. Bằng chứng riêng của bản cải tiến gồm [T08 trước khi sửa](evidence/cse3045-1.0.1/t08-before.txt), [log API sau sửa](evidence/cse3045-1.0.1/api-tests.txt), [log trình duyệt](evidence/cse3045-1.0.1/browser-check.txt), [phiên sinh viên](evidence/cse3045-1.0.1/student-realtime.png) và [phiên thủ thư](evidence/cse3045-1.0.1/staff-dispatch.png).

## Mốc kiểm chứng gốc v1.0.0-cse3045

**Ngày chạy 04/12/2026 · Node.js 26.9.0 · Windows**. Ca tự động sử dụng ngày và giờ cố định trong cơ sở dữ liệu thử. Ngày hiển thị trong ảnh thuộc fixture, ngày chạy ở đầu log.

| Ca | Yêu cầu | Kiểm chứng | Kết quả |
| --- | --- | --- | --- |
| T01 | US-02, US-04, US-06 | Hai sinh viên giữ cùng ghế. Một 201, một 409 có gợi ý. Lượt liền kề được tạo. Thử sửa/xem lịch người khác, hủy và kiểm release | Đạt |
| T02 | US-03, US-04 | Lượt online và trực tiếp cạnh tranh. Đọc SSE trước/sau ghi, kết nối lại và truy vấn trạng thái | Đạt |
| T03 | US-05, US-08 | Thử gia hạn đụng lượt kế, check-in, chuyển sang ghế bận, chuyển thành công, trả sớm và hết hạn tự động | Đạt |
| T04 | US-07 | Giờ đóng, ngày nghỉ, tạm ngưng, quyền quản trị, tải ảnh và mở ghế | Đạt |
| T05 | US-04 | Tạo và sửa từ kết nối SQLite độc lập; trigger từ chối giao nhau | Đạt |
| T06 | US-09 | Hàng chờ theo thứ tự, giữ chỗ, thông báo, quyền xác nhận và yêu thích | Đạt |
| T07 | US-09, US-10 | Phòng quá sức chứa, mã QR trước giờ/sai tài khoản, sự cố, quyền thống kê, dữ liệu phút và CSV | Đạt |
| B01 | US-01, US-02, US-03, US-06 | Chrome 390/1440 px. Sinh viên xem ảnh theo mã, xác nhận và thấy lịch. Thủ thư xếp ghế khác, phiên sinh viên hiện đang sử dụng qua SSE, kiểm quyền UI quản trị | Đạt |

## Log và bằng chứng

- [Log API](evidence/api-tests.txt) và [mã kiểm thử](../test/library.test.mjs).
- [Log Chrome](evidence/browser-check.txt) và [script kiểm thử trình duyệt](../scripts/check-browser.mjs).
- [Sơ đồ sinh viên sau cập nhật](evidence/student-realtime.png) và [phiên điều phối](evidence/staff-dispatch.png). Tất cả tài khoản và dữ liệu trong ảnh là demo.

## Sai lệch và thử lại

| Hiện tượng đã ghi nhận | Chẩn đoán | Bằng chứng xử lý |
| --- | --- | --- |
| Kiểm thử localhost trong sandbox ban đầu trả EACCES | Tiến trình thử bị chặn kết nối loopback | Chạy lại với quyền loopback được phép; log API cuối đạt |
| Phép đo ban đầu so scrollWidth desktop với 1440 px, kết quả 1425 px | Thanh cuộn Windows chiếm 15 px. Phép đo không phân biệt thanh cuộn dọc với tràn ngang | So scrollWidth với clientWidth ở desktop, lần chạy cuối đạt |
| Cùng ghế, thời gian giao nhau | Hành vi biên cần từ chối khi ghi | T01/T02/T05 ghi nhận 409 hoặc trigger chặn. T01 và T05 xác nhận lượt liền nhau vẫn hợp lệ |

## Ngoài phạm vi xác minh

Điện thoại thật, SSO và cổng email trường, tải nhiều người dùng, proxy/HTTPS trên máy chủ thật, ảnh thật từng chỗ và hồi phục sao lưu trên hạ tầng trường. Ca T02 kiểm kết nối lại API trên localhost. B01 kiểm cập nhật trên hai phiên đang mở. Kết quả chỉ áp dụng bản và điều kiện thử nêu trên.
