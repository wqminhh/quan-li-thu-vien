# Kế hoạch bốn tuần và tiến độ có bằng chứng

**Cập nhật 11/12/2026.** Ước lượng ban đầu là 50 giờ, không phải giờ đã chấm công. Repo bắt đầu bằng snapshot ứng dụng đã tồn tại ngày 04/12; không có bằng chứng Git của tuần trước ngày đó.

| Tuần kế hoạch | WBS / mục tiêu | Ước lượng, phụ thuộc | Kết quả thực tế có bằng chứng |
| --- | --- | --- | --- |
| 1 | 1.1 ý tưởng; 1.2 user story; 1.3 yêu cầu; 1.4 sơ đồ | 9 giờ, từ brief | Hồ sơ đầu tiên và snapshot mã 04/12; **không chứng minh quá trình viết mã trước ngày này** |
| 2 | 2.1 schema; 2.2 API ghế; 2.3 tài khoản; 2.4 giao diện | 14 giờ, sau yêu cầu | Snapshot `81cf3db` đã có ứng dụng; không tách được giờ thực từng phần |
| 3 | 3.1 điều phối; 3.2 quá hạn; 3.3 SSE; 3.4 quyền; 3.5 phòng 512/dụng cụ | 15 giờ, sau schema | Commit 07–10/12 có sơ đồ 501, hàng đợi, lịch cá nhân, 512 và vai trò kỹ thuật |
| 4 | 4.1 test; 4.2 nghiệm thu; 4.3 báo cáo; 4.4 diễn tập | 12 giờ gồm 4 giờ dự phòng, sau luồng chính | **Đang thực hiện** 11/12: 32 ca + Chrome; docs/báo cáo đang cập nhật, chưa có nghiệm thu trường |
| Ngày thi | Chốt bản, nộp repo/báo cáo/slide, demo | Theo lịch học phần | Chưa công bố trong hồ sơ; chưa có tag bản nộp |

## Nhật ký theo mốc thật

| Ngày | Mốc | Kết quả và điều chỉnh |
| --- | --- | --- |
| 04/12 | `81cf3db` và các commit hồ sơ | Điểm bắt đầu lịch sử repo, là snapshot chứ không phải ngày khởi tạo toàn bộ code |
| 07/12 | `65fe127`, `0668c89`, `02390f9` | Tách duyệt/có mặt, sơ đồ 501 và mã A/B |
| 08/12 | `dcb129e`, `b613460`, `7156554`, `b51dabc` | Hạn check-in theo lượt, hàng đợi, đổi ghế/giờ và biểu đồ |
| 09–10/12 | `91041ca`, `b2d1b0f`, `9a2f982`, `9c1b2de` | Bỏ phòng nhóm, thêm 512, dụng cụ và bước xác nhận |
| 11/12 | `ea5ea55`, `0201001`, `3accfe5` | Chế độ vận hành, demo riêng, khôi phục mật khẩu, kho gọn và lịch kỹ thuật; test 32/32 |
| 11/12 | Hồ sơ hiện tại (commit đang chờ) | Cập nhật docs/báo cáo/slide theo ứng dụng; chưa đẩy GitHub do bộ duyệt từ chối công bố mật khẩu demo |

## Quản lý và kiểm soát

Thay đổi theo commit có nghĩa, không tạo commit hồi tố. Sau mỗi luồng: ca đơn vị/tích hợp → Chrome → ghi log → cập nhật rủi ro và nghiệm thu. `.env`, SQLite và dữ liệu cá nhân thật không đưa vào Git; `.env.example` chỉ có biến mẫu. Mốc phát hành cần commit/tag và quyền người chấm kiểm được. Xem [Rủi ro](RISKS.md), [Kiểm thử](TEST-REPORT.md), [Nhật ký 10 việc](WORKLOG.md).

**Thiếu bằng chứng:** giờ làm thật từng tuần, khảo sát người dùng trường, hai tuần đầu từ lúc bắt đầu dự án, triển khai thật. Chỉ bổ sung khi có dữ liệu thật, không suy diễn từ kế hoạch.
