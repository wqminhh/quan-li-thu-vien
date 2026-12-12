# Thiết kế hệ thống · Đặt chỗ Thư viện VJU

**Phiên bản 1.0.3 · cập nhật 12/12/2026 · Node.js ≥ 24.2 · SQLite · không framework**

Tài liệu này mô tả kiến trúc, cấu trúc mã nguồn, mô hình dữ liệu, quy tắc nghiệp vụ và
đặc tả API của ứng dụng đặt chỗ ngồi tại Phòng 501 và Phòng căn tin 512 (VJU), kèm
phân hệ mượn dụng cụ của Phòng kỹ thuật. Mục tiêu đo lường, phạm vi, giả định và ràng
buộc được chốt riêng tại [GOALS-SCOPE](GOALS-SCOPE.md).

---

## 1. Mục tiêu và phạm vi

### 1.1 Mục tiêu

| Mục tiêu | Cách hiện thực |
| --- | --- |
| Một lịch chung cho đặt online và xếp trực tiếp | Bảng `bookings` dùng chung, khóa trùng bằng trigger SQLite |
| Không bán/tranh trùng một ghế | Trigger `guard_booking_insert/update` + giao dịch `BEGIN IMMEDIATE` |
| Sinh viên tự phục vụ | Đăng ký/đăng nhập, đặt – đổi – hủy – gia hạn – trả ghế, danh sách chờ |
| Nhân viên xử lý tại quầy | Hàng đợi điều phối, duyệt, xác nhận có mặt, đổi chỗ, tạm ngưng phòng |
| Mượn dụng cụ | Loại + số lượng, yêu cầu, duyệt/giao/trả, theo dõi quá hạn |
| Đồng bộ nhiều phiên | SSE phát `revision`, trình duyệt tải lại dữ liệu |
| Chạy nhẹ, một tiến trình | HTTP thuần Node, SQLite nhúng, không build frontend |

### 1.2 Ngoài phạm vi

- Đặt độc quyền cả phòng / đặt phòng nhóm (bảng `rooms`, `room_groups` chỉ còn để migration).
- Thanh toán, SSO trường, đặt qua mobile app native.
- Đa tầng: hệ thống chỉ phục vụ **một tầng** (`floorId()` luôn lấy `MIN(id)`).

### 1.3 Vai trò

| Vai trò (`users.role`) | Quyền chính |
| --- | --- |
| `student` | Đặt ghế của mình, chờ ghế, báo sự cố, yêu cầu mượn dụng cụ |
| `staff` | Điều phối ghế, duyệt/check-in, xếp trực tiếp, tạm ngưng phòng, xem báo cáo, quản lý ghế, in QR |
| `technical` | Quản lý dụng cụ, duyệt/giao/trả; xem lịch ghế **chỉ đọc** |
| `admin` | Toàn bộ quyền `staff` + `technical` + cấu hình, tài khoản, quy định |

---

## 2. Kiến trúc tổng thể

### 2.1 Sơ đồ thành phần

```mermaid
flowchart LR
  subgraph Client
    B["Browser<br/>index.html + app.js<br/>admin.js · equipment.js · tools.js"]
  end

  subgraph Server["Node.js · một tiến trình"]
    H["server.mjs<br/>router · auth · cookie · rate limit · SSE"]
    L["library.mjs<br/>ghế · phiên · quyền · migration"]
    R["registration.mjs<br/>xác minh email · reset mật khẩu"]
    X["extras.mjs<br/>chờ · thông báo · báo cáo"]
    E["equipment.mjs<br/>kho · mượn/trả"]
    T["Bộ quét nền 1s<br/>quá hạn · waitlist · mail"]
  end

  DB[("SQLite<br/>WAL · trigger chống trùng")]
  MAIL["Cổng email HTTPS<br/>(tùy chọn)"]

  B -->|"HTTP JSON + cookie"| H
  H -.->|"SSE event: change"| B
  H --> L
  H --> R
  L --> X
  L --> E
  L --> DB
  X --> DB
  E --> DB
  R -.->|"POST {to,subject,text}"| MAIL
  T --> L
  T --> X
  T --> E
```

### 2.2 Trách nhiệm từng lớp

| Lớp | Tệp | Trách nhiệm |
| --- | --- | --- |
| Giao diện | `public/*` | Render sơ đồ, form, hộp thoại; gọi API; lắng nghe SSE |
| HTTP / routing | `server.mjs` | Chuẩn hóa JSON, kiểm `Content-Type`, giới hạn body, cookie, CSP, rate limit, chọn route |
| Nghiệp vụ ghế | `library.mjs` | Đặt/đổi/hủy/gia hạn/trả, quy tắc giờ, quyền, migration, catalog, báo cáo dữ liệu nền |
| Nghiệp vụ phụ | `extras.mjs` | Waitlist, thông báo, nhắc giờ, báo cáo utilization, gửi email |
| Dụng cụ | `equipment.mjs` | Loại/món, yêu cầu, chuyển trạng thái, quét quá hạn |
| Đăng ký / reset | `registration.mjs` | OTP email trong RAM, giới hạn tần suất, không lộ email tồn tại |
| Dữ liệu | `schema.sql` | DDL, CHECK, trigger chống trùng, bảng phụ trợ |

### 2.3 Vòng đời một request

```mermaid
sequenceDiagram
  participant C as Client
  participant S as server.mjs
  participant L as library/extras/equipment
  participant D as SQLite

  C->>S: HTTP request (JSON + cookie)
  S->>S: Header bảo mật, parse URL
  alt Tài nguyên tĩnh / media
    S-->>C: File + cache
  else API
    S->>S: Chặn cross-site (Sec-Fetch-Site), đọc token
    S->>L: viewer(token)
    S->>L: Gọi hàm nghiệp vụ (đã kiểm quyền)
    L->>D: BEGIN IMMEDIATE → SELECT/INSERT/UPDATE
    D-->>L: Kết quả hoặc RAISE(ABORT)
    L-->>S: Object / Problem(status)
    S->>D: revision +1 (trigger hoặc change())
    S-->>C: JSON + status
    S-->>C: SSE event: change (broadcast)
  end
```

### 2.4 Tác vụ nền

`setInterval` mặc định **1 giây** (`sweepMs`), chạy độc lập với request:

| Chu kỳ | Việc |
| --- | --- |
| 1 s | `library.sweep()`: hết hạn check-in, chuyển `completed`, cảnh báo quá hạn, xóa session hết hạn |
| 1 s | `extras.waiting()`: cấp ghế từ waitlist, hết hạn giữ chỗ |
| 1 s | `extras.remind()`: nhắc trước giờ đặt 15 phút, trước giờ hết 10 phút |
| 1 s | `equipment.sweep()`: hủy yêu cầu hết khung, hủy theo lượt ghế, nhắc/quá hạn trả |
| 1 s | `broadcast()`: nếu `revision` đổi thì phát SSE |
| ≥ 3 s | `extras.deliver()`: gửi tối đa 1 email/lần, `Idempotency-Key` |
| ≥ 15 s | `registration.expire()`, heartbeat SSE `: heartbeat`, dọn rate-limit |

Timer gọi `unref()` nên không giữ tiến trình sống. Khi khởi động lại, lần quét đầu tiên
xử lý ngay các lượt quá hạn và phần thời gian còn lại.

