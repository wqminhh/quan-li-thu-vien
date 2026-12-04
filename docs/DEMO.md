# Kịch bản demo và hỏi đáp

## Trước khi trình bày

- Kiểm tra đúng tag `v1.0.0-cse3045`, Node.js đã cài và cổng chạy mở. Mở README, bộ slide và báo cáo PDF.
- Mở phiên A với sinh viên và phiên B riêng tư với thủ thư. Dùng giờ mở cửa thật theo demo hoặc điều chỉnh cấu hình bằng quản trị trên DB thử riêng.
- Chọn một khung còn trống kéo dài đủ để giao với lượt xếp trực tiếp. Khi ngoài giờ, dùng clip/ảnh kiểm chứng hoặc trình diễn ca bằng script Chrome với đồng hồ mô phỏng.

## Trình tự

| Bước | Thao tác | Kết quả mong đợi |
| --- | --- | --- |
| 1 | Trình bày vấn đề hai luồng dùng chung lịch | Nêu phạm vi, vai trò và hai quy tắc quan trọng |
| 2 | A chọn tầng, khu, giờ và mã ghế, đối chiếu ảnh | Ảnh có nhãn minh họa; mã/tiện ích đúng |
| 3 | A đặt và vào Chỗ của tôi | Xác nhận sau phản hồi máy chủ, thấy mã/khung đúng |
| 4 | B xếp trực tiếp một ghế khác, khoảng giao với giờ trên A | A thấy trạng thái tự đổi khi vẫn ở sơ đồ |
| 5 | Hai yêu cầu giữ cùng ghế trong thời gian giao nhau | Một request thành công. Dùng T01/T02 để tái hiện xác định thay vì căn giờ bằng tay |
| 6 | B check-in khi đến giờ hoặc mở log T03 | Có bằng chứng trả sớm, tự hết hạn hoặc giữ lượt khi đổi sang ghế bận |
| 7 | Giải thích kiến trúc, repo, kết quả và giới hạn | Nêu Git thật, ảnh demo, SSO/tải thật chưa được kiểm chứng |

## Câu hỏi chuẩn bị

1. Vì sao SSE báo thay đổi rồi browser gọi lại API? Sự kiện chỉ mang revision, trình duyệt lấy dữ liệu đúng bộ lọc và API bảo vệ lịch cá nhân.
2. Điều kiện giao nhau là gì? Dùng hai so sánh nghiêm ngặt với khoảng nửa mở, nên lượt nối sát được.
3. Vì sao chặn ở SQLite? Hai phiên có thể cùng nhận bản đồ cũ. Kết quả phải được quyết định lúc ghi.
4. Đổi chỗ hỏng thì sao? Các thay đổi ghế cũ và mới nằm trong cùng giao dịch. Trình bày ca thử quay lui.
5. Vì sao chọn Node.js và SQLite? Giải thích phạm vi một máy, cách tự khởi tạo DB và điều kiện phải xem lại thiết kế khi triển khai nhiều máy.
6. Theo dõi rủi ro ra sao? Chỉ vào R01, R08 và mốc thật trong PLAN. Số tuần kế hoạch và số tuần có bằng chứng là hai thông tin cần trình bày riêng.
7. Phần nào bạn có thể giải thích qua mã? Lần theo `refreshAvailability`, route của `makeServer`, `booking` và trigger trong `schema.sql`; mô tả phần bạn tự làm dựa trên ghi chép thật.
