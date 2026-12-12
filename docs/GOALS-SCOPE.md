# Mục tiêu và phạm vi dự án

**Hệ thống đặt chỗ ngồi Thư viện VJU · CSE3045 · phiên bản 1.0.3 · 12/12/2026**

Tài liệu này chốt **vì sao** dự án tồn tại (mục tiêu), **làm đến đâu** (phạm vi), **dựa trên
giả định và ràng buộc nào**, và **đo thành công bằng gì**. Mọi nội dung dưới đây bám theo
mã nguồn và các tài liệu [PROJECT](PROJECT.md), [PLAN](PLAN.md), [RISKS](RISKS.md),
[TEST-REPORT](TEST-REPORT.md).

---

## 1. Bối cảnh và vấn đề

Thư viện Trường Đại học Việt Nhật (VJU) có **Phòng 501** (33 ghế) và **Phòng căn tin 512**
(35 chỗ). Sinh viên đến học theo khung giờ; thủ thư quản lý chỗ tại quầy; Phòng kỹ thuật
cho mượn dụng cụ học tập. Trước dự án, các công việc này diễn ra rời rạc:

| Vấn đề | Hệ quả |
| --- | --- |
| Không có nguồn thông tin chỗ trống theo khung giờ | Sinh viên phải đến tận nơi hoặc hỏi quầy; mất thời gian, dễ phải quay về |
| Đặt chỗ ghi sổ hoặc trao đổi miệng | Hai người có thể cùng nghĩ một ghế là của mình; khó đối chiếu khi tranh chấp |
| Lịch đặt online và khách đến trực tiếp tách rời | Thủ thư phải tự kiểm trùng; dễ cấp trùng chỗ |
| Không có hàng đợi khi hết chỗ | Sinh viên không biết khi nào có suất trống; quầy bị hỏi lặp lại |
| Mượn dụng cụ ghi tay | Không biết món nào đang ở đâu, ai giữ, quá hạn chưa |
| Không có dữ liệu sử dụng | Không chứng minh được mức sử dụng, giờ cao điểm hay tỷ lệ vắng |

**Cơ hội:** một ứng dụng web nội bộ, dùng **một lịch chung** cho cả đặt online và xếp
trực tiếp, kiểm tra trùng ngay tại cơ sở dữ liệu, đồng bộ tức thời giữa các phiên, và chạy
trên hạ tầng nhẹ sẵn có của trường.

---

## 2. Tuyên bố mục tiêu

> Xây dựng một hệ thống web duy nhất để **sinh viên xem và đặt từng chỗ ngồi theo khung
> giờ**, **thủ thư điều phối chỗ tại quầy trên cùng một lịch**, và **Phòng kỹ thuật quản
> lý mượn – trả dụng cụ**, với dữ liệu nhất quán, cập nhật gần thời gian thực, phân quyền
> rõ ràng và vận hành được trên một máy chủ nhỏ.

Đối tượng chính: sinh viên VJU. Đối tượng vận hành: thủ thư, Phòng kỹ thuật, quản trị viên.
Sản phẩm **không** thay thế con người trong việc duyệt và xác nhận có mặt; hệ thống chỉ
cung cấp thông tin và ràng buộc để hai bên ra quyết định nhất quán.

---

## 3. Mục tiêu cụ thể

