# Đề tài, yêu cầu và tiêu chí nghiệm thu

**Cập nhật 11/12/2026 · CSE3045 · ứng dụng 1.0.2 · chưa chốt bản nộp.** Hệ thống đặt **từng chỗ ngồi** tại Phòng 501 và Phòng căn tin 512 của VJU, cùng mượn dụng cụ tại Phòng kỹ thuật. Không có thao tác đặt độc quyền cả phòng.

## 1. Ý tưởng: đã xác nhận và giả định

| Nguồn | Nội dung | Mức tin cậy |
| --- | --- | --- |
| Yêu cầu trực tiếp của chủ dự án | Một tầng; Phòng 501 có 33 ghế theo dãy A/B; Phòng 512 có 35 vị trí theo sơ đồ phác thảo; bốn loại dụng cụ với số lượng 20/10/10/20; không cần ảnh ghế và dụng cụ | Đã được chủ dự án xác nhận trong hội thoại, chưa có biên bản khảo sát tại phòng |
| Yêu cầu trực tiếp của chủ dự án | Sinh viên đặt từng ghế; thủ thư duyệt và xác nhận đến riêng; kỹ thuật quản lý dụng cụ theo tên và số lượng, xem lịch sử chỗ ngồi chỉ đọc | Đã xác nhận trong hội thoại |
| Giả định triển khai | Có hạ tầng Node.js chạy liên tục, email gateway của trường, HTTPS và người quản trị thực | Chưa được trường xác nhận hoặc cấp cấu hình |
| Giả định hiệu quả | Sơ đồ và hàng đợi giảm hỏi tại quầy, giảm tranh chỗ | Chưa đo với người dùng thật |

Ba hướng đã cân nhắc: chỉ công bố sơ đồ, chỉ xếp tại quầy, hoặc dùng một lịch chung cho đặt online và trực tiếp. Chọn hướng thứ ba vì đáp ứng hai kênh và có thể thử chống trùng bằng SQLite. Mượn dụng cụ được bổ sung theo yêu cầu sau khi luồng ghế chạy. Đây là yêu cầu của chủ dự án, **không phải kết quả khảo sát sinh viên/thủ thư**.

## 2. Bên liên quan và phạm vi

| Vai trò | Công việc | Dữ liệu được xem |
| --- | --- | --- |
| Sinh viên | Xem sơ đồ, đặt/đổi/hủy/gia hạn/trả ghế, yêu cầu mượn, xem lịch và thông báo | Lượt của mình; sơ đồ không lộ danh tính người khác |
| Thủ thư | Duyệt, xác nhận có mặt, xếp trực tiếp, xử lý quá hạn/tạm ngưng, xem lịch theo ngày | Lịch ghế và thông tin cần nhận diện |
| Phòng kỹ thuật | Thêm loại/số lượng, duyệt/giao/trả dụng cụ, xem lịch ghế theo ngày ở chế độ chỉ đọc | Lượt mượn của sinh viên và lịch ghế; không sửa ghế |
| Quản trị | Cấu hình phòng, ghế, nhân viên, giờ và quy định; có quyền dụng cụ | Dữ liệu quản trị |

Phòng 501: A01–A11 gần cửa sổ, B01–B22 trong phòng. Phòng 512: 11 chỗ dãy cửa sổ và 24 chỗ quanh sáu bàn. Số ghế 512 theo xác nhận chủ dự án; vị trí thực tế chưa được kiểm đếm độc lập. Ảnh là tùy chọn. Mã món dụng cụ chỉ là khóa nội bộ của SQLite, không hiển thị trên giao diện.

Mục tiêu đo lường, ranh giới trong/ngoài phạm vi, giả định và ràng buộc được chốt tại [GOALS-SCOPE](GOALS-SCOPE.md); kiến trúc và đặc tả API tại [SYSTEM-DESIGN](SYSTEM-DESIGN.md).

## 3. User story và điều kiện chấp nhận