### 2.5 Đồng bộ thời gian thực

- `revision` là bộ đếm đơn trị trong bảng `revision(id=1)`.
- Trigger `track_booking_insert/update` và mọi thao tác `change()` đều tăng bộ đếm.
- `GET /api/events` giữ kết nối `text/event-stream`; server ghi:
  ```
  retry: 1500
  event: change
  data: <revision>
  ```
- Client so sánh revision và tải lại dữ liệu (không nhận payload nghiệp vụ).
- Keep-alive bằng comment `: heartbeat` mỗi 15 giây để proxy không đóng kết nối.

---

## 3. Cấu trúc mã nguồn

```
quan-li-thu-vien/
├─ server.mjs            # HTTP server, routing, cookie, SSE, rate limit (324 dòng)
├─ library.mjs           # Lõi nghiệp vụ: auth, đặt chỗ, admin, migration (~915 dòng)
├─ extras.mjs            # Waitlist, notifications, report, email (~280 dòng)
├─ equipment.mjs         # Kho và mượn/trả dụng cụ (~246 dòng)
├─ registration.mjs      # OTP đăng ký + quên mật khẩu (~93 dòng)
├─ schema.sql            # DDL + trigger (199 dòng)
├─ public/
│  ├─ index.html         # Shell một trang, hash routing
│  ├─ app.js             # Trang đặt chỗ, chỗ của tôi, đăng nhập, SSE (~69 KB)
│  ├─ admin.js           # Trang quản trị
│  ├─ equipment.js       # Trang mượn dụng cụ
│  ├─ tools.js           # Panel cá nhân + công cụ điều phối
│  ├─ styles.css         # Design system, responsive 390/1440 px
│  └─ vju-logo.webp, vju-icon.png
├─ scripts/
│  ├─ run-demo.mjs               # Chạy DEMO_MODE tách biệt (data-demo/)
│  ├─ provision-pilot-accounts.mjs
│  └─ check-browser.mjs          # Kiểm thử trình duyệt
├─ test/library.test.mjs # 65 KB test tích hợp (node:test)
├─ data/                 # SQLite vận hành (không commit)
├─ data-demo/            # SQLite demo
├─ docs/                 # Hồ sơ dự án
└─ .env.example
```

### 3.1 Phân chia module

| Module | Export | Ghi chú |
| --- | --- | --- |
| `library.mjs` | `openLibrary`, `Problem`, `validateStudentPassword`, `zoneDate` | Trả về object `{ db, login, register, viewer, ... , extras, equipment }` |
| `extras.mjs` | `addExtras(deps)` | Nhận dependency injection (`get/all/run/transaction/...`) từ `library.mjs` |
| `equipment.mjs` | `equipmentService(db, deps)` | Dùng chung `Problem`, `enforceSlot`, `change` |
| `registration.mjs` | `studentRegistration(library, opts)` | OTP lưu trong `Map` RAM, mất khi restart |

Frontend dùng ES module thuần, `app.js` import `admin.js`, `equipment.js`, `tools.js`.
Điều hướng bằng hash: `#dat-cho`, `#cho-cua-toi`, `#dung-cu`, `#lich-su`,
`#dieu-phoi`, `#quan-tri`.

---

## 4. Thiết kế dữ liệu

### 4.1 ERD

```mermaid
erDiagram
  USERS ||--o{ SESSIONS : "owns"
  USERS ||--o{ BOOKINGS : "books"
  USERS ||--o{ NOTIFICATIONS : "receives"
  USERS ||--o{ FAVORITES : "saves"
  USERS ||--o{ ISSUES : "reports"
  USERS ||--o{ WAITLIST : "waits"
  USERS ||--o{ EQUIPMENT_LOANS : "requests"

  FLOORS ||--o{ ZONES : "contains"
  FLOORS ||--o| FLOOR_LAYOUTS : "has"
  STUDY_SPACES ||--o{ SPACE_ZONES : "groups"
  ZONES ||--o| SPACE_ZONES : "maps to"
  ZONES ||--o{ SEATS : "holds"
  SEATS ||--o{ BOOKINGS : "reserved"
  SEATS ||--o{ FAVORITES : "saved"
  SEATS ||--o{ ISSUES : "reported"
  SEATS ||--o| SEAT_QR : "prints"
  SEATS ||--o| ROOMS : "legacy"

  BOOKINGS ||--o{ AUDIT : "changed"
  BOOKINGS ||--o| VISITS : "checked in"
  BOOKINGS ||--o| BOOKING_APPROVALS : "approved"
  BOOKINGS ||--o| ROOM_GROUPS : "legacy"
  BOOKINGS ||--o| ROOM_MAINTENANCE : "legacy"
  BOOKINGS ||--o{ WAITLIST : "offered"

  EQUIPMENT_TYPES ||--o{ EQUIPMENT_ITEMS : "groups"
  EQUIPMENT_ITEMS ||--o{ EQUIPMENT_LOANS : "lent"
  EQUIPMENT_LOANS ||--o{ EQUIPMENT_AUDIT : "changed"
  BOOKINGS ||--o{ EQUIPMENT_LOANS : "attached to"
```

### 4.2 Nhóm bảng

**Định danh và phiên**

| Bảng | Khóa | Cột chính | Ghi chú |
| --- | --- | --- | --- |
| `users` | `id` | `email` UNIQUE, `name`, `student_code` UNIQUE, `role`, `password`, `enabled` | `password = salt:scrypt` |
| `sessions` | `token` | `user_id`, `expires` | 7 ngày, xóa khi logout/đổi mật khẩu/quét |

**Không gian vật lý**

| Bảng | Khóa | Cột chính |
| --- | --- | --- |
| `floors` | `id` | `name` (chỉ một tầng) |
| `floor_layouts` | `floor_id` | Đánh dấu sơ đồ đã cài |
| `zones` | `id` | `floor_id`, `name`, `kind` ∈ {quiet, group}, `photo` |
| `study_spaces` | `id` | `name`, `layout` ∈ {library, canteen, grid}, `enabled` |
| `space_zones` | `zone_id` | `space_id` — ánh xạ khu ↔ phòng |
| `seats` | `id` TEXT | `zone_id`, `x`/`y` 0–11, `outlet`, `window`, `accessible`, `photo`, `published` |
| `photos` | `id` (32 hex) | `mime`, `content` BLOB, phục vụ `/media/:id` |
| `seat_qr` | `seat_id` | `token` ngẫu nhiên cho link check-in |

**Đặt chỗ**

| Bảng | Khóa | Cột chính |
| --- | --- | --- |
| `bookings` | `id` | `seat_id`, `user_id`, `guest`, `kind`, `status`, `starts`, `ends`, `created`, `first_start`, `checkin_deadline` |
| `booking_approvals` | `booking_id` | `approved_at` — duyệt riêng |
| `visits` | `booking_id` | `entered` — xác nhận có mặt thực tế |
| `audit` | `id` | `actor`, `booking_id`, `action`, `at`, `before_state`, `after_state` JSON |
| `waitlist` | `id` | `user_id`, `zone_id`, `starts`, `ends`, `state`, `booking_id`, `hold_until` |
| `notifications` | `id` | `user_id`, `event_key`, `title`, `detail`, `seen`, `emailed`, `attempts`, `next_attempt` |
| `favorites` | `(user_id, seat_id)` | Ghế yêu thích |
| `issues` | `id` | `user_id`, `seat_id`, `category` ∈ {seat, outlet, photo}, `detail`, `resolved` |
| `rules` | `id=1` | `advance_days`, `min_minutes`, `max_minutes`, `step_minutes`, `grace_minutes`, `guests` |
| `hours` | `day` 0–6 | `opens`, `closes` (phút trong ngày) |
| `holidays` | `date` | `name` |
| `revision` | `id=1` | `value` — bộ đếm SSE |

