# Nhật ký 10 công việc CSE3045

**Cập nhật 11/12/2026.** Liên kết hướng dẫn chính với hiện vật hiện có. Kế hoạch bốn tuần không đồng nghĩa bốn tuần thực tế đã hoàn thành.

| STT | Công việc | Hiện vật và trạng thái |
| ---: | --- | --- |
| 1 | Ý tưởng | [PROJECT §1](PROJECT.md): ba hướng, phân biệt yêu cầu đã xác nhận và giả định; chưa khảo sát trường |
| 2 | User story | [PROJECT §3](PROJECT.md): US01–US12 cho bốn vai trò, hai phòng, dụng cụ |
| 3 | Yêu cầu | [PROJECT §4–5](PROJECT.md): chức năng, quyền, phi chức năng, nghiệm thu |
| 4 | Thiết kế | [ARCHITECTURE](ARCHITECTURE.md): thành phần, ERD, API, luồng ghế và dụng cụ |
| 5 | Kế hoạch | [PLAN](PLAN.md): WBS 50 giờ dự kiến, mốc thật, khoảng thiếu; [RISKS](RISKS.md) |
| 6 | Hồ sơ | `docs/`, `docs/evidence/`, Git, ma trận truy vết ở [TEST-REPORT](TEST-REPORT.md) |
| 7 | Phát triển | Node.js + SQLite + SSE; bốn vai trò, 501/512; commit `81cf3db` đến `3accfe5` |
| 8 | Kiểm thử | 32/32 `npm test`, Chrome hai phiên; log ngày 11/12 trong [evidence](evidence/2026-12-11/) |
| 9 | Nghiệm thu | [RELEASE](RELEASE.md): đạt cục bộ/chưa đạt thực địa; [README](../README.md) và [DEMO](DEMO.md) |
| 10 | Báo cáo/thuyết trình | [Báo cáo và slide](submission/README.md) đang đồng bộ với mã, chưa chốt tag hoặc nộp |

## Truy vết thay đổi và nguồn

Ngày 04/12 `81cf3db` là snapshot, không chứng minh lúc bắt đầu viết ứng dụng. Ngày 07–08/12 điều phối, hạn/check-in và biểu đồ. Ngày 09–10/12 bỏ phòng nhóm, thêm 512 và dụng cụ. Ngày 11/12 tách demo/vận hành, khôi phục mật khẩu, kho theo loại và lịch chỉ đọc kỹ thuật. Bản nguồn và trạng thái commit xem [PLAN](PLAN.md).

Brief, sơ đồ và số lượng do chủ dự án cung cấp. Có dùng Codex, CodeGraph, Chrome headless, Node.js chuẩn và thư viện `qrcode-generator`. Chủ dự án xác nhận đã tham gia tất cả các phần: yêu cầu, sơ đồ, dữ liệu, kiểm thử và hoàn thiện sản phẩm. Codex hỗ trợ viết/sửa mã và tài liệu; không khẳng định từng dòng mã do sinh viên tự gõ. Minh chứng cá nhân và khả năng giải thích mã cần đối chiếu khi bảo vệ.
