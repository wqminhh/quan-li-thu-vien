# Kiểm thử, lỗi và truy vết nghiệm thu

**Ngày kiểm 11/12/2026; mã đến commit `3accfe5`.** Chạy `npm test`: **32/32 đạt**. Chạy `node scripts/check-browser.mjs`: **đạt** trên Chrome headless (390 và 1440 px, hai phiên). Log nguyên bản trong [evidence/2026-12-11](evidence/2026-12-11/); test ở `test/library.test.mjs`, `scripts/check-browser.mjs`.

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

**Giới hạn:** chưa có kiểm trên điện thoại vật lý, mạng trường/HTTPS, mail thật, tải đồng thời lớn, backup/restore, triển khai công khai hoặc UAT. Ca tự động dùng đồng hồ mô phỏng. Không ghi các mục này là đã nghiệm thu tại trường.
