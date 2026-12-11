# Biên bản tự nghiệm thu v1.0.1-cse3045

> Hồ sơ lịch sử của tag cũ ngày 04/12/2026. Trạng thái ứng dụng sau mốc này xem [đánh giá hiện trạng](RELEASE.md). Các số liệu dưới đây chỉ đúng cho mốc v1.0.1.

Ngày 04/12/2026. Phạm vi là môi trường demo cục bộ với SQLite, hai tầng, bốn khu, 48 ghế và hai phòng nhóm. Bản cải tiến gắn tag `v1.0.1-cse3045`. Các mốc công việc và hiện vật trong [WORKLOG](WORKLOG.md).

| Tiêu chí bàn giao | Kết quả | Bằng chứng |
| --- | --- | --- |
| Gợi ý đúng cả thời lượng và giờ mở | Đạt | T08; 09:30 chỉ xuất hiện cho 30 phút khi lượt kế bắt đầu lúc 10:00 |
| Khung xác nhận trùng khung trên sơ đồ | Đạt | Chrome chọn gợi ý và kiểm 09:30–10:00, giữ 30 phút |
| Khóa đặt khi đang tải khoảng mới | Đạt | Chrome giữ phản hồi, quan sát aria-busy và nút đặt bị khóa |
| Đặt, xếp trực tiếp, trùng lịch và đồng bộ | Đạt cục bộ | T01–T05, Chrome hai phiên |
| Quyền, hàng chờ, phòng nhóm, QR và CSV | Đạt trong ca thử | T01, T04, T06, T07 |
| Ảnh thật, SSO, email, tải và vận hành tại trường | Chưa nghiệm thu | Cần ảnh, tài khoản và cấu hình hạ tầng thật |
| Quyền kho của người chấm và lịch sử 4 tuần | Chưa xác minh | Tag cục bộ, kế hoạch và các mốc thật theo ngày trong Git |

## Cách chạy và trình bày

1. Checkout tag `v1.0.1-cse3045` và chạy `npm ci`. Khi chạy từ repo sạch, máy chủ tự tạo DB mẫu lần đầu.
2. Chạy `npm start` hoặc `npm run dev`. Mở [localhost:3000](http://127.0.0.1:3000). Dùng tài khoản mẫu theo [README](../README.md). Không cần đổi hay xóa DB để nâng từ bản cũ lên.
3. Demo gợi ý 60 phút và 30 phút trên ghế có lượt kế. Dùng `node scripts/check-browser.mjs` với đồng hồ thử cố định để tái hiện ngoài giờ mở. Ca lỗi chồng lịch có trong `npm test`.
4. Báo cáo PDF gốc trình bày bản `v1.0.0-cse3045`. Bản cải tiến có log và ảnh riêng để người chấm đối chiếu.

## Vận hành

Giữ tiến trình chạy để quét lượt quá hạn. Sao lưu SQLite trước thay đổi cấu hình hoặc dữ liệu quan trọng. Nếu cần quay lại mốc mã cũ, dùng tag `v1.0.0-cse3045` trên một checkout riêng. Bản cải tiến giữ cùng schema; việc quay lại mã không đòi làm lại DB. Cấu hình HTTPS, ảnh thật, email và SSO theo điều kiện ở [README](../README.md).

[Kết quả kiểm thử](TEST-REPORT.md) · [Kịch bản demo](DEMO.md) · [Giới hạn và rủi ro](RISKS.md)
