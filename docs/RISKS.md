# Rủi ro, chất lượng và cấu hình

**Cập nhật 11/12/2026.** Mức xác suất/tác động là đánh giá dự án, chưa dựa trên dữ liệu vận hành tại trường.

| ID | Rủi ro và dấu hiệu | Mức | Kiểm soát, kết quả và phần cần làm |
| --- | --- | --- | --- |
| R01 | Hai người cùng thấy một ghế trống | Cao/Cao | Trigger SQLite kiểm tại ghi, HTTP 409; ca tự động hai sinh viên và online với thủ thư đạt |
| R02 | SSE mất kết nối hoặc proxy giữ luồng | Trung/Cao | Client tải lại sau kết nối; Chrome hai phiên đạt cục bộ; proxy trường chưa kiểm |
| R03 | Máy chủ dừng đúng hạn check-in | Trung/Cao | Quét nền xử lý ngay khi khởi động lại; ca tự động đạt; cần giám sát dịch vụ thật |
| R04 | Sai múi giờ, ngày nghỉ, hạn check-in | Trung/Cao | Asia/Ho_Chi_Minh, hạn lưu trên từng lượt, ca biên; cần xác nhận lịch mở cửa thật |
| R05 | Lộ lịch cá nhân hoặc cấp quyền sửa ghế cho Phòng kỹ thuật | Trung/Cao | Kiểm quyền ở API và ca 401/403; cần cấu hình HTTPS, sao lưu bảo vệ dữ liệu |
| R06 | Tài khoản thử được dùng trên website công khai | Cao/Cao | Tài khoản thử dùng email `.invalid`, mật khẩu ngẫu nhiên riêng; quản trị viên vô hiệu hóa sau khi trình bày; lịch thử vẫn tác động ghế và dụng cụ thật |
| R07 | Mã nội bộ không khớp món vật lý | Trung/Cao | Đã có số lượng 20/10/10/20 do chủ dự án xác nhận; cần dán/đối chiếu từng mã trước bàn giao |
| R08 | Lịch sử 4 tuần chưa đủ | Cao/Cao | Giữ mốc thật, nêu rõ snapshot và ngày có commit; không tạo lịch sử giả |
| R09 | Tải nhiều người, sao lưu, điện thoại thật chưa thử | Trung/Cao | Kiểm ở hạ tầng trường và diễn tập khôi phục trước dùng thực; hiện chỉ có Chrome localhost |
| R10 | Người khác khai báo email sinh viên khi chưa xác minh | Cao/Cao | `ALLOW_UNVERIFIED_REGISTRATION=0` mặc định; khi bật thử nghiệm, thủ thư đối chiếu thẻ trước khi xác nhận có mặt; nên tích hợp gateway/SSO trước vận hành chính thức |

## Cổng chất lượng trước bản nộp

1. Bộ API/SQLite phải đạt; thử ít nhất đặt trùng, quyền và migration.
2. Chrome hai phiên ở 390/1440 px phải đạt; log và ảnh giữ trong `docs/evidence`.
3. Báo cáo, slide, README và tag cùng mô tả một phiên bản.
4. Không có thông tin xác thực thật, SQLite chứa dữ liệu cá nhân hoặc ảnh thật chưa được phép trong Git.

Đầu ra ở [TEST-REPORT](TEST-REPORT.md) và [RELEASE](RELEASE.md). Khả năng vận hành thực còn phụ thuộc các mục chưa xác minh trong bảng trên.

## Rủi ro mới theo bản 11/12

- R06: Trang lịch chỉ đọc của kỹ thuật lộ dữ liệu nếu phiên thu hồi. Ứng phó: API 401/403, xóa giao diện riêng khi mất phiên, ca Chrome và API; cần thử lại trên hạ tầng thật.
- R07: Nhập số lượng kho nhầm làm tổng tăng sai. Ứng phó: giới hạn 1–100 mỗi lần, xác nhận số lượng trong UI, đối chiếu tồn kho trước vận hành; chưa có quy trình kiểm kê thực địa.
- R08: Tài khoản thử có quyền quản trị trên website công khai. Ứng phó: mật khẩu riêng 20 chữ số tạo tại VPS, không lưu trong Git, chỉ chia sẻ cho người chấm và vô hiệu hóa sau buổi trình bày.