| ID | Mục tiêu | Kết quả mong đợi và cách đo | Liên kết | Trạng thái |
| --- | --- | --- | --- | --- |
| **M1** | Hiển thị đúng tình trạng chỗ cho **cả khoảng thời gian**, không chỉ thời điểm hiện tại | 100% ghế đã publish có `status` và `slots[]`; API trả trong một lần gọi | US01 | Đạt (test + Chrome) |
| **M2** | Không hai lượt hiệu lực chiếm cùng một ghế | 0 cặp booking `reserved/active/blocked` giao khoảng; xung đột trả HTTP 409 | US05 | Đạt (trigger + ca tự động) |
| **M3** | Sinh viên tự đặt, đổi, hủy, gia hạn và trả ghế mà không cần quầy | Luồng P0 chạy trọn từ đăng nhập đến trả ghế | US02 | Đạt (cục bộ) |
| **M4** | Thủ thư duyệt và xác nhận có mặt **thành hai bước riêng** | `approve` không tạo `visits`; `checkin` mới tạo; hàng đợi phân nhóm đúng | US03, US04 | Đạt |
| **M5** | Hai phiên trình duyệt thấy thay đổi gần như ngay | SSE phát `revision`; phiên còn lại tải lại trong vài giây trên localhost | US04 | Đạt cục bộ; chưa đo qua proxy trường |
| **M6** | Quản lý dụng cụ theo **loại + số lượng**, chống cấp trùng một món | 4 loại vận hành 20/10/10/20; mỗi món có mã nội bộ; trigger `equipment_overlap` | US07, US08 | Đạt (số lượng theo xác nhận chủ dự án) |
| **M7** | Có danh sách chờ khi hết chỗ | Lời mời giữ chỗ 5 phút; hết hạn tự giải phóng; lý do kết thúc rõ ràng | US09 | Đạt |
| **M8** | Nhân viên xử lý nhanh và có số liệu | Hàng đợi ưu tiên quá hạn; báo cáo và CSV tính từ cùng số phút | US10 | Đạt |
| **M9** | Tạm ngưng phòng mà không làm mất lượt oan | Preview lượt bị ảnh hưởng + ghế thay thế; quyết định từng lượt trong một transaction | US11 | Đạt |
| **M10** | Khôi phục mật khẩu an toàn | OTP 6 số, hạn 10 phút, tối đa 5 lần sai; thu hồi phiên cũ; không lộ email tồn tại | US12 | Đạt khi có email gateway |
| **M11** | Vận hành nhẹ, không phụ thuộc dịch vụ ngoài | Một tiến trình Node + SQLite; không build frontend; không dịch vụ trả phí bắt buộc | — | Đạt |
| **M12** | Bảo vệ dữ liệu cá nhân ở mức tối thiểu cần thiết | Sinh viên chỉ thấy lượt của mình; sơ đồ công khai không lộ danh tính; API kiểm quyền | US06 | Đạt (ca 401/403) |

**Ưu tiên:** M1–M6 và M12 là **P0** (không có thì không nghiệm thu). M7–M10 là **P1**.
M11 là ràng buộc kiến trúc, không phải tính năng.

---

## 4. Đối tượng hưởng lợi

| Bên liên quan | Nhu cầu | Giá trị hệ thống mang lại |
| --- | --- | --- |
| **Sinh viên** | Biết chỗ trống, giữ chỗ trước, chủ động thời gian | Xem sơ đồ theo khung giờ; đặt/đổi/hủy/gia hạn/trả; chờ ghế; nhận thông báo |
| **Thủ thư** | Một lịch đúng, xử lý nhanh tại quầy | Hàng đợi quá hạn/chờ duyệt; duyệt và check-in riêng; xếp trực tiếp; đổi chỗ; tạm ngưng phòng |
| **Phòng kỹ thuật** | Biết món nào sẵn sàng, ai đang giữ | Quản lý loại/số lượng; duyệt – giao – trả; cảnh báo quá hạn; xem lịch ghế chỉ đọc |
| **Quản trị viên** | Cấu hình đúng và kiểm soát truy cập | Quy định giờ, ngày nghỉ, phòng/khu/ghế, tài khoản, báo cáo |
| **Nhà trường / giảng viên** | Bằng chứng vận hành và học phần | Dữ liệu sử dụng, nhật ký thay đổi, hồ sơ kiểm thử |

---

## 5. Phạm vi dự án

### 5.1 Ranh giới tổng thể