**Dụng cụ**

| Bảng | Khóa | Cột chính |
| --- | --- | --- |
| `equipment_settings` | `id=1` | `allow_standalone` |
| `equipment_types` | `id` | `name` UNIQUE, `fixed` |
| `equipment_items` | `id` TEXT | `type_id`, `location`, `note`, `photo`, `state` ∈ {ready, maintenance, retired} |
| `equipment_loans` | `id` | `item_id`, `user_id`, `booking_id`, `starts`, `ends`, `state`, `handed_at`, `returned_at`, `return_note` |
| `equipment_audit` | `id` | `actor`, `loan_id`, `action`, `before_state`, `after_state` |

### 4.3 Bất biến dữ liệu (enforced in DB)

| Bất biến | Cơ chế |
| --- | --- |
| Không hai lượt chiếm cùng ghế trong khoảng giao nhau | `guard_booking_insert/update` → `RAISE(ABORT,'seat_overlap')` |
| Một sinh viên không có hai lượt online giao nhau | `RAISE(ABORT,'student_overlap')` (chỉ `reserved/active`) |
| Một món dụng cụ không bị giữ/giao hai lần | `equipment_no_overlap_insert/update` → `equipment_overlap` |
| `ends > starts`, tọa độ `0..11`, role/status hợp lệ | `CHECK` trong `schema.sql` |
| Lượt online phải có `user_id`; walk-in có đúng một trong `user_id`/`guest` | `CHECK` trên `bookings` |
| Ghế đã publish và thuộc phòng đang bật | `liveSeat()` + subquery `space_zones`/`study_spaces` |
| Mọi thay đổi lịch đều tăng revision | Trigger + `change()` |

Giao khoảng: `[a,b)` giao `[c,d)` khi và chỉ khi `a < d && c < b`. Vì vậy hai lượt
liền nhau (10:00–11:00 và 11:00–12:00) **không** bị coi là trùng.

### 4.4 Thời gian

- Mọi mốc thời gian lưu **epoch milliseconds**.
- Múi giờ cố định `Asia/Ho_Chi_Minh` = UTC+7 (`offset = 420 phút`).
- `zoneDate(ms)` trả `YYYY-MM-DD`; `dayStart(date)` trả mốc `00:00 +07:00`.
- Quy đổi giờ mở cửa: phút tính từ 00:00 địa phương (`480` = 08:00, `1260` = 21:00).

---

## 5. Thiết kế nghiệp vụ

### 5.1 Vòng đời lượt đặt (`bookings.status`)

```mermaid
stateDiagram-v2
  [*] --> reserved: POST online
  [*] --> active: walk-in (có visit)
  [*] --> blocked: tạm ngưng

  reserved --> reserved: approve (ghi booking_approvals)
  reserved --> active: checkin (staff, ghi visits)
  reserved --> cancelled: cancel / deny
  reserved --> expired: quá hạn check-in / sweep
  active --> released: release (trả ghế sớm)
  active --> completed: hết giờ (sweep)
  blocked --> cancelled: staff hủy
  blocked --> completed: hết giờ
  cancelled --> [*]
  released --> [*]
  expired --> [*]
  completed --> [*]
```

- `kind`: `online` (sinh viên), `walkin` (tại quầy), `block` (bảo trì).
- `online` luôn bắt đầu `reserved`; phải **duyệt** rồi mới **check-in**.
- `walkin` vào thẳng `active` + tạo `visits` ngay.
- `block` là bản ghi chiếm ghế, không có người dùng.

### 5.2 Quy tắc khung giờ (`rules`)

| Tham số | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `advance_days` | 7 | Đặt trước tối đa 7 ngày |
| `min_minutes` | 30 | Thời lượng tối thiểu |
| `max_minutes` | 240 | Thời lượng tối đa mỗi lượt (kể cả gia hạn) |
| `step_minutes` | 30 | Bước thời gian, phải chia hết 1440 |
| `grace_minutes` | 15 | Hạn check-in kể từ `starts` (phải `< min_minutes`) |
| `guests` | 1 | Cho phép lượt khách không có mã sinh viên |

Áp dụng bởi `enforceSlot(start, end, now, kind)`:

1. `start < end`, là số hợp lệ.
2. Online: `start ≥ now`, `start` chia hết bước 30 phút, trong phạm vi `advance_days`.
3. Thời lượng trong `[min, max]` và chia hết `step`.
4. Toàn bộ khoảng nằm trong giờ mở cửa của ngày và ngày đó không phải holiday.
5. Block: bắt đầu từ hiện tại trở đi, không giới hạn thời lượng như online.

`checkin_deadline = starts + grace_minutes`. Khi migration dữ liệu cũ, hạn được kẹp
trong `[starts, min(ends - 1 phút, starts + grace)]` để không có hạn vô nghĩa.

### 5.3 Luồng đặt online

```mermaid
sequenceDiagram
  participant SV as Sinh viên
  participant UI as app.js
  participant API
  participant DB

  SV->>UI: Chọn phòng, ngày, giờ, thời lượng
  UI->>API: GET /api/availability?starts&ends&space_id
  API-->>UI: seats[] + status + slots[]
  SV->>UI: Chọn ghế, xác nhận
  UI->>API: POST /api/bookings {kind:"online", seat_id, starts, ends}
  API->>DB: BEGIN IMMEDIATE + INSERT
  alt Ghế còn trống
    DB-->>API: id mới
    API-->>UI: 201 booking
    API-->>UI: SSE change
    UI->>UI: Tải lại sơ đồ + "Chỗ của tôi"
  else Ghế vừa bị đặt
    DB-->>API: RAISE seat_overlap
    API-->>UI: 409 + suggestions[4 ghế cùng khu]
  end
```

### 5.4 Xếp chỗ trực tiếp (walk-in)

`POST /api/bookings` với `kind=walkin` (chỉ staff/admin):

- `student_code` có giá trị → tra `users` (role `student`, `enabled=1`), gán `user_id`.
- Không có mã → tạo `guest` (nếu `rules.guests = 1`).
- `starts = now`, `ends = now + minutes`.
- Trạng thái `active`, ghi `visits` ngay, không cần duyệt.

### 5.5 Duyệt, check-in và quá hạn

| Bước | API | Điều kiện |
| --- | --- | --- |
| Duyệt | `PATCH /api/bookings/:id {action:"approve"}` | `reserved`, chưa duyệt, staff |
| Check-in | `PATCH ... {action:"checkin"}` | đã duyệt, `now ≥ starts - 10 phút`, `now < ends` |
| Từ chối | `PATCH ... {action:"deny"}` | `reserved`, `kind=online` |
| Hủy do vắng | `PATCH ... {action:"cancel-no-show"}` | đã quá `checkin_deadline` |
| Tự giải phóng | nền | `MIN(checkin_deadline + 5 phút, ends) ≤ now` |

