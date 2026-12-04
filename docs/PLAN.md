# Kế hoạch và nhật ký CSE3045

**Lập phương án và cập nhật hồ sơ ngày 04/12/2026.** Thời lượng dưới đây là ước lượng cho lộ trình bốn tuần. Hiện trạng mã nguồn đã có khi lập hồ sơ. Nhật ký ghi mốc kiểm chứng thật bên dưới.

## Kế hoạch 4 tuần

| Tuần | WBS và mục tiêu | Đầu ra | Ước lượng / phụ thuộc | Mốc tự kiểm tra |
| --- | --- | --- | --- | --- |
| 1 | 1.1 So sánh ý tưởng, 1.2 vai trò và user story, 1.3 phạm vi MVP, 1.4 phác sơ đồ | Yêu cầu, backlog, sơ đồ vai trò và lịch | 9 giờ; xác định quy tắc thư viện trước thiết kế | Rà từng tiêu chí P0 và dữ liệu cần có |
| 2 | 2.1 Mô hình SQL và phân quyền, 2.2 API đặt và hủy, 2.3 sơ đồ và ảnh, 2.4 tài khoản thử | Luồng sinh viên, schema, seed, kiểm thử khoảng giao nhau | 14 giờ; phụ thuộc yêu cầu P0 | Chạy hai tài khoản, thử giao nhau và liền kề |
| 3 | 3.1 Điều phối và check-in, 3.2 job tự giải phóng, 3.3 SSE, 3.4 kiểm tra quyền; 3.5 mở rộng theo sức | Bản thử hai phiên, kết quả API và browser; P1 sau P0 | 15 giờ; phụ thuộc schema và luồng sinh viên | Kiểm tra trực tiếp, mất kết nối, đổi chỗ quay lui |
| 4 | 4.1 Chốt nghiệm thu, 4.2 sạch cấu hình demo, 4.3 hồ sơ và báo cáo, 4.4 diễn tập và đóng gói | Phiên bản nộp, báo cáo, tài liệu demo và checklist truy cập | 12 giờ, gồm 4 giờ dự phòng; phụ thuộc P0 và kết quả chạy | Clone sạch, chạy lại test, mở PDF và demo ca lỗi |
| Ngày thi | Chốt bản trình bày, trình bày và trả lời | Repo cho người chấm, phiên bản xác định, PDF và demo | Theo thông báo chính thức của học phần | Xác nhận ngày giờ, kênh nộp và quyền truy cập |

Ước lượng tổng là 50 giờ. SSO, email thật và tải thực tế cần người phụ trách trường nên xếp ngoài mốc bàn giao thử nghiệm.

## Nhật ký có bằng chứng

| Ngày | Thay đổi hoặc sự kiện | Bằng chứng | Điều chỉnh |
| --- | --- | --- | --- |
| 04/12/2026 | Khởi tạo Git tại bản ở ổ D và ghi nhận mã ứng dụng hiện có | Commit `81cf3dbb4cb3bc9222f383f47f2bd651d7d8cb12` | Ghi nhận đây là snapshot gốc của repo, thời điểm bắt đầu lập trình theo từng tuần chưa có log để xác minh |
| 04/12/2026 | Bổ sung tài liệu yêu cầu, thiết kế, kế hoạch, kiểm thử, phát hành và trình bày | [README](../README.md), tag `v1.0.0-cse3045` | Dùng Node.js và SQLite hiện có. Ưu tiên chạy lại các bằng chứng trước khi hoàn thiện hồ sơ |
| 04/12/2026 | Kiểm thử API và hai phiên Chrome có viewport khác nhau | [Log API](evidence/api-tests.txt), [log trình duyệt](evidence/browser-check.txt), [báo cáo kiểm thử](TEST-REPORT.md) | Dùng fixture giờ cố định để lần chạy sau cho kết quả có thể đối chiếu |

Kết quả từng tuần lịch sử hiện chưa có hồ sơ xác minh. Khi có thêm thời gian thực hiện, ghi ngày thật và mã commit cho từng công việc, kết quả, thay đổi so với ước lượng và phản hồi có nguồn. Khi cần đổi thứ tự, lưu lý do và tác động ngay trong commit cập nhật kế hoạch.

## Quản lý cá nhân

- Mỗi WBS ghi đầu ra, ca kiểm tra và phụ thuộc trong bảng. Khi hoàn tất, gắn mã user story và mốc Git.
- Lấy phản hồi qua một phiên demo có cấu trúc. Cho người xem tự chọn một chỗ, đặt và nhận lỗi khi trùng. Ghi phản hồi và ngày nếu phiên được thực hiện.
- Mỗi commit chứa một nhóm thay đổi có ý nghĩa. Mốc phát hành chỉ dùng khi README, log và tài liệu khớp bản chạy.
- Các nhánh tiếp theo nên mô tả tác vụ, ví dụ `codex/verify-student-booking`. Cấu hình riêng nằm trong `.env`, dữ liệu SQLite sinh tại máy.
