# Rủi ro, chất lượng và cấu hình

**Cập nhật 04/12/2026.** Xác suất và tác động là đánh giá định tính cho bản thử.

| ID | Rủi ro / dấu hiệu | Xác suất / tác động | Ứng phó và bằng chứng |
| --- | --- | --- | --- |
| R01 | Hai yêu cầu nhìn cùng ghế còn trống | Cao / Cao | Trigger SQLite kiểm tra khi ghi; thử hai sinh viên, sinh viên với thủ thư và kết nối SQLite độc lập |
| R02 | Mất SSE hoặc proxy giữ luồng cập nhật | Trung bình / Cao | EventSource tự nối lại và tải lại; kiểm tra API SSE, thử cục bộ hai phiên; tắt buffering khi triển khai thật |
| R03 | Máy chủ dừng, quá hạn chưa cập nhật ngay | Trung bình / Cao | Quá hạn theo đồng hồ máy chủ và quét nền sau khi tiến trình chạy lại; dùng ổ dữ liệu bền vững |
| R04 | Nhầm múi giờ, ngày nghỉ hoặc giới hạn | Trung bình / Cao | UTC tính mốc, hiển thị Asia/Ho_Chi_Minh, ca biên kiểm giờ đóng và chuỗi khoảng liền nhau |
| R05 | Lộ danh tính, QR bị chụp hoặc tài khoản thử dùng nhầm | Trung bình / Cao | Quyền tại API, QR kiểm tài khoản/ghế/giờ, không đưa dữ liệu thật vào demo. QR in tĩnh cần kiểm soát ảnh chia sẻ |
| R06 | Ảnh minh họa bị hiểu là ảnh thật | Trung bình / Trung bình | Gắn nhãn trong giao diện. Khi triển khai thật, tải và đối chiếu ảnh với mã ghế trước khi mở |
| R07 | Cấu hình giờ và chỗ thay đổi làm lệch thống kê lịch sử | Trung bình / Trung bình | Ghi rõ mẫu số dùng cấu hình hiện tại; triển khai thật cần lịch sử cấu hình nếu so sánh các giai đoạn |
| R08 | Yêu cầu lịch sử 4 tuần và quyền chấm chưa đủ | Cao / Cao | Giữ ngày mốc thật, hồ sơ truy vết và tag cục bộ. Chủ kho xác nhận quyền người chấm và bổ sung log thật còn thiếu |
| R09 | Giao diện và API chạy cục bộ, tải trường chưa đo | Trung bình / Cao | Đo ở hạ tầng trường trước mở rộng. Theo dõi lỗi HTTP 409 và thời gian giữ kết nối, tránh suy diễn từ 2 phiên thử |
| R10 | Tích hợp SSO/email sai quyền hoặc liên kết QR sai host | Trung bình / Cao | Chỉ bật khi có cấu hình môi trường được xác nhận. Kiểm tra HTTPS và `PUBLIC_ORIGIN` trước in; thử bên nhận email |

## Theo dõi và kiểm soát

- Nghiệm thu P0 bằng truy vết [yêu cầu → ca thử → kết quả](TEST-REPORT.md). Mỗi lỗi mới ghi bước tái hiện, kết quả mong đợi, kết quả thật và commit sửa nếu có.
- Thay đổi quy tắc lịch cần kiểm tra API, SQLite và phiên trình duyệt mở sẵn. Thay đổi thời gian cần thử ranh giới đóng cửa, mốc bắt đầu và hết hạn.
- Tệp mẫu môi trường, schema, lockfile, test và phiên bản bàn giao nằm trong Git. Tệp SQLite và thông tin xác thực triển khai nằm ngoài Git.
- Kế hoạch sao lưu dùng cơ chế backup SQLite hoặc dừng dịch vụ rồi sao chép dữ liệu theo README. Việc khôi phục trong hạ tầng trường còn cần chạy thử.
