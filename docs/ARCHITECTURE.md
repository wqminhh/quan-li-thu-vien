# Thiết kế, dữ liệu, API và triển khai

**Cập nhật 11/12/2026 · ứng dụng 1.0.2.**

```mermaid
flowchart LR
  B[Browser: sinh viên / thủ thư / kỹ thuật / quản trị] <-->|HTTP JSON + cookie| H[server.mjs]
  H -->|SSE revision| B
  H --> L[library.mjs: ghế, phiên, quyền]
  H --> R[registration.mjs: xác minh và reset]
  L --> X[extras.mjs: chờ, thông báo, báo cáo]
  L --> E[equipment.mjs: kho, mượn/trả]
  L --> D[(SQLite schema.sql)]
  H --> W[Quét nền: quá hạn, lời mời]
  W --> L
  W --> E
  R -. khi cấu hình .-> M[Cổng email HTTPS]
```

Giao diện `public/app.js` điều hướng và lịch; `admin.js` quản trị; `equipment.js` chỉ hiển thị loại/số lượng, yêu cầu đang xử lý và lịch sử; `tools.js` công cụ điều phối. `server.mjs` kiểm quyền từng route, cookie, giới hạn yêu cầu và quét nền. `library.mjs` xử lý đặt ghế, tài khoản, migration; `equipment.mjs` gán món nội bộ và ghi lượt mượn.

## Mô hình dữ liệu

```mermaid
erDiagram
  USERS ||--o{ SESSIONS : owns
  USERS ||--o{ BOOKINGS : books
  STUDY_SPACES ||--o{ SPACE_ZONES : contains
  ZONES ||--o{ SPACE_ZONES : maps
  ZONES ||--o{ SEATS : holds
  SEATS ||--o{ BOOKINGS : reserved
  BOOKINGS ||--o{ BOOKING_APPROVALS : reviewed
  BOOKINGS ||--o| VISITS : checked_in
  BOOKINGS ||--o{ AUDIT : changed
  EQUIPMENT_TYPES ||--o{ EQUIPMENT_ITEMS : groups
  EQUIPMENT_ITEMS ||--o{ EQUIPMENT_LOANS : lent
  USERS ||--o{ EQUIPMENT_LOANS : requests
  EQUIPMENT_LOANS ||--o{ EQUIPMENT_AUDIT : changed
```

`bookings` lưu online, trực tiếp, tạm ngưng và `checkin_deadline` theo lượt. `waitlist`, `notifications`, `revision` hỗ trợ chờ và đồng bộ. Mỗi loại dụng cụ có nhiều món nội bộ; mã chỉ dùng trong DB để ngăn cấp cùng một món hai lần. Bảng `rooms`, `room_groups` cũ vẫn giữ để migration và lịch sử, không mở đặt phòng nhóm trên UI. Ảnh ghế/dụng cụ không bắt buộc.

Khoảng `[a,b)` giao `[c,d)` khi `a<d && c<b`; trigger SQLite ngăn trùng ghế, sinh viên và món. Giao dịch `BEGIN IMMEDIATE` bảo toàn lượt cũ khi đổi thất bại.

## API và quyền

| API | Sinh viên | Thủ thư | Kỹ thuật | Quản trị |
| --- | --- | --- | --- | --- |
| `GET /api/catalog, /api/availability` | Xem trạng thái | Xem | Xem | Xem |
| `GET /api/bookings?mine=1` | Lịch của mình | Lịch của mình | Lịch của mình | Lịch của mình |
| `GET /api/bookings?date=…` | Cấm | Xem và nhận diện | **Chỉ xem** theo ngày | Xem |
| `POST/PATCH /api/bookings` | Lượt của mình | Điều phối | Cấm | Điều phối |
| `GET /api/dispatch-queue` | Cấm | Xem/xử lý | Cấm | Xem/xử lý |
| `GET /api/equipment` | Loại + lượt của mình | Loại | Loại, lượt sinh viên | Toàn bộ |
| `POST /api/equipment/configure` | Cấm | Cấm | Thêm tên/số lượng | Quản lý |
| `POST /api/equipment/action` | Hủy yêu cầu của mình | Cấm | Duyệt/giao/trả | Duyệt/giao/trả |
| `POST /api/password-reset/request, confirm` | Khi email gateway bật | Tương tự | Tương tự | Tương tự |
| `GET /api/events` | SSE revision | SSE revision | SSE revision | SSE revision |

Luồng đặt: chọn phòng/giờ → API trạng thái cả khoảng → xác nhận → SQLite kiểm/ghi → HTTP thành công → revision/SSE → tải lại. Xung đột trả 409. Luồng mượn: chọn loại → xác nhận → giao dịch chọn một món còn trống → kỹ thuật duyệt/giao/trả → thông báo + SSE. Luồng reset: mã 6 chữ số qua gateway, hết hạn 10 phút và tối đa 5 lần sai; đổi mật khẩu thu hồi phiên cũ. Yêu cầu email không lộ tài khoản có tồn tại.

## Triển khai và giới hạn

Node.js >=24.2, một tiến trình và SQLite cục bộ đã được thử. `npm run dev:demo` cố định `data-demo/`; `npm run dev` dùng `.env` và `DATA_DIR` vận hành. `.env.example` chỉ là mẫu, `.env` bị Git bỏ qua. Vận hành cần admin thật, HTTPS, `SECURE_COOKIE=1`, lưu trữ bền vững, proxy tắt buffering SSE và kiểm sao lưu/khôi phục. Email/SSO và triển khai tại trường chưa được xác minh.

Xem [SYSTEM-DESIGN](SYSTEM-DESIGN.md) để có kiến trúc, cấu trúc mã nguồn, sơ đồ trạng thái và đặc tả đầy đủ từng endpoint.