```mermaid
flowchart LR
  SV["Sinh viên"] -->|"xem · đặt · đổi · hủy · chờ"| SYS(("Hệ thống đặt chỗ<br/>Thư viện VJU"))
  TT["Thủ thư"] -->|"duyệt · check-in · điều phối"| SYS
  KT["Phòng kỹ thuật"] -->|"duyệt · giao · trả dụng cụ"| SYS
  QT["Quản trị viên"] -->|"cấu hình · tài khoản"| SYS
  SYS -->|"OTP · thông báo"| MAIL["Cổng email HTTPS<br/>(tùy chọn)"]
  SYS --> DB[("SQLite<br/>một tệp · WAL")]

  subgraph OUT["Ngoài phạm vi — không tích hợp trong bản này"]
    PAY["Thanh toán"]
    SSO["SSO / LMS của trường"]
    APP["Ứng dụng native"]
    IOT["Cảm biến / khóa ghế"]
    BI["Kho dữ liệu / BI"]
  end
```

### 5.2 Phạm vi chức năng theo vai trò

**Sinh viên**

- Đăng ký bằng email `@st.vju.ac.vn` (có OTP khi bật gateway), đăng nhập, đổi tên, đổi mật khẩu, quên mật khẩu.
- Xem sơ đồ/danh sách chỗ theo phòng, khu, ngày, giờ bắt đầu, thời lượng.
- Đặt một ghế cá nhân; xem, đổi ghế/giờ, gia hạn, hủy, trả ghế sớm.
- Đánh dấu ghế yêu thích; vào danh sách chờ; xác nhận hoặc hủy suất được mời.
- Xem thông báo trong ứng dụng; báo sự cố (ghế, ổ điện, ảnh).
- Yêu cầu mượn dụng cụ theo loại, theo lượt ghế, hoặc mượn riêng khi được bật.

**Thủ thư**

- Xem lịch theo ngày kèm thông tin nhận diện cần thiết.
- Duyệt nhận chỗ, xác nhận có mặt, từ chối, hủy do vắng.
- Xếp chỗ trực tiếp cho sinh viên hoặc khách; tra cứu theo mã sinh viên.
- Đổi chỗ, gia hạn, trả ghế hộ; xử lý hàng đợi quá hạn.
- Tạm ngưng cả phòng theo khung giờ, có preview và phương án cho từng lượt.
- Quản lý ghế (ẩn/hiện, vị trí, khu), tải ảnh ghế/khu, in QR check-in.
- Xem/xử lý sự cố; xem báo cáo và xuất CSV.

**Phòng kỹ thuật**

- Thêm loại dụng cụ và số lượng; sửa món; đặt `ready/maintenance/retired`; tải ảnh.
- Duyệt, bàn giao, nhận trả (kèm ghi chú hư hỏng); hủy yêu cầu khi cần.
- Xem toàn bộ lượt mượn; xem lịch ghế theo ngày ở chế độ **chỉ đọc**.

**Quản trị viên**

- Toàn bộ quyền thủ thư và kỹ thuật.
- Cấu hình quy định đặt chỗ, giờ mở cửa, ngày nghỉ, phòng, khu, ghế.
- Tạo/sửa/vô hiệu hóa tài khoản và vai trò; xem nhật ký thao tác.
- Bật/tắt cho phép mượn dụng cụ riêng.

### 5.3 Phạm vi không gian và dữ liệu

| Hạng mục | Trong phạm vi |
| --- | --- |
| Số tầng | **Một tầng** (`Tầng 1`) |
| Phòng | **Phòng 501** (33 ghế, khu yên tĩnh + khu nhóm) và **Phòng căn tin 512** (35 chỗ: 11 dãy cửa sổ + 24 quanh 6 bàn) |
| Đơn vị đặt | **Từng ghế cá nhân**, không đặt cả phòng |
| Dụng cụ | 4 loại vận hành: ổ sạc 20, mic 10, dây HDMI 10, bút bảng 20; mã món chỉ dùng nội bộ |
| Dữ liệu người dùng | Họ tên, email, mã sinh viên, vai trò, trạng thái; **không** lưu ngày sinh, lớp, ảnh cá nhân |
| Dữ liệu vận hành | Lượt đặt, duyệt, có mặt, audit, thông báo, chờ, sự cố, mượn/trả |
| Tệp | Ảnh ghế/khu/dụng cụ (PNG/JPEG/WebP ≤ 5 MB) lưu trong SQLite |

Số ghế và số lượng dụng cụ là **xác nhận của chủ dự án**, chưa có biên bản khảo sát hoặc
kiểm đếm độc lập tại phòng.

