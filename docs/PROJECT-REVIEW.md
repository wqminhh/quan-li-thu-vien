# Rà ứng dụng theo hướng dẫn chính CSE3045

**Ngày rà: 11/12/2026.** Tài liệu này xét **mã nguồn, dữ liệu, khả năng chạy và bằng chứng kiểm thử của ứng dụng**. Chưa chỉnh báo cáo/slide cuối kỳ; các tệp trong `docs/submission/` là mốc cũ.

## Những phần đã có trong ứng dụng

- Một tầng, Phòng 501 có 33 ghế và Phòng căn tin 512 có 35 vị trí; chỉ đặt từng ghế, không đặt cả phòng.
- Bốn vai trò sinh viên, thủ thư, kỹ thuật và quản trị. Ghế online/trực tiếp dùng chung SQLite. Duyệt và xác nhận có mặt là hai thao tác riêng.
- Trigger ngăn trùng ghế và lịch sinh viên; hạn check-in theo lượt, xử lý quá hạn, danh sách chờ, đổi ghế/giờ và SSE.
- Yêu cầu mượn theo loại, giữ từng món, duyệt/giao/trả, nhật ký kỹ thuật. Số lượng 20 ổ sạc, 10 mic, 10 HDMI, 20 bút bảng do chủ dự án cung cấp.
- Chế độ diễn tập tạo mật khẩu mới mỗi lần chạy; chế độ vận hành mặc định không tạo tài khoản thử. Kết quả kiểm thử lưu ở `docs/evidence/2026-12-11/`.

## Cần thêm hoặc sửa trong chính ứng dụng

| Ưu tiên | Việc | Lý do / điều kiện hoàn thành |
| --- | --- | --- |
| P0 | Chốt cách nhận tài khoản thật | `registration.mjs` chỉ mở tự đăng ký ở chế độ vận hành khi có `MAIL_GATEWAY` và key. Cần cấu hình cổng email trường, hoặc quy trình quản trị cấp tài khoản được thử với người dùng thật. SSO chưa có và không nên ghi là đã tích hợp. |
| Đã sửa | Chính sách ảnh | Ảnh ghế và dụng cụ là tùy chọn theo xác nhận của chủ dự án; sơ đồ vị trí không được gọi là ảnh thật. |
| P0 | Đối chiếu 60 mã tài sản với đồ vật | Số lượng đã được xác nhận nhưng `SAC-001`… là mã hệ thống tự tạo. Gắn hoặc đối chiếu mã với từng món thực tế và nhập tình trạng thật trước khi bàn giao. |
| P0 | Chạy thử vận hành trên hạ tầng đích | `.env.example` mặc định `DEMO_MODE=0`, cần admin thật, HTTPS/`SECURE_COOKIE`, thư mục dữ liệu bền vững, cổng email nếu dùng, tắt buffering SSE. DB `data/library.sqlite` hiện có 5 tài khoản thử nên phải dùng `DATA_DIR` mới cho vận hành. Cần một máy/đường dẫn người dùng truy cập được và kiểm đặt, check-in, mượn trên đó. |
| P0 | Sao lưu và phục hồi SQLite | README chỉ nêu cách sao lưu; repo chưa có script/quy trình phục hồi đã chạy thử. Cần backup nhất quán, lịch lưu, thử restore, kiểm khóa ngoại và lượt còn hiệu lực sau khởi động. |
| Đã sửa | Khôi phục mật khẩu | Gửi mã một lần qua cổng email đã cấu hình, hết hạn 10 phút và thu hồi phiên cũ. |
| Đã sửa | Chạy demo riêng | `npm run dev:demo` dùng `data-demo/`, tách khỏi `DATA_DIR` vận hành. |
| P1 | Kiểm chất lượng ngoài fixture | Thử tay trên điện thoại thật, hai máy ở mạng trường, mất/kết nối lại SSE, hai nhân viên cùng xử lý, giờ mở/ngày nghỉ, tải và nhập liệu sai. Ghi lỗi, sửa và chạy lại. |
| P1 | Đo mục tiêu phi chức năng | Hiện kiểm 390/1440 px và hai phiên cục bộ; chưa có số đo độ trễ đặt, tải nhiều người hay mức phục hồi. Đặt ngưỡng phù hợp, đo và lưu kết quả. |
| P2 | Tài liệu API và truy vết trong repo | Kiến trúc có endpoint chính; nên thêm bảng input/response/error của các luồng trọng tâm và ma trận US → ca thử → mã/commit để dễ giải thích khi chấm. |

## Nên bỏ hoặc dọn sau khi chốt quy tắc

- Đã sửa placeholder trong `public/admin.js` thành mã một tầng `T1-B23`.
- `public/library.png` là ảnh minh họa cũ 2,3 MB và không còn được phục vụ ở giao diện hiện tại. Chỉ xóa sau khi thay báo cáo/slide cũ vì HTML lịch sử còn tham chiếu ảnh này.
- Giữ `rooms`, `room_groups` và đường migration cũ cho tới khi chính sách lưu lịch sử được chốt; xóa ngay có thể làm hỏng dữ liệu nâng cấp. Không đưa thao tác đặt phòng nhóm trở lại UI.
- Chỉ giữ nút đăng nhập tài khoản thử trong `DEMO_MODE=1`. Chế độ vận hành hiện đã ẩn nút đó; không cần xóa bộ fixture kiểm thử.

## Liên hệ với 10 công việc của hướng dẫn

Mục 1–4 có ý tưởng, user story, yêu cầu và kiến trúc trong `docs/PROJECT.md` và `docs/ARCHITECTURE.md`, nhưng cần đo phi chức năng. Mục 5–6 có kế hoạch/hồ sơ; Git bắt đầu từ snapshot 04/12, **chưa chứng minh bốn tuần làm từ đầu** và không được tạo lịch sử giả. Mục 7 có sản phẩm chạy cục bộ; việc triển khai thật còn P0 phía trên. Mục 8 có 30 ca và Chrome, thiếu thử hạ tầng/khôi phục/người dùng thật. Mục 9 chưa đạt nghiệm thu tại trường. Mục 10 là báo cáo và thuyết trình, để sau khi các việc ứng dụng được xử lý.

Ba sản phẩm nộp và checklist cuối chỉ nên chốt khi tag/commit, mã chạy, docs/log, báo cáo và slide cùng một mốc. Quyền mở repo của người chấm và lịch thi cần xác minh riêng.