| ID | Ưu tiên | Ai cần gì, để làm gì | Điều kiện chấp nhận |
| --- | --- | --- | --- |
| US01 | P0 | Sinh viên xem ghế trong 501/512 để chọn vị trí | Sơ đồ/danh sách có mã và trạng thái cho cả khoảng |
| US02 | P0 | Sinh viên đặt và quản lý lượt để chủ động thời gian | Xác nhận trước khi gửi; chỉ báo thành công sau HTTP; chỉ chủ lượt đổi/hủy/gia hạn/trả |
| US03 | P0 | Thủ thư duyệt và xác nhận có mặt để quản lý người đến | Duyệt sớm không ghi visit; quá hạn cảnh báo rồi tự giải phóng theo quy tắc |
| US04 | P0 | Thủ thư xếp trực tiếp để phục vụ người đến quầy | Chung lịch với online, cập nhật hai phiên qua SSE |
| US05 | P0 | Hai người tranh một ghế cần kết quả nhất quán | Một lượt thành công, lượt kia 409; khoảng liền nhau hợp lệ |
| US06 | P0 | Sinh viên cần dữ liệu cá nhân riêng tư | API chặn xem/sửa lượt khác; sơ đồ công khai không có danh tính |
| US07 | P0 | Kỹ thuật thêm dụng cụ theo tên và số lượng để cập nhật kho | Chỉ một thẻ mỗi loại; số lượng cộng đúng; món được gán mã nội bộ |
| US08 | P0 | Kỹ thuật xử lý mượn/trả và xem lịch sử để bàn giao | Gửi yêu cầu, duyệt/giao/trả, lịch đã kết thúc; lịch ghế chỉ đọc |
| US09 | P1 | Sinh viên chờ ghế hết chỗ để nhận suất trống | Lời mời có hạn; phần còn lại quá ngắn có lý do kết thúc |
| US10 | P1 | Nhân viên cần xử lý nhanh và thống kê | Hàng đợi quá hạn trước; CSV và biểu đồ tính từ cùng số phút |
| US11 | P1 | Quản trị cần tạm ngưng ghế/phòng | Xem lượt ảnh hưởng, chuyển hoặc hủy trước khi đóng |
| US12 | P1 | Người dùng quên mật khẩu cần lấy lại quyền truy cập | Mã email một lần, 10 phút; phiên cũ bị thu hồi; chỉ bật khi có gateway |

## 4. Yêu cầu chức năng và phi chức năng

- Tối đa 7 ngày trước, bước 30 phút, từng lượt 30–240 phút theo mặc định; không giới hạn tổng thời gian ngồi mỗi ngày. Quản trị đổi giới hạn từng lượt.
- Mỗi lượt online lưu hạn check-in riêng. Duyệt và xác nhận đến là hai thao tác. Bộ quét nền xử lý quá hạn và chờ ngay cả khi không mở web.
- SQLite dùng trigger chống trùng ghế, trùng lịch sinh viên, trùng món dụng cụ; đổi chỗ/giờ dùng giao dịch.
- Bốn loại dụng cụ: 20 ổ sạc, 10 mic, 10 dây HDMI, 20 bút bảng ở **DB vận hành tạo mới**. DB demo cũ có thể có số lượng khác; giao diện nhóm theo loại.
- Cookie HttpOnly/SameSite, kiểm quyền tại API; đăng ký sinh viên chỉ nhận @st.vju.ac.vn và cần xác minh email ở chế độ vận hành.
- Múi giờ Asia/Ho_Chi_Minh; màu đi cùng nhãn; SSE báo revision và tải lại sau kết nối. Đã thử Chrome 390/1440 px cục bộ; **chưa đo tải, độ trễ hoặc thiết bị thật**.

## 5. Nghiệm thu và truy vết

| Tiêu chí | Ca/bằng chứng |
| --- | --- |
| Hai phòng, ghế độc lập, chống trùng và quyền | `test/library.test.mjs`, `scripts/check-browser.mjs` |
| Duyệt riêng xác nhận đến, quá hạn, chờ và SSE | Ca check-in/no-show/restart/two-session |
| Kỹ thuật thêm số lượng, xem lịch chỉ đọc; mượn/trả | Ca `phòng kỹ thuật thêm số lượng…` và ca dụng cụ |
| Khôi phục mật khẩu không lộ email chưa đăng ký | Ca `khôi phục mật khẩu bằng mã email…` |
| Chế độ demo tách vận hành | `npm run dev:demo`, `DATA_DIR` riêng |

Chưa xác minh tại trường: SSO, email gateway thật, HTTPS/reverse proxy, sao lưu/khôi phục, tải nhiều người, người dùng thật và quyền truy cập repo cho người chấm. Xem [TEST-REPORT](TEST-REPORT.md), [RELEASE](RELEASE.md).