- `approve` chỉ ghi `booking_approvals`, **không** ghi `visits`.
- Quá hạn: hiện trong `/api/dispatch-queue` nhóm `overdue`, gửi thông báo cho staff,
  sau 5 phút (thời gian phản hồi) thì tự chuyển `expired`.
- Thông báo đã đọc/xử lý không chặn tự giải phóng; staff có thể `cancel-no-show` sớm.

### 5.6 Đổi, gia hạn, trả ghế

| Hành động | Ai | Quy tắc |
| --- | --- | --- |
| `reschedule` | Chủ lượt (student) | Chỉ `online`, `reserved`, trước `starts`; đổi ghế hoặc giờ (giữ nguyên thời lượng); đổi giờ phải duyệt lại |
| `extend` | Chủ lượt / staff | `reserved` hoặc `active`; tổng thời lượng ≤ `max_minutes`; vẫn trong giờ mở cửa |
| `release` | Chủ lượt / staff | Chỉ `active`; đặt `ends = max(starts+1, now)`, trạng thái `released` |
| `move` | staff | `reserved/active`; nếu đang `active`, cắt lượt cũ thành `released` và tạo lượt mới trong cùng transaction |
| `cancel` | Chủ lượt (trước giờ) / staff | `reserved` hoặc `blocked` |

`reschedule` và `move` dùng chung trigger chống trùng; nếu xung đột, transaction rollback
và lượt cũ được giữ nguyên.

### 5.7 Tạm ngưng phòng (`POST /api/space-block`)

Hai pha, một transaction:

1. **Preview** (`preview: true`): trả danh sách lượt bị ảnh hưởng + ghế thay thế khả dụng.
2. **Commit**: client gửi `decisions` cho **đúng từng lượt**:
   - `action: "cancel"` hoặc `action: "<seat_id>"` (chuyển sang ghế khác).
   - Phải khớp `seat_id`/`starts`/`ends` đã preview, nếu không trả `409`.
3. Tạo bản ghi `block` cho toàn bộ ghế published của phòng.

Từ chối nếu phòng đã có ghế bị block trong cùng khoảng, hoặc còn lượt `active`.

### 5.8 Danh sách chờ (waitlist)

```mermaid
stateDiagram-v2
  [*] --> waiting: POST /api/personal/wait
  waiting --> offered: nền tìm được ghế
  waiting --> expired: hết thời gian khả dụng
  waiting --> cancelled: người dùng hủy
  offered --> accepted: confirm-wait
  offered --> expired: hết hold_until
  offered --> cancelled: cancel-wait
  accepted --> [*]
```

- Đăng ký theo `(user_id, zone_id, starts, ends)`; unique index chặn trùng.
- Nền quét mỗi giây, chọn ghế trống đầu tiên theo `y, x`, tạo booking `reserved` và
  giữ chỗ đến `min(starts, now + 5 phút)`.
- Hết hạn giữ chỗ → booking `expired`, waitlist `expired`, gửi thông báo.
- Phần thời gian còn lại ngắn hơn `min_minutes` → kết thúc với lý do `no-time`.

### 5.9 Dụng cụ

```mermaid
stateDiagram-v2
  [*] --> requested: student gửi yêu cầu
  requested --> approved: technical duyệt
  requested --> cancelled: hủy / hết khung / lượt ghế kết thúc
  approved --> handed: bàn giao
  approved --> cancelled: hủy / hết khung / lượt ghế kết thúc
  handed --> returned: nhận lại
```

- **Yêu cầu nhanh** (`type_id`): chọn món `ready` đầu tiên, khung `now → now + 2 giờ`.
- **Theo lượt ghế** (`booking_id`): dùng đúng `starts/ends` của lượt đặt.
- **Mượn riêng** (`starts/ends`): chỉ khi `equipment_settings.allow_standalone = 1`,
  áp quy tắc giờ như online.
- `hand` chỉ trong khoảng `[starts - 10 phút, ends)`.
- Trả với `damaged: true` → món chuyển `maintenance`.
- Mỗi món có mã nội bộ `EQ-...`; UI chỉ hiển thị loại và số lượng.

### 5.10 Thông báo và email

- `notifications` có `UNIQUE(user_id, event_key)` để chống trùng.
- Sự kiện: đặt chỗ, duyệt, check-in, hủy, đổi chỗ/giờ, quá hạn, nhắc giờ, waitlist,
  duyệt/giao/trả dụng cụ, quá hạn trả.
- Nhân viên nhận bản sao sự kiện `dispatch-*` và `equipment-*`.
- `extras.deliver()` gửi **1 email mỗi 3 giây**, tối đa 5 lần, backoff tuyến tính
  (`60s × attempts`), bỏ qua tài khoản demo `@thu-vien.example`.
- Email lỗi chỉ log; không làm hỏng request.

### 5.11 Báo cáo

`GET /api/report?from&to` tính theo từng **khu × giờ × ngày**:

| Chỉ số | Công thức |
| --- | --- |
| `open_minutes` | Số phút mở cửa × số ghế, trừ thời gian `block` |
| `used_minutes` | Thời gian có `visits.entered`, giao với khung mở cửa |
| `utilization` | `used_minutes / open_minutes × 100` (1 chữ số thập phân) |
| `no_show` | Lượt `expired` bắt đầu trong giờ đó |
| `online` / `walkin` | Số lượt bắt đầu trong giờ đó |

Giới hạn 93 ngày/lần. `format=csv` trả file UTF-8 BOM, chống CSV injection
(tiền tố `'` cho ô bắt đầu bằng `= + - @`).

---

## 6. Đặc tả API

### 6.1 Quy ước chung

| Hạng mục | Quy ước |
| --- | --- |
| Base URL | `http://127.0.0.1:3000` (dev) · `https://sv22.bcse-vju.com` (vận hành) |
| Định dạng | JSON UTF-8; request phải `Content-Type: application/json` (trừ upload ảnh) |
| Xác thực | Cookie `library_session` (hex 64), `HttpOnly; SameSite=Strict; Max-Age=604800` |
| Thời gian | epoch milliseconds |
| Giới hạn body JSON | 20.000 byte |
| Giới hạn ảnh | 5.000.000 byte |
| Rate limit | 20 yêu cầu/phút cho mỗi `(đường dẫn, IP)` ở login/register/reset |
| Cache | API: `Cache-Control: no-store`; media: `public,max-age=86400` |
| Lỗi | `{"error":"...","...extras"}` |

**Mã trạng thái dùng trong hệ thống**

| Mã | Ý nghĩa |
| --- | --- |
| 200 | Thành công |
| 201 | Tạo mới (booking, yêu cầu mượn, upload) |
| 202 | Đã gửi mã xác minh, cần bước tiếp |
| 400 | Dữ liệu/khung giờ không hợp lệ |
| 401 | Chưa đăng nhập / sai mật khẩu |
| 403 | Sai vai trò, cross-site, hoặc chức năng bị khóa |
| 404 | Không tìm thấy ghế/lượt/mục |
| 409 | Xung đột lịch, trạng thái đã đổi, trùng dữ liệu |
| 413 | Body quá lớn |
| 415 | Sai `Content-Type` |
| 429 | Quá nhiều lần thử |
| 500 | Lỗi máy chủ |
| 503 | Chưa cấu hình email gateway |

