# Đề tài và yêu cầu

**Dự án cá nhân CSE3045 · Cập nhật 04/12/2026**

## 1. Chọn bài toán

Bài toán được giao qua brief là đặt chỗ học tại thư viện trường. Nhu cầu giả định theo brief gồm biết ghế còn trống cả buổi, xem đúng ảnh trước khi đến và tránh trùng giữa người đặt online và người đến quầy. Đây là giả thiết thiết kế. Hồ sơ hiện chưa có phỏng vấn, thống kê sử dụng hoặc kết quả khảo sát tại một thư viện cụ thể.

| Phương án cân nhắc khi lập hồ sơ | Giá trị | Chi phí và ràng buộc |
| --- | --- | --- |
| Trang xem chỗ theo giờ | Dễ công bố sơ đồ, tiện ích và hình ảnh | Dữ liệu chỉ hữu ích khi có nguồn cập nhật lịch đáng tin cậy |
| Công cụ xếp chỗ tại quầy | Tập trung quy trình thủ thư và check-in | Sinh viên chưa chủ động giữ ghế khi học theo ca |
| Một hệ thống đặt online và xếp trực tiếp | Hai nhóm cùng làm việc trên một lịch, kiểm chứng được xung đột | Cần phân quyền, trạng thái và xử lý đồng thời |

Phương án thứ ba khớp brief và có thể nghiệm thu bằng hai tài khoản và hai phiên trình duyệt trên một máy. Bản thử dùng dữ liệu mẫu để không cần thông tin sinh viên thật.

## 2. Mục tiêu và phạm vi

- Sinh viên tìm ghế theo tầng, khu và tiện ích, kiểm tra mã với ảnh, rồi đặt theo ngày và khoảng giờ.
- Thủ thư dùng cùng dữ liệu để xếp khách, xử lý check-in, đổi chỗ và tạm ngưng.
- Quản trị viên thiết lập vị trí, ảnh, tài khoản, giờ phục vụ và quy định.
- Mở rộng sau luồng chính gồm QR, hàng chờ, thông báo trong ứng dụng, yêu thích, báo sự cố, phòng nhóm và CSV.
- Ảnh thật từng chỗ, SSO trường, email trường và phục vụ công khai thuộc phạm vi triển khai thật. Bản thử có ảnh minh họa và tài khoản dữ liệu mẫu.

## 3. User story và tiêu chí chấp nhận

| ID | Vai trò và mục đích | Ưu tiên | Điều kiện chấp nhận |
| --- | --- | --- | --- |
| US-01 | Sinh viên chọn vị trí phù hợp trên điện thoại | P0 | Đổi tầng/khu và bấm ghế hiện đúng mã, ảnh có nhãn, tiện ích, trạng thái của cả khoảng |
| US-02 | Sinh viên giữ chỗ hoặc bỏ lượt khi đổi kế hoạch | P0 | Xác nhận sau phản hồi máy chủ, danh sách cá nhân hiển thị lượt, hủy trước giờ giải phóng ghế |
| US-03 | Thủ thư xếp người đến trực tiếp và hỗ trợ check-in | P0 | Tạo lượt sử dụng tức thời từ cùng lịch, bản đồ phiên sinh viên cập nhật qua SSE |
| US-04 | Người đến sau tìm ghế khi có xung đột | P0 | Một yêu cầu giao nhau thành công, yêu cầu kia nhận 409, ghế trống thay thế cùng khu nếu có; lượt liền nhau hợp lệ |
| US-05 | Thư viện sử dụng hiệu quả giờ đã giữ | P0 | Quá hạn tự giải phóng, trả sớm mở phần còn lại, gia hạn trùng bị từ chối |
| US-06 | Sinh viên quản lý lịch của mình mà vẫn giữ riêng tư | P0 | API bản đồ không trả thông tin người giữ ghế, sinh viên khác không xem hoặc sửa lượt riêng |
| US-07 | Nhân viên giữ lịch phù hợp điều kiện vận hành | P0 | Chặn đặt ngoài giờ, ngày nghỉ, khoảng tạm ngưng; ảnh được kiểm tra trước khi mở ghế mới |
| US-08 | Thủ thư đổi chỗ khi có lý do vận hành | P0 | Lỗi ở chỗ đích khiến giao dịch quay lui và giữ lượt gốc; ghi lịch sử nếu thành công |
| US-09 | Sinh viên tìm lại chỗ thích, chờ ghế và check-in QR | P1 | Lưu yêu thích, thông báo khi được giữ chỗ, chỉ chủ tài khoản đúng khung giờ xác nhận được |
| US-10 | Thủ thư theo dõi phòng, sự cố và thống kê | P1 | Phòng từ chối vượt sức chứa, sự cố quản lý theo quyền, CSV xuất được theo khoảng ngày |

P0 là luồng cốt lõi để demo. P1 là chức năng mở rộng có kiểm thử riêng. Kết quả và phần chưa xác minh nằm ở [TEST-REPORT](TEST-REPORT.md).

## 4. Ràng buộc phi chức năng

| Chủ đề | Tiêu chí |
| --- | --- |
| Tính nhất quán | SQLite từ chối xung đột ghế và tài khoản khi ghi. Hai khoảng có chung mốc cuối–đầu được phép |
| Thời gian và lỗi mạng | Dùng giờ Việt Nam khi hiển thị; làm mới dữ liệu khi SSE kết nối lại; ghi thành công dựa trên HTTP |
| Riêng tư | Hạn chế dữ liệu khách; dùng bản demo giả lập; tách API cá nhân và nhân viên |
| Khả dụng | Trạng thái có nhãn chữ và màu; luồng đã thử ở viewport 390 px và 1440 px |
| Vận hành | Bản thử cài từ lockfile, khởi tạo SQLite tự động, chạy nền để xử lý quá hạn |
| Hiệu năng | Mục tiêu bản thử là hai phiên hoạt động đồng thời. Độ trễ mục tiêu và tải toàn thư viện chưa được đo |
| Cấu hình | Mặc định 7 ngày, bước 30 phút, lượt 30–240 phút, hết hạn check-in sau 15 phút |
