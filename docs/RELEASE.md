# Tự nghiệm thu bản ứng dụng 1.0.2

**Ngày 11/12/2026 · chưa chốt phiên bản nộp.** Mã cục bộ có 32/32 ca `npm test` và Chrome đạt. Mật khẩu tài khoản thử nay được tạo mới cho từng lần chạy; trước khi nộp cần đối chiếu commit trên GitHub với bản chạy và kiểm thử lại. Không gắn tag nộp khi chưa đối chiếu.

| Tiêu chí | Tình trạng | Bằng chứng |
| --- | --- | --- |
| 501 có 33 ghế, 512 có 35 vị trí; chỉ đặt ghế | Đạt cục bộ | Test dữ liệu, Chrome |
| Ngăn lịch trùng, duyệt/có mặt, tự giải phóng, chờ và SSE | Đạt cục bộ | Test/API/Chrome |
| Kỹ thuật thêm tên + số lượng, mượn/trả, lịch chỉ đọc | Đạt cục bộ | Ca 32 và Chrome |
| Ảnh ghế và dụng cụ không bắt buộc | Đạt trong API/giao diện | Ca ghế không ảnh |
| Tài khoản trường, email khôi phục | Luồng mã thử đạt; cổng trường chưa cấu hình | Ca reset với gateway giả |
| HTTPS, UAT, backup/restore, tải và vận hành trường | Chưa kiểm | Cần môi trường, người dùng và quy trình thật |
| Repo người chấm truy cập, tag bản nộp | Chưa đạt | Push bị từ chối; chưa tạo tag |
| Bốn tuần Git từ đầu | Chưa đủ bằng chứng | Snapshot 04/12 |

## Cài và diễn tập

`npm ci`, tạo `.env` theo `.env.example`, dùng `DEMO_MODE=0`, `DATA_DIR` bền vững khác demo, `ADMIN_EMAIL` và `ADMIN_PASSWORD` thật rồi `npm start`. Diễn tập không dùng dữ liệu vận hành: `npm run dev:demo` cố định `data-demo/` và năm tài khoản thử. Kiểm `npm test`, `node scripts/check-browser.mjs`. Cấu hình email gateway mới hiện đăng ký/khôi phục qua email. Không đẩy `.env` hoặc SQLite.

## Việc còn lại trước khi nộp/vận hành

Sinh viên cần xác minh phần tự làm, giờ làm và phản hồi có thật; trường cần cấp gateway/HTTPS và thử trên hạ tầng đích. Cần diễn tập backup/restore, đo tải, xác nhận quyền repo của người chấm, chốt commit/tag và cập nhật biên bản sau các kiểm tra đó. Ảnh và mã vật lý trên dụng cụ **không phải điều kiện bắt buộc** theo quyết định chủ dự án.
