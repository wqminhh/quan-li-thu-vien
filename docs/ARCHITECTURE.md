# Kiến trúc, dữ liệu và API

## Thành phần

```mermaid
flowchart LR
  S[Sinh viên] --> UI[Giao diện trình duyệt]
  L[Thủ thư và quản trị] --> UI
  UI -->|HTTP JSON hoặc tải ảnh| H[Node.js server.mjs]
  H -->|SSE báo revision| UI
  H --> N[library.mjs và extras.mjs]
  N --> D[(SQLite và schema.sql)]
  H --> J[Bộ quét nền]
  J --> N
  J -. Cấu hình tùy chọn .-> E[Cổng gửi email]
```

| Thành phần | Trách nhiệm | Mã nguồn |
| --- | --- | --- |
| Trình duyệt | Sơ đồ/danh sách, chi tiết ảnh, điều phối, quản trị, nhận SSE | [app.js](../public/app.js), [admin.js](../public/admin.js), [tools.js](../public/tools.js) |
| HTTP/SSE | Định tuyến, cookie, JSON, ảnh, stream sự kiện, tiến trình quét nền | [server.mjs](../server.mjs) |
| Nghiệp vụ | Phiên, giờ mở, phân quyền, lịch, xử lý xung đột, đổi chỗ | [library.mjs](../library.mjs) |
| Mở rộng | Hàng chờ, nhắc giờ, sự cố, báo cáo và tùy chọn gửi email | [extras.mjs](../extras.mjs) |
| Lưu trữ | Quan hệ kho chỗ và lịch; trigger bảo vệ quy tắc dữ liệu | [schema.sql](../schema.sql) |

Stack HTML/CSS/JavaScript, Node.js HTTP và SQLite phù hợp chạy trên một máy với ít bước cài đặt. `node:sqlite` và `node:test` có trong Node.js. `qrcode-generator` sinh ảnh QR để in. Máy chủ và giao diện chung origin để dùng cookie phiên và SSE. Một cơ sở dữ liệu cục bộ là lựa chọn cho bản thử; triển khai nhiều máy cần thiết kế thêm lớp dữ liệu dùng chung và phân phối sự kiện.

## Quan hệ dữ liệu

| Nhóm | Bảng và quan hệ |
| --- | --- |
| Sơ đồ và ảnh | `floors` 1–n `zones`, `zones` 1–n `seats`. Bộ tọa độ duy nhất theo khu. `photos` lưu tệp ảnh và `rooms` thêm sức chứa cho tài nguyên phòng |
| Danh tính | `users` 1–n `sessions`; quyền student, staff, admin. Mật khẩu băm scrypt có salt |
| Lịch | `bookings` liên kết ghế và tài khoản nếu có. Lượt online, trực tiếp và tạm ngưng chung bảng. `visits` ghi thời điểm check-in |
| Giờ và quy định | `hours`, `holidays`, `rules` điều khiển khung được phép |
| Điều phối | `audit` ghi trạng thái trước/sau theo thao tác nhân viên; `revision` tăng khi lịch thay đổi |
| Tiện ích | `waitlist`, `notifications`, `favorites`, `issues`, `seat_qr`, `room_groups` |

## Đặt chỗ và nhất quán

Ứng dụng lấy khung giờ từ bộ lọc, gọi `GET /api/availability` và mở hộp xác nhận khi chọn ghế. Máy chủ đọc cookie, quyền, dữ liệu lịch và giới hạn. Giao dịch ghi SQLite chạy trigger `guard_booking_insert` hoặc `guard_booking_update`. Hai khoảng `[a,b)` và `[c,d)` giao nhau khi `a < d && c < b`, nên chung mốc `b = c` vẫn được phép.

Khi ghi thành công, revision thay đổi và SSE yêu cầu các phiên tải lại. Khi trigger chặn, API trả 409, frontend hiển thị thông báo, làm mới bản đồ và nêu gợi ý nếu còn ghế cùng khu. Khi đổi chỗ giữa lúc sử dụng, đóng lượt cũ và ghi lượt ở ghế đích trong cùng giao dịch. Lỗi ghi khiến toàn bộ thay đổi quay lui.

## API chính

| Phương thức và đường dẫn | Trách nhiệm | Phạm vi |
| --- | --- | --- |
| GET `/api/catalog`, `/api/availability`, `/api/events` | Cấu hình, bản đồ trạng thái, revision | Công khai; dữ liệu người đăng nhập chỉ thuộc phiên hiện tại |
| POST `/api/login`, `/api/logout` | Tạo và kết thúc phiên | Theo cookie |
| POST `/api/bookings`, PATCH `/api/bookings/:id` | Đặt, hủy, đổi, check-in, gia hạn, trả sớm | Kiểm tra chủ lượt và vai trò cho từng thao tác |
| GET `/api/bookings?mine=1`, `/api/bookings?date=...` | Lịch cá nhân và lịch điều phối | Chủ tài khoản hoặc nhân viên theo truy vấn |
| POST `/api/admin/:type`, PUT `/api/upload/:target/:id` | Cấu hình và ảnh | Nhân viên với chỗ/ảnh; quản trị với cấu hình rộng hơn |
| POST `/api/qr/:id`, `/api/check-in` | In mã QR và tự check-in | Quyền nhân viên đối với mã in, xác minh tài khoản và giờ đối với check-in |
| GET/POST `/api/personal` và các thao tác con | Thông báo, yêu thích, chờ và báo sự cố | Phiên đăng nhập, riêng xử lý báo cáo theo vai trò |
| GET `/api/issues`, `/api/report` | Sự cố, báo cáo và CSV | Nhân viên |

## Triển khai và giới hạn

Demo chạy localhost từ Node.js, DB sinh bằng schema và seed. Môi trường thật cần lưu trữ bền vững, HTTPS, tắt buffering SSE, dữ liệu thật đúng quyền và chính sách vận hành. QR dùng địa chỉ `PUBLIC_ORIGIN`. Email ngoài hệ thống qua gateway tùy cấu hình. Xem [README](../README.md) và [RELEASE](RELEASE.md).