### 5.4 Phạm vi thời gian và quy tắc

| Quy tắc | Giá trị mặc định | Ai đổi được |
| --- | --- | --- |
| Đặt trước tối đa | 7 ngày | Quản trị |
| Thời lượng mỗi lượt | 30 – 240 phút | Quản trị |
| Bước thời gian | 30 phút | Quản trị |
| Hạn check-in | 15 phút kể từ giờ bắt đầu | Quản trị |
| Khách không có mã sinh viên | Được bật | Quản trị |
| Giờ mở cửa | T2–T6 08:00–21:00; T7–CN 08:00–18:00 | Quản trị |
| Ngày nghỉ | Theo cấu hình | Quản trị |
| Múi giờ | `Asia/Ho_Chi_Minh` (UTC+7) | Cố định |
| Xem trước khi đặt | Tối đa 7 ngày | Theo quy định |

Ngoài ra: mỗi sinh viên **không** bị giới hạn tổng số giờ/ngày, nhưng **không** được có hai
lượt online giao nhau. Gia hạn không vượt quá 240 phút/lượt và không vượt giờ đóng cửa.

### 5.5 Phạm vi kênh và tích hợp

| Kênh / tích hợp | Trong phạm vi |
| --- | --- |
| Web | Một ứng dụng responsive, kiểm trên Chrome 390 px và 1440 px |
| Realtime | Server-Sent Events cho tín hiệu tải lại (không phải websocket hai chiều) |
| Email | Cổng HTTPS `POST {to, subject, text}` cho OTP và thông báo; **tùy chọn** |
| QR | In mã check-in cho từng ghế; QR trỏ về trang web, không mở cổng check-in tự động |
| Xuất dữ liệu | CSV báo cáo (UTF-8 BOM, chống CSV injection) |
| Thanh toán / SSO / app native | **Không có** |

### 5.6 Phạm vi phi chức năng

| Thuộc tính | Mục tiêu |
| --- | --- |
| Nhất quán dữ liệu | Kiểm trùng tại DB, giao dịch `BEGIN IMMEDIATE`, rollback khi xung đột |
| Hiệu năng | Một máy chủ nhỏ, vài trăm ghế, thao tác trong một transaction ngắn; **chưa đặt SLA tải** |
| Độ sẵn sàng | Một tiến trình chạy liên tục; quét bù khi khởi động lại; **chưa có giám sát tự động** |
| Bảo mật | scrypt, cookie `HttpOnly/SameSite`, CSP, chặn cross-site, rate limit, phân quyền 4 vai trò |
| Riêng tư | Tối thiểu hóa dữ liệu; sơ đồ công khai không lộ danh tính; nhật ký chỉ nhân viên xem |
| Khả năng bảo trì | Không framework, ít phụ thuộc (`qrcode-generator`), test tích hợp bằng `node:test` |
| Khả năng tiếp cận | Nhãn tiếng Việt, điều hướng bàn phím cơ bản, màu đi kèm nhãn trạng thái |
| Ngôn ngữ | Tiếng Việt; không đa ngôn ngữ |

---

## 6. Ngoài phạm vi