### 6.2 Bảng tổng hợp endpoint

Chú thích quyền: **P** = công khai, **SV** = student, **TT** = staff, **KT** = technical,
**QT** = admin. Ô trống = không được phép.

| # | Method | Path | P | SV | TT | KT | QT | Mục đích |
| --- | --- | :-: | :-: | :-: | :-: | :-: | --- |
| 1 | GET | `/`, `/app.js`, `/admin.js`, `/equipment.js`, `/tools.js`, `/styles.css`, `/vju-*` | ✓ | | | | | Tài nguyên tĩnh |
| 2 | GET | `/media/:id` | ✓ | | | | | Ảnh ghế/khu/dụng cụ (32 hex) |
| 3 | GET | `/api/events` | ✓ | ✓ | ✓ | ✓ | ✓ | SSE revision |
| 4 | GET | `/api/catalog` | ✓ | ✓ | ✓ | ✓ | ✓ | Phòng, khu, quy định, giờ, ngày nghỉ |
| 5 | GET | `/api/availability` | ✓ | ✓ | ✓ | ✓ | ✓ | Trạng thái ghế + slot trống |
| 6 | POST | `/api/login` | ✓ | | | | | Đăng nhập |
| 7 | POST | `/api/register` | ✓ | | | | | Đăng ký sinh viên (OTP) |
| 8 | POST | `/api/logout` | ✓ | ✓ | ✓ | ✓ | ✓ | Đăng xuất |
| 9 | PATCH | `/api/profile` | | ✓ | ✓ | ✓ | ✓ | Đổi họ tên |
| 10 | POST | `/api/profile/password` | | ✓ | ✓ | ✓ | ✓ | Đổi mật khẩu |
| 11 | POST | `/api/password-reset/request` | ✓ | | | | | Yêu cầu mã reset |
| 12 | POST | `/api/password-reset/confirm` | ✓ | | | | | Đặt lại mật khẩu bằng mã |
| 13 | GET | `/api/bookings?mine=1` | | ✓ | ✓ | ✓ | ✓ | Lịch của tôi (150 gần nhất) |
| 14 | GET | `/api/bookings?date=` | | | ✓ | ✓ | ✓ | Lịch theo ngày (KT chỉ đọc) |
| 15 | POST | `/api/bookings` | | ✓ | ✓ | | ✓ | Đặt online / walk-in / block |
| 16 | PATCH | `/api/bookings/:id` | | ✓ | ✓ | | ✓ | 9 hành động vòng đời |
| 17 | POST | `/api/space-block` | | | ✓ | | ✓ | Tạm ngưng cả phòng |
| 18 | GET | `/api/dispatch-queue` | | | ✓ | | ✓ | Hàng đợi quá hạn/chờ duyệt |
| 19 | GET | `/api/student?code=` | | | ✓ | | ✓ | Tra cứu sinh viên |
| 20 | POST | `/api/qr/:seatId` | | | ✓ | | ✓ | Tải ảnh QR check-in (GIF) |
| 21 | POST | `/api/check-in` | | | | | | Luôn 403 (route cũ) |
| 22 | PUT | `/api/upload/:target/:id` | | | ✓ | | | Ảnh ghế/khu (target = seat/zone) |
| 23 | GET | `/api/admin` | | | ✓ | | ✓ | Ghế; users/audit chỉ QT |
| 24 | POST | `/api/admin/:type` | | | ✓* | | ✓ | `seat` cho TT, còn lại QT |
| 25 | GET | `/api/equipment` | | ✓ | ✓ | ✓ | ✓ | Loại, món, lượt mượn |
| 26 | POST | `/api/equipment/request` | | ✓ | | | | Yêu cầu mượn |
| 27 | POST | `/api/equipment/action` | | ✓ | | ✓ | ✓ | Duyệt/giao/trả/hủy |
| 28 | POST | `/api/equipment/configure` | | | | ✓ | ✓ | Kho, loại, món, cài đặt |
| 29 | POST | `/api/equipment/state` | | | | ✓ | ✓ | ready/maintenance/retired |
| 30 | PUT | `/api/equipment-photo/:id` | | | | ✓ | ✓ | Ảnh dụng cụ |
| 31 | GET | `/api/personal` | | ✓ | ✓ | ✓ | ✓ | Yêu thích, thông báo, waitlist |
| 32 | POST | `/api/personal/:action` | | ✓ | ✓ | ✓ | ✓ | 7 hành động cá nhân |
| 33 | GET | `/api/issues` | | | ✓ | | ✓ | Danh sách sự cố |
| 34 | GET | `/api/report` | | | ✓ | | ✓ | Thống kê (JSON/CSV) |

\* `POST /api/admin/seat` cho phép `staff`; mọi `type` khác yêu cầu `admin`.

### 6.3 Chi tiết endpoint

#### 6.3.1 Công khai

**`GET /api/catalog`**

```json
{
  "floors": [{ "id": 1, "name": "Tầng 1" }],
  "roomLayout": true,
  "spaces": [
    { "id": 501, "name": "Phòng 501", "layout": "library", "enabled": 1 },
    { "id": 512, "name": "Phòng căn tin 512", "layout": "canteen", "enabled": 1 }
  ],
  "zones": [{ "id": 1, "floor_id": 1, "name": "Dãy A · Sát cửa sổ", "kind": "quiet", "photo": null, "space_id": 501 }],
  "rules": { "id": 1, "advance_days": 7, "min_minutes": 30, "max_minutes": 240,
             "step_minutes": 30, "grace_minutes": 15, "guests": 1 },
  "hours": [{ "day": 1, "opens": 480, "closes": 1260 }],
  "holidays": [{ "date": "2026-01-01", "name": "Tết Dương lịch" }],
  "now": 1797000000000,
  "demo": false,
  "viewer": { "id": 5, "name": "Nguyễn Minh Anh", "role": "student",
              "email": "a@st.vju.ac.vn", "student_code": "SV001" },
  "registration": { "enabled": true, "domain": "st.vju.ac.vn",
                    "verify": true, "unverified": false, "passwordReset": true }
}
```

`viewer` là `null` nếu chưa đăng nhập. `registration.enabled` cho biết form đăng ký có mở.

**`GET /api/availability`**

Tham số:

| Tên | Kiểu | Bắt buộc | Ghi chú |
| --- | --- | --- | --- |
| `mode=live` | string | hoặc | Xem trạng thái hiện tại; cần `minutes` |
| `minutes` | int | với `live` | Độ dài cửa sổ xem |
| `starts`, `ends` | epoch ms | hoặc | Xem đúng khoảng |
| `space_id` | int | không | Mặc định 501 |

```json
{
  "starts": 1797000000000,
  "ends": 1797005400000,
  "seats": [
    { "id": "T1-A01", "zone_id": 1, "x": 0, "y": 0, "outlet": 1, "window": 1,
      "accessible": 0, "photo": null, "published": 1,
      "floor_id": 1, "space_id": 501,
      "status": "free", "availableUntil": 1797009000000,
      "slots": [1797000000000, 1797001800000] }
  ]
}
```

