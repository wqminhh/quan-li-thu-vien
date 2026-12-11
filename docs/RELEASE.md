# Tự nghiệm thu bản ứng dụng 1.0.3

**Ngày 12/12/2026.** Mã cục bộ đạt 34/34 ca `npm test` và kiểm Chrome headless trên điện thoại 390 px, máy tính 1440 px. Website `sv22.bcse-vju.com` đã trả API 200 với bản trước; chỉ coi bản 1.0.3 đã triển khai khi VPS kéo commit mới, bật đăng ký, tạo tài khoản thử và kiểm lại qua HTTPS.

| Tiêu chí | Tình trạng | Bằng chứng |
| --- | --- | --- |
| 501 có 33 ghế, 512 có 35 vị trí; chỉ đặt ghế | Đạt cục bộ | Test dữ liệu, Chrome |
| Ngăn lịch trùng, duyệt/có mặt, tự giải phóng, chờ và SSE | Đạt cục bộ | Test/API/Chrome |
| Kỹ thuật thêm tên + số lượng, mượn/trả, lịch chỉ đọc | Đạt cục bộ | Test/API/Chrome |
| Quản trị có quyền điều phối chỗ, quản lý dụng cụ và xem lịch sử kỹ thuật | Đạt cục bộ | Ca quyền tài khoản thử, Chrome |
| Đăng ký không có gateway | Đạt cục bộ khi bật `ALLOW_UNVERIFIED_REGISTRATION=1`; email chưa xác minh | Ca API và Chrome 390 px |
| Năm tài khoản thử trên website vận hành | Script tạo/xoay mật khẩu đạt ca tự động; chưa chạy trên VPS | `scripts/provision-pilot-accounts.mjs` |
| Ảnh ghế và dụng cụ không bắt buộc | Đạt trong API/giao diện | Ca ghế không ảnh |
| Email khôi phục | Luồng mã thử đạt; cổng trường chưa cấu hình | Ca reset với gateway giả |
| HTTPS công khai, UAT, backup/restore và tải | API công khai đạt ở bản trước; các mục khác chưa kiểm | Cần thử lại sau triển khai |
| Repo người chấm truy cập, tag bản nộp | Chưa xác minh | Cần chốt commit/tag nộp |
| Bốn tuần Git từ đầu | Chưa đủ bằng chứng | Snapshot 04/12 |

## Cài và diễn tập

VPS dùng Node.js 24.24.0, systemd `vju-library`, Nginx và HTTPS tại `sv22.bcse-vju.com`. Giữ `DEMO_MODE=0`, `DATA_DIR` bền vững và `.env` ngoài Git. Khi chưa có gateway, bật `ALLOW_UNVERIFIED_REGISTRATION=1` nếu chấp nhận kiểm tra thẻ sinh viên tại quầy. Tạo năm tài khoản thử bằng script trong README sau khi sao lưu SQLite. Mật khẩu ngẫu nhiên chỉ xuất hiện trong terminal lần tạo hoặc xoay; tài khoản thử chia sẻ lịch với người dùng thật.

## Việc còn lại trước khi nộp/vận hành

Triển khai commit 1.0.3 lên VPS và kiểm tra đăng ký, đăng nhập năm vai trò, quyền quản trị, SSE và mượn dụng cụ qua HTTPS. Bổ sung email gateway hoặc SSO trước vận hành chính thức, diễn tập backup/restore, thử trên điện thoại thật và xác nhận người dùng tại trường. Báo cáo và slide được cập nhật sau khi bản ứng dụng hoàn tất.