| Hạng mục | Lý do loại trừ | Ghi chú |
| --- | --- | --- |
| Đặt cả phòng / phòng nhóm | Chủ dự án chốt đặt từng ghế; phòng nhóm đã ngừng | Bảng `rooms`, `room_groups` giữ để migration lịch sử, không mở trên UI |
| Nhiều tầng / nhiều cơ sở | Một thư viện, một tầng | `floorId()` luôn lấy tầng nhỏ nhất |
| Ứng dụng di động native | Web responsive đủ cho phạm vi học phần | Không có app store, push notification |
| Thanh toán, đặt chỗ trả phí | Thư viện miễn phí | Không tích hợp ví/cổng thanh toán |
| SSO, LMS, đồng bộ danh sách lớp | Chưa có cấu hình từ trường | Đăng ký bằng email sinh viên + OTP |
| SMS, Zalo, push | Email + thông báo trong ứng dụng là đủ | Không có nhà cung cấp |
| Cảm biến ghế, khóa điện tử, IoT | Ngoài năng lực và ngân sách | Xác nhận có mặt do thủ thư thực hiện |
| Chat, ticket hỗ trợ | Dùng kênh hiện có của thư viện | Chỉ có báo sự cố gắn với ghế |
| Quản lý mua sắm / kế toán kho | Chỉ quản lý **mượn – trả**, không quản lý tài sản kế toán | Không có giá trị, khấu hao |
| Xử phạt, tính tiền quá hạn | Chưa có quy chế | Chỉ cảnh báo và ghi nhận |
| Phân tích nâng cao / BI | Báo cáo cơ bản theo giờ/khu/ngày | Không có kho dữ liệu |
| Đa ngôn ngữ, đa trường (multi-tenant) | Phạm vi một trường | Không có cô lập dữ liệu theo đơn vị |
| Chạy nhiều tiến trình / scale ngang | SQLite một người ghi | OTP trong RAM cũng giới hạn một tiến trình |
| Ứng dụng quản trị riêng | Trang quản trị trong cùng web | Không có app riêng cho nhân viên |

Mọi yêu cầu nằm ngoài bảng này **không** được coi là lỗi của bản 1.0.3; cần một thay đổi
phạm vi có user story và tiêu chí nghiệm thu riêng.

---

## 7. Giả định

| ID | Giả định | Nếu sai thì ảnh hưởng | Đã xác minh? |
| --- | --- | --- | --- |
| A1 | Có máy chủ Node.js chạy liên tục và ổ lưu trữ bền vững | Mất dữ liệu/hết hạn sai | Một phần (VPS hiện có) |
| A2 | Trường cấp cổng email HTTPS | Không gửi được OTP/thông báo | **Chưa** |
| A3 | Có HTTPS + reverse proxy, tắt buffering SSE | Cookie `Secure` và realtime không đúng | **Chưa** xác minh tại trường |
| A4 | Có quản trị viên thật và quy trình bàn giao | Không mở được chế độ vận hành | Có tài khoản, chưa có quy trình |
| A5 | Số ghế 33/35 và dụng cụ 20/10/10/20 đúng thực tế | Sơ đồ và tồn kho sai | Chủ dự án xác nhận, chưa kiểm đếm |
| A6 | Người dùng có trình duyệt hiện đại, bật JavaScript | Không dùng được giao diện | Phù hợp giả định học phần |
| A7 | Thư viện chỉ một tầng, một cơ sở | Mô hình dữ liệu không đủ | Đã chốt |
| A8 | Dữ liệu chỉ phục vụ nội bộ trường | Yêu cầu riêng tư/tenant khác | Đã chốt |
| A9 | Quy định giờ mở cửa và ngày nghỉ do quản trị duy trì | Đặt ngoài giờ hoặc trùng ngày nghỉ | Cấu hình được, chưa đối chiếu lịch thật |
| A10 | Tài khoản thử chỉ dùng khi trình bày, tách khỏi dữ liệu vận hành | Lộ quyền, ảnh hưởng lịch thật | Đã có cơ chế tách demo/vận hành |

---

## 8. Ràng buộc

| Loại | Ràng buộc | Hệ quả thiết kế |
| --- | --- | --- |
| Kỹ thuật | Node.js ≥ 24.2, ESM, gần như không thư viện ngoài | `node:http`, `node:sqlite`, `node:crypto`; chỉ thêm `qrcode-generator` |
| Dữ liệu | SQLite một người ghi, WAL | Giao dịch ngắn, `busy_timeout=5000`; không scale ngang |
| Kiến trúc | Một tiến trình, OTP trong RAM | Không chạy nhiều instance; OTP mất khi restart |
| Giao diện | Không build step, ES module thuần | `public/*.js` chạy trực tiếp; không TypeScript/bundler |
| Giới hạn request | JSON ≤ 20 KB, ảnh ≤ 5 MB | Chặn sớm bằng `Content-Length` và đếm byte |
| Thời gian | Học phần 4 tuần, ước lượng 50 giờ | Ưu tiên P0; P1 cắt nếu trễ |
| Nhân lực | Nhóm nhỏ, kiêm thiết kế – code – test | Tài liệu hóa thay vì tối ưu quy trình |
| Hạ tầng | VPS + Nginx sẵn có, không dịch vụ trả phí bắt buộc | Email gateway và SSO là tùy chọn |
| Pháp lý / riêng tư | Chỉ thu thập dữ liệu tối thiểu; không ảnh người | Không lưu ngày sinh, lớp, ảnh cá nhân |
| Học thuật | Không tạo lịch sử Git giả; nêu rõ snapshot 04/12 | Hồ sơ trung thực về mốc thời gian |