`status` ∈ `free | reserved | active | blocked | closed`. `availableUntil` là mốc sớm
nhất ghế bị chiếm sau `starts` (hoặc giờ đóng cửa). `slots` là các giờ bắt đầu khả dụng
với đúng thời lượng đã chọn.

**`POST /api/login`**

```json
{ "email": "sinhvien@thu-vien.example", "password": "12345678" }
```

→ `200` + `Set-Cookie` + `viewer`. Sai → `401 {"error":"Email hoặc mật khẩu không đúng."}`
Quá 20 lần/phút → `429`.

**`POST /api/register`**

```json
{ "email": "a@st.vju.ac.vn", "password": "01234567",
  "confirmPassword": "01234567", "code": "123456" }
```

| Trường hợp | Kết quả |
| --- | --- |
| Chưa bật đăng ký | `403` |
| Sai domain | `400` |
| Chưa có `code`, gateway bật | `202 {"verification":true}` (gửi OTP 6 số, hạn 10 phút, 5 lần thử) |
| `code` đúng | `200` + cookie + `viewer` |
| Gateway tắt nhưng cho phép chưa xác minh | `200` ngay |

**`POST /api/password-reset/request`** → luôn `{"ok":true}` nếu hợp lệ (không lộ email tồn tại).
**`POST /api/password-reset/confirm`** → đặt mật khẩu mới, thu hồi toàn bộ session, `{"ok":true}`.

#### 6.3.2 Tài khoản

**`PATCH /api/profile`** — chỉ chấp nhận `name`:

```json
{ "name": "Nguyễn Minh Anh" }
```

**`POST /api/profile/password`**

```json
{ "currentPassword": "01234567", "newPassword": "87654321", "confirmPassword": "87654321" }
```

Quy tắc mật khẩu: **sinh viên** 8–256 **chữ số**; **nhân viên** 10–256 ký tự.
Đổi mật khẩu thu hồi mọi session khác.

#### 6.3.3 Đặt chỗ

**`GET /api/bookings?mine=1`** → mảng lượt của chính mình, kèm:

```json
[{
  "id": 41, "seat_id": "T1-A03", "kind": "online", "status": "reserved",
  "starts": 1797000000000, "ends": 1797005400000,
  "checkin_deadline": 1797000900000,
  "zone_name": "Dãy A · Sát cửa sổ", "space_name": "Phòng 501", "space_id": 501,
  "approved": 1, "denied": 0, "overdue": 0, "maintenance_reason": null
}]
```

**`GET /api/bookings?date=YYYY-MM-DD`** (staff/admin, technical chỉ đọc) → thêm
`name`, `student_code`, `email`, `awaiting_claim`.

**`POST /api/bookings`**

```json
// Online
{ "kind": "online", "seat_id": "T1-A03", "starts": 1797000000000, "ends": 1797005400000 }

// Walk-in (staff)
{ "kind": "walkin", "seat_id": "T1-A03", "minutes": 120,
  "student_code": "SV001", "guest": "" }

// Block (staff) — thường dùng /api/space-block
{ "kind": "block", "seat_id": "T1-A03", "starts": 1797000000000, "ends": 1797005400000 }
```

→ `201` trả nguyên bản ghi `bookings`. Xung đột ghế:

```json
{ "error": "Chỗ vừa có thay đổi và không còn trống trong khung giờ này.",
  "suggestions": ["T1-A04", "T1-A05", "T1-A07", "T1-A08"] }
```

**`PATCH /api/bookings/:id`**

Body chung: `{ "action": "..." }`.

| `action` | Trường thêm | Quyền | Kết quả |
| --- | --- | --- | --- |
| `reschedule` | `seat_id`, `starts` (giữ `ends`) | SV chủ lượt | Cập nhật, xóa duyệt cũ nếu đổi giờ |
| `approve` | — | TT/QT | Ghi `booking_approvals` |
| `checkin` | — | TT/QT | `active` + `visits` |
| `deny` | — | TT/QT | `cancelled` |
| `cancel` | — | chủ lượt/TT/QT | `cancelled` hoặc `expired` nếu quá hạn |
| `cancel-no-show` | — | TT/QT | `expired` |
| `release` | — | chủ lượt/TT/QT | `released`, cắt `ends` |
| `extend` | `minutes` | chủ lượt/TT/QT | Cộng thêm thời lượng |
| `move` | `seat_id` | TT/QT | Đổi ghế; nếu `active` tạo bản ghi mới |

→ `200` trả bản ghi sau cập nhật + `approved`.

**`POST /api/space-block`**

```json
{ "space_id": 501, "starts": 1797000000000, "ends": 1797005400000,
  "reason": "Bảo trì điều hòa", "preview": true }
```

→ `{ "affected": [{ ...booking, "alternatives": ["T1-B01"] }] }`

Commit:

```json
{ "space_id": 501, "starts": 1797000000000, "ends": 1797005400000,
  "reason": "Bảo trì điều hòa",
  "decisions": { "41": { "seat_id": "T1-A03", "starts": 1797000000000,
                          "ends": 1797005400000, "action": "T1-B01" } } }
```

→ `{ "processed": 1, "blocked": 33 }`

**`GET /api/dispatch-queue`**

```json
[{ "id": 41, "seat_id": "T1-A03", "starts": 1797000000000, "ends": 1797005400000,
   "checkin_deadline": 1797000900000, "space_id": 501,
   "name": "Nguyễn Minh Anh", "student_code": "SV001",
   "auto_release_at": 1797001200000, "queue_group": "pending" }]
```

`queue_group`: `overdue` → `pending` (chưa duyệt) → `due` (đã duyệt, sắp/đã đến giờ).

**`POST /api/qr/:seatId`** → `image/gif` mã QR chứa
`<origin>/#check-in=<token>`; tạo token mới nếu chưa có.

**`PUT /api/upload/seat/:id`** hoặc `/api/upload/zone/:id` — body nhị phân
`Content-Type: image/png|jpeg|webp`, kiểm magic bytes, → `{"photo":"/media/<32hex>"}`.

#### 6.3.4 Quản trị

**`GET /api/admin`** (staff) → `{ seats, users, audit }`; `users`/`audit` rỗng với staff.

**`POST /api/admin/:type`**

| `type` | Body | Ghi chú |
| --- | --- | --- |
| `rules` | `advance_days, min_minutes, max_minutes, step_minutes, grace_minutes, guests` | `grace < min`, bước chia hết 1440 |
| `hours` | `day, opens, closes, closed?` | `closed` → xóa ngày |
| `holiday` | `date, name, remove?` | Ngày nghỉ |
| `floor` | `id, name` | Chỉ một tầng |
| `space` | `id, name, layout, enabled` | Không tắt phòng còn lượt hiệu lực |
| `zone` | `id?, space_id, name, kind, floor_id?` | Tạo/cập nhật khu, chuyển phòng |
| `seat` | `id, zone_id, x, y, published, capacity=0` | Mã `T1-A01`, không trùng vị trí |
| `account` | `id? , email, name, role, student_code, password, enabled` | Sửa trạng thái hoặc tạo mới; không tự sửa chính mình |

→ `{ "id": <id mới hoặc null> }`.

#### 6.3.5 Dụng cụ

**`GET /api/equipment`**

