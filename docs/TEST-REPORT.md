# Kiểm thử, lỗi và truy vết nghiệm thu

**Ngày kiểm 12/12/2026; phiên bản 1.0.3.** Chạy `npm test`: **34/34 đạt**. Chạy `node scripts/check-browser.mjs`: **đạt** trên Chrome headless (390 và 1440 px, hai phiên). Log nguyên bản trong [evidence/2026-12-12](evidence/2026-12-12/); test ở `test/library.test.mjs`, `scripts/check-browser.mjs`.

| Bổ sung ở phiên bản 1.0.3 | Ca và quan sát | Kết quả |
| --- | --- | --- |
| Đăng ký sinh viên khi chưa có cổng email | Chế độ vận hành mặc định không mở đăng ký; bật `ALLOW_UNVERIFIED_REGISTRATION=1` thì nút hiện trên điện thoại, chỉ chấp nhận `@st.vju.ac.vn`, từ chối email trùng và nhắc đối chiếu thẻ tại quầy | Đạt cục bộ; chưa kiểm trên sv22 |
| Năm tài khoản thử trên dữ liệu vận hành | Tạo mật khẩu ngẫu nhiên riêng, đăng nhập đủ 2 sinh viên, thủ thư, kỹ thuật, quản trị; cấp lại mật khẩu thu hồi phiên cũ | Đạt fixture; chưa tạo trên sv22 |
| Quyền quản trị kết hợp | Quản trị mở được lịch sử sử dụng, quản lý dụng cụ và chức năng điều phối ghế | Đạt API và Chrome cục bộ |

Kết quả ngày 11/12/2026 (32/32) được lưu riêng trong [evidence/2026-12-11](evidence/2026-12-11/).

| User story | Ca và quan sát | Kết quả |
| --- | --- | --- |
| US01–02 | Hai phòng 33/35 ghế, đặt/đổi/hủy/gia hạn/trả và hộp xác nhận | Đạt cục bộ |
| US03–05 | Duyệt khác có mặt; quá hạn, danh sách chờ; hai người tranh cùng ghế, hai phiên SSE | Đạt cục bộ |
| US06 | Sinh viên bị chặn API lịch người khác; lịch cá nhân biến mất khi phiên thu hồi | Đạt cục bộ |
| US07–08 | Thêm tên + số lượng, 4 thẻ loại không lặp món, mượn/trả, lịch kỹ thuật chỉ đọc | Đạt cục bộ |
| US09–11 | Hàng đợi, biểu đồ đối chiếu CSV, tạm ngưng/chuyển lượt | Đạt fixture |
| US12 | Mã email một lần, thu hồi phiên; email không tồn tại không bị lộ | Đạt gateway thử; **chưa thử gateway trường** |

## Ca lỗi, sửa và thử lại

| Lỗi / rủi ro | Thay đổi | Bằng chứng thử lại |
| --- | --- | --- |
| Duyệt sớm tạo visit và giữ ghế sai | Tách duyệt với xác nhận đến | Ca check-in/no-show |
| Đổi quy định làm mất trạng thái quá hạn | Lưu hạn từng lượt | Ca migration và đổi quy định |
| Phiên bị thu hồi vẫn lộ lịch cũ | Xóa dữ liệu riêng, chặn phản hồi cũ | Chrome hai phiên |
| Phần giờ trống quá ngắn giữ hàng chờ | Kết thúc chờ kèm lý do | Ca danh sách chờ |
| 60 món thành nhiều ô trên màn hình kỹ thuật | Nhóm theo 4 loại, mã giữ nội bộ | Chrome kiểm 4 thẻ và 0 thẻ món |
| Quyền kỹ thuật xem lịch nhưng không được đổi ghế | API lịch theo ngày chỉ đọc | Ca 32 và Chrome |

**Giới hạn:** chưa kiểm bản 1.0.3 trên điện thoại vật lý, máy chủ sv22, cổng email thật, tải đồng thời lớn, backup/restore hoặc UAT. Ca tự động dùng đồng hồ mô phỏng. Khi bật đăng ký không xác minh, người dùng có thể nhập email trường chưa thuộc quyền kiểm soát của họ; thủ thư cần đối chiếu thẻ sinh viên lúc nhận chỗ. Không ghi các mục này là đã nghiệm thu tại trường.
