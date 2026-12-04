# Phiên bản bàn giao CSE3045

**Ngày chốt 04/12/2026 · Tag cục bộ `v1.0.0-cse3045`**

| Hạng mục | Trạng thái |
| --- | --- |
| Mã ứng dụng | Mốc gốc `81cf3dbb4cb3bc9222f383f47f2bd651d7d8cb12` |
| Bản trình bày | Tag cục bộ bao gồm mã, hồ sơ, log, báo cáo và tài liệu trình chiếu |
| Truy cập người chấm | Kho GitHub được đặt làm remote `origin`. Quyền và khả năng clone bằng tài khoản người chấm cần xác nhận trước khi nộp |
| Lịch sử 4 tuần | Hồ sơ có kế hoạch. Nhật ký đã xác nhận chỉ ghi ngày thực hiện và kiểm chứng hiện có |
| Bản chạy | Localhost Node.js và dữ liệu demo tự tạo. Chưa kiểm chứng triển khai công khai |

## Chạy và kiểm tra

1. Checkout tag, cài Node.js từ 24.2, chạy `npm ci`.
2. Chạy `npm start` và mở http://127.0.0.1:3000. Mở cửa sổ riêng tư cho thao tác đồng thời.
3. Đăng nhập bằng các tài khoản mẫu trong [README](../README.md). `npm test` chạy kiểm thử API, SSE và SQLite.
4. Để lặp lại bài Chrome, chạy `node scripts/check-browser.mjs`. Có thể đặt `CHROME_PATH` cho đường dẫn trình duyệt và `EVIDENCE_DIR` cho chỗ lưu ảnh. Mặc định ảnh sinh trong `shots/`; fixture không dùng DB đang chạy.

## Biên bản tự nghiệm thu

Luồng P0 đạt trong các ca gắn yêu cầu ở [TEST-REPORT](TEST-REPORT.md). Hàng chờ và QR, phòng nhóm, sự cố và báo cáo đã có kiểm thử API. Bản phát hành sử dụng dữ liệu demo. Bản thử có hai tầng, bốn khu, 48 ghế và hai phòng nhóm.

Để dùng thật, cần ảnh theo mã ghế, tài khoản trường, gateway email nếu sử dụng và kiểm tra vận hành. Báo cáo lịch sử dùng công suất hiện tại khi cấu hình chỗ hoặc giờ thay đổi. QR là mã in cố định và yêu cầu phiên đúng tài khoản.

## Phần thực hiện và nguồn

- Phạm vi dự án và vai trò lấy từ brief của người dùng. Mã nguồn ứng dụng và bộ hồ sơ trong repo đã được xây và cập nhật với hỗ trợ Codex. Lịch sử chưa có căn cứ để phân bổ chi tiết phần sinh viên tự thực hiện. Khi hoàn thiện báo cáo cá nhân, điền phần đã tự làm, tự kiểm tra hoặc điều chỉnh dựa trên bằng chứng của chính mình.
- Mã dùng các mô-đun Node.js và thư viện `qrcode-generator` 2.0.4 (MIT), phiên bản khóa trong [package-lock](../package-lock.json).
- Giao diện được hỗ trợ bởi TasteSkill, ảnh minh họa tạo bằng ImageGen, tra cứu cấu trúc mã bằng CodeGraph. Chrome headless và `node:test` dùng để kiểm chứng.
- Tiêu chí hồ sơ lấy từ **Hướng dẫn báo cáo cuối kỳ - Xây dựng dự án cá nhân**, CSE3045, Trường Đại học Việt Nhật.