```json
{
  "settings": { "id": 1, "allow_standalone": 0 },
  "types": [{ "id": 1, "name": "Ổ sạc", "fixed": 0, "total": 20, "available": 17 }],
  "items": [{ "id": "SAC-001", "type_id": 1, "location": "Phòng kỹ thuật",
              "note": "", "photo": null, "state": "ready" }],
  "loans": [{ "id": 7, "item_id": "SAC-001", "type_id": 1, "name": "Ổ sạc",
              "user_id": 5, "student_name": "Nguyễn Minh Anh",
              "student_code": "SV001", "starts": 1797000000000,
              "ends": 1797007200000, "state": "requested" }]
}
```

Sinh viên chỉ thấy `loans` của mình; `items` ẩn món `retired`.

**`POST /api/equipment/request`**

```json
{ "type_id": 1 }                                   // nhanh: 2 giờ từ bây giờ
{ "item_id": "SAC-001", "booking_id": 41 }         // theo lượt ghế
{ "item_id": "SAC-001", "starts": 1797000000000, "ends": 1797007200000 } // riêng
```

→ `201` trả `equipment_loans`.

**`POST /api/equipment/action`**

```json
{ "id": 7, "action": "approve" }                    // technical
{ "id": 7, "action": "hand" }
{ "id": 7, "action": "return", "note": "Trầy nhẹ", "damaged": true }
{ "id": 7, "action": "cancel" }                     // student (requested) hoặc staff
```

**`POST /api/equipment/configure`**

```json
{ "type": "stock", "name": "Ổ sạc", "quantity": 20 }
{ "type": "category", "name": "Bút bảng" }
{ "type": "item", "id": "SAC-021", "type_id": 1, "location": "Phòng kỹ thuật", "note": "" }
{ "type": "settings", "allow_standalone": 1 }       // chỉ admin
```

#### 6.3.6 Cá nhân, sự cố, báo cáo

**`GET /api/personal`**

```json
{
  "favorites": [{ "seat_id": "T1-A01", "zone_id": 1, "floor_id": 1 }],
  "notifications": [{ "id": 12, "title": "Đã giữ chỗ · Chờ duyệt",
                      "detail": "T1-A03 · 08:00 12/12/2026", "created": 1797000000000,
                      "seen": null, "booking_id": null, "booking_starts": null }],
  "unread": 3,
  "waitlist": [{ "id": 2, "starts": 1797000000000, "ends": 1797005400000,
                 "state": "offered", "hold_until": 1797000300000,
                 "name": "Dãy A · Sát cửa sổ", "seat_id": "T1-A09",
                 "end_reason": null }]
}
```

**`POST /api/personal/:action`**

| `action` | Body |
| --- | --- |
| `favorite` | `{ seat_id, remove? }` |
| `read` | `{}` — đánh dấu mọi thông báo đã đọc |
| `wait` | `{ zone_id, starts, ends }` |
| `confirm-wait` | `{ id }` |
| `cancel-wait` | `{ id }` |
| `issue` | `{ seat_id, category, detail }` |
| `resolve` | `{ id }` — staff |

→ `{ "ok": true }`.

**`GET /api/issues`** (staff) → 100 sự cố, chưa xử lý trước.

**`GET /api/report?from=2026-12-01&to=2026-12-12[&format=csv]`**

```json
[{ "floor": "Tầng 1", "zone": "Dãy A · Sát cửa sổ", "zone_id": 1, "hour": 8,
   "open_minutes": 330, "used_minutes": 210, "utilization": 63.6,
   "no_show": 0, "online": 4, "walkin": 1 }]
```

#### 6.3.7 SSE

```
GET /api/events
Accept: text/event-stream

retry: 1500
event: change
data: 187

: heartbeat
```

Client dùng `EventSource`, khi nhận `change` thì gọi lại các endpoint đang hiển thị.

### 6.4 Bảng mã lỗi nghiệp vụ

| HTTP | Thông điệp (rút gọn) | Nguồn |
| --- | --- | --- |
| 400 | `Khung giờ nằm ngoài giờ mở cửa hoặc rơi vào ngày nghỉ.` | `enforceSlot` |
| 400 | `Thời lượng nằm ngoài giới hạn đặt chỗ.` | `enforceSlot` |
| 400 | `Ngày đặt vượt quá số ngày đặt trước.` | `enforceSlot` |
| 400 | `Mật khẩu phải gồm từ 8 đến 256 chữ số.` | `validateStudentPassword` |
| 401 | `Đăng nhập để tiếp tục.` | hầu hết API |
| 403 | `Phòng kỹ thuật không có quyền đặt chỗ ngồi.` | `booking` |
| 403 | `Chỉ nhân viên có quyền...` | admin/report/QR/upload |
| 403 | `Hãy đến quầy để thủ thư duyệt nhận chỗ.` | `/api/check-in` |
| 404 | `Chỗ này chưa được đưa vào phục vụ.` | `liveSeat` |
| 409 | `Chỗ đã có lượt khác trong khung giờ này.` | trigger `seat_overlap` |
| 409 | `Sinh viên đã có một lượt trùng khung giờ.` | trigger `student_overlap` |
| 409 | `Dụng cụ đã được giữ trong khung giờ này.` | trigger `equipment_overlap` |
| 409 | `Lượt đặt đã quá hạn check-in và đang chờ thủ thư xử lý.` | `editBooking` |
| 409 | `Danh sách lượt đặt đã đổi. Hãy xem lại.` | `space-block` |
| 413 | `Tệp gửi lên quá lớn.` | `readBody` |
| 415 | `Yêu cầu cần có dữ liệu JSON.` | `readJson` |
| 429 | `Thử lại sau một phút.` | `limitAttempts` |
| 503 | `Chưa gửi được mã xác nhận...` | `registration` |

---

## 7. Bảo mật

| Lớp | Biện pháp |
| --- | --- |
| Mật khẩu | `scrypt(password, salt, 64)` + salt 16 byte; so sánh `timingSafeEqual`; không lưu plaintext |
| Phiên | Token 32 byte ngẫu nhiên; cookie `HttpOnly; SameSite=Strict; Secure` khi `SECURE_COOKIE=1`; hạn 7 ngày |
| CSRF | Cookie SameSite=Strict + chặn request non-GET có `Sec-Fetch-Site: cross-site` |
| XSS | `esc()` ở client; CSP `default-src 'self'; frame-ancestors 'none'; base-uri 'none'` |
| Clickjacking | `frame-ancestors 'none'` |
| MIME sniffing | `X-Content-Type-Options: nosniff` |
| Rò rỉ referrer | `Referrer-Policy: same-origin` |
| Duyệt thư mục | Chỉ phục vụ danh sách asset cố định + `/media/:32hex` |
| Tải ảnh | Kiểm `Content-Type` + magic bytes, giới hạn 5 MB |
| Rate limit | 20 lần/phút cho login/register/reset theo IP + path |
| OTP | 6 chữ số, hạn 10 phút, 5 lần thử, lưu hash SHA-256 (reset) hoặc RAM (đăng ký) |
| Không lộ tài khoản | Reset luôn trả `ok:true` dù email không tồn tại |
| Phân quyền | Kiểm ở tầng nghiệp vụ, không tin client; `viewer()` lấy từ DB mỗi request |
| Ghi dấu | `audit` / `equipment_audit` lưu before/after JSON cho thao tác của nhân viên |
| Ràng buộc DB | CHECK + trigger + FK, `PRAGMA foreign_keys=ON` |