---

## 9. Tiêu chí thành công

### 9.1 Tiêu chí bắt buộc (P0)

| # | Tiêu chí | Ngưỡng | Cách đo / bằng chứng | Trạng thái |
| --- | --- | --- | --- | --- |
| S1 | Đặt trùng bị chặn | **0** cặp giao khoảng trong bộ test | `test/library.test.mjs`, ca hai sinh viên và online + thủ thư | Đạt |
| S2 | Luồng đặt → duyệt → check-in → kết thúc | Chạy trọn, đúng trạng thái | Test tích hợp + kịch bản Chrome | Đạt |
| S3 | Xếp trực tiếp dùng chung lịch online | Không tạo lượt chồng lấn | Ca walk-in + kiểm tra availability | Đạt |
| S4 | Phân quyền 4 vai trò | Mọi hành vi sai trả 401/403 | Bộ ca quyền; kiểm `technical` không sửa ghế | Đạt |
| S5 | Sinh viên không xem/sửa lượt người khác | 100% ca bị chặn | API + Chrome | Đạt |
| S6 | Dụng cụ không cấp trùng | 0 xung đột `handed`/`reserved` | Trigger + test | Đạt |
| S7 | Báo cáo và CSV khớp nhau | Cùng số phút, cùng tỷ lệ | So sánh JSON với CSV | Đạt |
| S8 | Bộ test tự động xanh | 34/34 ca (bản 12/12) | `docs/evidence/2026-12-12/npm-test.txt` | Đạt |
| S9 | Giao diện dùng được ở 390 và 1440 px | Không tràn, thao tác được | `scripts/check-browser.mjs` + ảnh | Đạt cục bộ |

### 9.2 Tiêu chí nên có (P1)

| # | Tiêu chí | Ngưỡng | Trạng thái |
| --- | --- | --- | --- |
| S10 | SSE cập nhật phiên thứ hai | ≤ 2 giây trên localhost (mục tiêu) | Đạt chức năng; chưa đo độ trễ |
| S11 | Waitlist cấp và hết hạn đúng | Giữ 5 phút, tự giải phóng | Đạt |
| S12 | Reset mật khẩu không lộ email | Luôn `ok:true`; OTP hết hạn 10 phút | Đạt khi có gateway |
| S13 | Tạm ngưng phòng có preview | Không mất lượt ngoài quyết định | Đạt |
| S14 | Chế độ vận hành tách demo | Từ chối khởi động nếu còn tài khoản thử | Đạt |

### 9.3 Chưa đạt / chưa đo (phải nêu trong báo cáo)

| Hạng mục | Lý do |
| --- | --- |
| Tải đồng thời, độ trễ thực tế | Chưa có công cụ đo và môi trường trường |
| Người dùng thật, khảo sát sinh viên/thủ thư | Chưa có phiếu khảo sát |
| HTTPS, reverse proxy, email gateway thật | Chưa được trường cấp |
| Sao lưu / khôi phục | Chưa diễn tập trên dữ liệu vận hành |
| SSO và đồng bộ danh sách lớp | Ngoài phạm vi |

---

## 10. Quản lý phạm vi và thay đổi

### 10.1 Mốc phạm vi

| Mốc | Thay đổi phạm vi | Lý do | Ảnh hưởng |
| --- | --- | --- | --- |
| 04/12 | Baseline: sơ đồ 501, đặt ghế, tài khoản | Brief học phần | P0 |
| 07–08/12 | Tách duyệt / xác nhận có mặt; hàng đợi; đổi ghế/giờ | Nghiệp vụ quầy | P0 |
| 09–10/12 | Bỏ phòng nhóm; thêm Phòng 512; thêm dụng cụ | Yêu cầu chủ dự án | P0 mới |
| 11/12 | Chế độ vận hành tách demo; reset mật khẩu; kho gọn | An toàn dữ liệu và vận hành | P1 |
| 12/12 | Hoàn thiện hồ sơ thiết kế và phạm vi | Tài liệu hóa | Không đổi code |

### 10.2 Quy tắc thay đổi

1. Mọi yêu cầu mới phải ghi **user story**, **tiêu chí chấp nhận** và **ca kiểm thử**.
2. Nếu ảnh hưởng P0 đang chạy, phải có quyết định của chủ dự án và cập nhật
   [PROJECT](PROJECT.md), [RISKS](RISKS.md), [TEST-REPORT](TEST-REPORT.md).
3. Không thêm tính năng ngoài phạm vi vào bản nộp nếu chưa có test và bằng chứng.
4. Thay đổi schema phải có migration chạy được trên DB cũ, giữ khóa ngoại và lịch sử.
5. Bản phát hành phải khớp giữa mã nguồn, tài liệu, test và tag.

### 10.3 Definition of Done

- Chức năng chạy đúng trên luồng chính và luồng lỗi.
- Có ca tự động hoặc bằng chứng Chrome trong `docs/evidence`.
- Phân quyền và xử lý lỗi đã kiểm.
- Tài liệu API/thiết kế cập nhật.
- Không đưa `.env`, SQLite hay dữ liệu cá nhân thật vào Git.

---

## 11. Truy vết user story → module → kiểm thử

| US | Nội dung | Module chính | Bằng chứng |
| --- | --- | --- | --- |
| US01 | Xem ghế theo khoảng | `library.available`, `public/app.js` | `library.test.mjs`, Chrome |
| US02 | Đặt và quản lý lượt | `library.booking/editBooking` | Ca đặt/đổi/hủy/gia hạn/trả |
| US03 | Duyệt và xác nhận có mặt | `booking_approvals`, `visits`, `sweep` | Ca approve/checkin/no-show |
| US04 | Xếp trực tiếp | `booking(kind=walkin)`, SSE | Ca walk-in hai phiên |
| US05 | Tranh chấp một ghế | Trigger `seat_overlap` | Ca hai sinh viên, HTTP 409 |
| US06 | Riêng tư dữ liệu | `viewer`, kiểm quyền API | Ca 401/403 |
| US07 | Thêm dụng cụ theo số lượng | `equipment.configure` | Ca kho 1–100 |
| US08 | Mượn/trả, lịch chỉ đọc | `equipment.request/action`, `history` | Ca dụng cụ + technical |
| US09 | Danh sách chờ | `extras.waiting` | Ca offered/expired |
| US10 | Hàng đợi và thống kê | `dispatchQueue`, `extras.report` | Ca queue + CSV |
| US11 | Tạm ngưng phòng | `blockSpace` | Ca preview/commit |
| US12 | Quên mật khẩu | `registration.requestReset/confirmReset` | Ca OTP, không lộ email |

---

## 12. Kết luận

Phạm vi bản 1.0.3 được chốt ở **một tầng, hai phòng, 68 chỗ, bốn vai trò, bốn loại dụng cụ**,
với **một lịch chung** và **một tiến trình SQLite**. Ba giá trị cốt lõi cần bảo vệ khi mở
rộng là: **không trùng chỗ**, **không lộ dữ liệu cá nhân**, và **nhân viên luôn thấy đúng
hàng đợi**. Mọi đề xuất vượt ra ngoài phạm vi này cần được đánh giá như một dự án tiếp
theo, không phải một bản vá của bản hiện tại.

---

*Tài liệu liên quan: [PROJECT](PROJECT.md) · [SYSTEM-DESIGN](SYSTEM-DESIGN.md) ·
[PLAN](PLAN.md) · [RISKS](RISKS.md) · [TEST-REPORT](TEST-REPORT.md).*