Ghi chú: OTP đăng ký và reset lưu trong `Map` RAM nên **mất khi restart** và **không
dùng được khi chạy nhiều tiến trình**. Đây là giới hạn đã biết (một tiến trình).

---

## 8. Triển khai và vận hành

### 8.1 Cấu hình

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `PORT` | 3000 | Cổng lắng nghe |
| `HOST` | 127.0.0.1 | Nên giữ loopback sau Nginx |
| `DATA_DIR` | ./data | Thư mục SQLite bền vững |
| `DEMO_MODE` | 0 | 1 = tạo tài khoản/dữ liệu mẫu |
| `DEMO_PASSWORD` | — | Bắt buộc khi `DEMO_MODE=1`, ≥ 8 chữ số |
| `SECURE_COOKIE` | 0 | 1 khi chạy HTTPS |
| `PUBLIC_ORIGIN` | — | Gốc URL cho QR, ví dụ `https://thuvien...` |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | — | Tạo admin lần đầu (≥ 10 ký tự) |
| `MAIL_GATEWAY` / `MAIL_GATEWAY_KEY` | — | Endpoint `POST {to,subject,text}` |
| `ALLOW_UNVERIFIED_REGISTRATION` | 0 | Cho đăng ký không cần email |

### 8.2 Khởi động

```powershell
npm ci
Copy-Item .env.example .env   # điền ADMIN_EMAIL, ADMIN_PASSWORD, DATA_DIR
npm start                     # node --env-file-if-exists=.env server.mjs
npm run dev                   # watch mode
npm run dev:demo              # data-demo/, mật khẩu ngẫu nhiên in ra terminal
npm test                      # node --test
```

Chặn khởi động vận hành nếu: chưa có admin, hoặc DB còn email `@thu-vien.example`.

### 8.3 Vận hành thực tế

- systemd service `vju-library` chạy Node 24 tại `127.0.0.1:3000`.
- Nginx reverse proxy HTTPS → `proxy_buffering off` cho `/api/events`.
- SQLite + WAL trên ổ bền vững; sao lưu định kỳ bằng `sqlite3 .backup` hoặc copy khi
  dịch vụ dừng.
- Một tiến trình duy nhất; **không** chạy nhiều instance cùng `DATA_DIR`.

### 8.4 Kiểm thử

- `test/library.test.mjs`: đặt chỗ, chống trùng, quyền, quá hạn, waitlist, dụng cụ,
  migration, báo cáo. Bản 12/12/2026 đạt 34/34 ca.
- `scripts/check-browser.mjs`: kiểm giao diện 390/1440 px, hai phiên SSE, điều phối.
- Bằng chứng trong `docs/evidence/`.

---

## 9. Giới hạn đã biết

| Giới hạn | Ảnh hưởng | Hướng xử lý |
| --- | --- | --- |
| Một tiến trình Node | Không scale ngang | Giữ nguyên; hoặc chuyển sang Postgres + Redis nếu mở rộng |
| OTP trong RAM | Mất khi restart, không multi-instance | Lưu bảng `otp` có hạn |
| Không có framework/test HTTP chuẩn | Khó mở rộng route | Tách router table nếu tăng endpoint |
| SSE không xác thực | Chỉ lộ số revision | Chấp nhận được; có thể yêu cầu đăng nhập |
| Báo cáo tính trong JS | Chậm khi dữ liệu lớn | Đưa tổng hợp vào SQL/materialized |
| Không có khóa lạc quan ở client | Hai tab có thể gửi trùng thao tác | Đã chặn bằng trigger + trạng thái |
| Ảnh lưu BLOB SQLite | DB phình | Chuyển object storage khi > vài GB |
| `rooms`/`room_groups` còn trong schema | Dư thừa | Giữ để migration lịch sử |

---

## 10. Điểm mở rộng đề xuất

1. **Tách router**: bảng `{ method, pattern, handler, roles }` thay cho chuỗi `if`.
2. **OpenAPI**: sinh `openapi.json` từ bảng endpoint để kiểm thử hợp đồng.
3. **SSE có auth + lọc theo phòng** để giảm tải khi nhiều người xem.
4. **Idempotency-Key** cho `POST /api/bookings` và `POST /api/equipment/request`.
5. **Bảng `otp`** thay cho RAM, kèm giới hạn theo email.
6. **Nhật ký có cấu trúc** (JSON log) + mã tương quan cho từng request.
7. **Kiểm thử tải** 200 phiên đồng thời để xác nhận mục tiêu độ trễ.

---

## Phụ lục A · Ma trận quyền chi tiết

| Thao tác | student | staff | technical | admin |
| --- | :-: | :-: | :-: | :-: |
| Xem catalog/availability | ✓ | ✓ | ✓ | ✓ |
| Đặt online | ✓ | | | |
| Xếp walk-in / block | | ✓ | | ✓ |
| Đổi giờ/ghế của mình | ✓ | | | |
| Duyệt / check-in / từ chối | | ✓ | | ✓ |
| Đổi chỗ bất kỳ | | ✓ | | ✓ |
| Gia hạn / trả ghế | ✓ | ✓ | | ✓ |
| Xem lịch theo ngày | | ✓ | ✓ (đọc) | ✓ |
| Hàng đợi điều phối | | ✓ | | ✓ |
| Tạm ngưng phòng | | ✓ | | ✓ |
| In QR | | ✓ | | ✓ |
| Tải ảnh ghế/khu | | ✓ | | ✓ |
| Quản lý ghế (`admin/seat`) | | ✓ | | ✓ |
| Quản lý tài khoản/quy định | | | | ✓ |
| Xem mọi lượt mượn | | | ✓ | ✓ |
| Cấu hình kho | | | ✓ | ✓ |
| Duyệt/giao/trả dụng cụ | | | ✓ | ✓ |
| Đổi `allow_standalone` | | | | ✓ |
| Báo cáo/thống kê | | ✓ | | ✓ |
| Báo sự cố | ✓ | ✓ | ✓ | ✓ |
| Xử lý sự cố | | ✓ | | ✓ |
| Waitlist | ✓ | | | |

## Phụ lục B · Sơ đồ tuần tự đổi chỗ khi đang sử dụng

```mermaid
sequenceDiagram
  participant TT as Thủ thư
  participant API
  participant DB

  TT->>API: PATCH /api/bookings/41 {action:"move", seat_id:"T1-B02"}
  API->>DB: BEGIN IMMEDIATE
  API->>DB: SELECT booking 41
  API->>DB: UPDATE 41 SET status='released', ends=now
  API->>DB: INSERT booking mới (T1-B02, now..ends)
  alt Ghế mới trống
    API->>DB: INSERT visits, audit, notification
    DB-->>API: COMMIT
    API-->>TT: 200 booking mới
  else Ghế mới vừa bị chiếm
    DB-->>API: RAISE seat_overlap
    API->>DB: ROLLBACK (lượt 41 giữ nguyên)
    API-->>TT: 409
  end
```

---

*Tài liệu liên quan: [ARCHITECTURE](ARCHITECTURE.md) · [PROJECT](PROJECT.md) ·
[RISKS](RISKS.md) · [TEST-REPORT](TEST-REPORT.md).*
