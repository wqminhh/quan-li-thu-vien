# Đặt chỗ ngồi Thư viện VJU

Logo và biểu tượng VJU trong giao diện lấy từ [trang chính thức của Trường Đại học Việt Nhật](https://vju.ac.vn/).

Ứng dụng tiếng Việt để xem sơ đồ chỗ ngồi, đặt theo khung giờ, xếp chỗ trực tiếp và quản lý thư viện. Sinh viên đặt **từng chỗ ngồi** tại Phòng 501 (33 ghế) hoặc Phòng căn tin 512 (35 chỗ), và có thể yêu cầu mượn dụng cụ học tập. Tất cả lịch hiển thị theo múi giờ `Asia/Ho_Chi_Minh`.

Sinh viên và thủ thư dùng chung lịch để biết chỗ nào trống trong cả khoảng dự kiến. Giao diện HTML, CSS và JavaScript dùng API HTTP trên Node.js. SQLite giữ lịch và kiểm tra trùng tại cơ sở dữ liệu. Server-Sent Events (SSE) báo cho trình duyệt khi cần tải lại tình trạng.

## Website và môi trường triển khai

- **Website:** [https://sv22.bcse-vju.com/](https://sv22.bcse-vju.com/). Sinh viên mở địa chỉ này trên điện thoại hoặc máy tính để xem sơ đồ, đăng ký/đăng nhập và đặt chỗ; nhân viên dùng cùng địa chỉ để điều phối ghế hoặc xử lý dụng cụ.
- **Máy chủ:** VPS Ubuntu; dịch vụ systemd `vju-library` chạy Node.js 24 trên `127.0.0.1:3000`. Nginx chuyển tiếp truy cập từ tên miền vào ứng dụng. Không cần chạy `npm run dev` để sử dụng website công khai.
- **Dữ liệu:** SQLite nằm trong `DATA_DIR` của tệp `.env` trên VPS. `DEMO_MODE=0` dùng dữ liệu vận hành; tài khoản, lịch đặt và dụng cụ trên website này dùng chung cơ sở dữ liệu. Tệp `.env`, mật khẩu và SQLite không được đưa lên Git.
- **Phiên bản:** mã nguồn của nhánh `main` là nguồn để cập nhật VPS. Sau mỗi lần triển khai, đối chiếu `git rev-parse --short HEAD` trên VPS với commit dự định phát hành và kiểm tra website qua HTTPS; việc đẩy GitHub không tự cập nhật dịch vụ.

## Hồ sơ CSE3045

| Nội dung | Tài liệu |
| --- | --- |
| Ý tưởng, phạm vi, user story và tiêu chí chấp nhận | [PROJECT](docs/PROJECT.md) |
| Mục tiêu, phạm vi, giả định, ràng buộc và tiêu chí thành công | [GOALS-SCOPE](docs/GOALS-SCOPE.md) |
| Phân rã công việc, kế hoạch 4 tuần và nhật ký | [PLAN](docs/PLAN.md) |
| Trình tự 10 công việc và hiện vật | [WORKLOG](docs/WORKLOG.md) |
| Thiết kế, mô hình dữ liệu, API và triển khai | [ARCHITECTURE](docs/ARCHITECTURE.md) |
| System design chi tiết: kiến trúc, cấu trúc mã, đặc tả API | [SYSTEM-DESIGN](docs/SYSTEM-DESIGN.md) |
| Rủi ro, cấu hình và quản lý thay đổi | [RISKS](docs/RISKS.md) |
| Kết quả kiểm thử và truy vết nghiệm thu | [TEST-REPORT](docs/TEST-REPORT.md) |
| Đánh giá vận hành và nghiệm thu nội bộ | [RELEASE](docs/RELEASE.md) |
| Những việc ứng dụng còn cần trước khi sửa báo cáo | [PROJECT-REVIEW](docs/PROJECT-REVIEW.md) |
| Kịch bản demo và câu hỏi chuẩn bị | [DEMO](docs/DEMO.md) |
| Báo cáo và slide mốc cũ, sẽ cập nhật sau khi ứng dụng hoàn tất | [Hồ sơ trình bày](docs/submission/README.md) |

## Chạy bản sao trên máy để phát triển

Cần Node.js 24.2 trở lên và npm. Trong PowerShell, mở thư mục dự án rồi chạy:

```powershell
npm ci
Copy-Item .env.example .env
# Mở .env và điền ADMIN_EMAIL, ADMIN_PASSWORD, DATA_DIR trước khi chạy.
npm start
```

Chỉ bản sao trên máy mở tại [http://127.0.0.1:3000](http://127.0.0.1:3000); website công khai ở địa chỉ sv22 phía trên. Chế độ mặc định là **vận hành** (`DEMO_MODE=0`). Trước lần chạy đầu, đặt `ADMIN_EMAIL`, `ADMIN_PASSWORD` (ít nhất 10 ký tự) và `DATA_DIR` trong `.env`. Máy chủ tạo SQLite và sơ đồ hai phòng; không tạo tài khoản thử. Nếu chưa có quản trị viên hoặc DB còn tài khoản `@thu-vien.example`, máy chủ báo lỗi và không mở dịch vụ. Dùng một `DATA_DIR` riêng để diễn tập, không trỏ vào dữ liệu VPS.

| Vai trò | Email | Mã sinh viên |
| --- | --- | --- |
| Sinh viên | `sinhvien@thu-vien.example` | `SV001` |
| Sinh viên 2 | `sinhvien2@thu-vien.example` | `SV002` |
| Thủ thư | `thuthu@thu-vien.example` | |
| Phòng kỹ thuật | `kythuat@thu-vien.example` | |
| Quản trị viên | `admin@thu-vien.example` | |

Các tài khoản trong bảng **chỉ được tạo khi đặt `DEMO_MODE=1`** trên thư mục dữ liệu thử. Lệnh `npm run dev:demo` tạo mật khẩu mới cho mỗi lần chạy và in trong terminal. Trong hộp **Đăng nhập**, mở **Dùng tài khoản thử**, chọn vai trò rồi nhập mật khẩu vừa được in. Khi mật khẩu demo thay đổi, phiên cũ bị thu hồi. Nếu chạy máy chủ trực tiếp với `DEMO_MODE=1`, phải cung cấp `DEMO_PASSWORD` gồm ít nhất 8 chữ số qua biến môi trường; không lưu giá trị này trong repo.

Sinh viên mới bấm **Đăng ký**, nhập email sinh viên có đuôi `@st.vju.ac.vn`, đặt mật khẩu từ 8 đến 256 chữ số và nhập lại mật khẩu. Chữ số 0 ở đầu được giữ nguyên. Khi có cổng email, sinh viên phải nhập mã xác nhận. Nếu chưa có cổng email, quản trị có thể bật `ALLOW_UNVERIFIED_REGISTRATION=1` để mở đăng ký ngay; giao diện nhắc sinh viên mang thẻ để thủ thư đối chiếu khi nhận chỗ. Email trong chế độ này **chưa được xác minh quyền sở hữu**. Khi cả hai cách đều chưa bật, quản trị cấp tài khoản. Nếu bắt đầu từ một ghế trống, web mở lại bước xác nhận với đúng ghế và giờ sau khi kiểm tra tình trạng mới nhất.

### Tài khoản thử trên website công khai

Năm tài khoản thử trên sv22 khác với tài khoản do `npm run dev:demo` tạo trên máy cá nhân. Nếu chưa tạo trên VPS, sau khi sao lưu SQLite chạy `node --env-file=.env scripts/provision-pilot-accounts.mjs --confirm-live` **một lần** trong thư mục dự án trên VPS. Script tạo hai sinh viên (`sv1@demo.vju.invalid`, `sv2@demo.vju.invalid`), thủ thư (`thuthu@demo.vju.invalid`), kỹ thuật (`kythuat@demo.vju.invalid`) và quản trị (`admin@demo.vju.invalid`). Mỗi tài khoản có mật khẩu ngẫu nhiên riêng, chỉ in khi chạy lệnh; lưu chúng trong trình quản lý mật khẩu, không đưa vào Git hoặc ảnh chụp. Tài khoản thử dùng **cùng lịch ghế và dụng cụ thật** trên website này; quản trị thử có đủ quyền thủ thư và kỹ thuật. Nếu script báo đã tồn tại, không chạy lại `--confirm-live`; dùng `--rotate` khi cần cấp lại toàn bộ mật khẩu và thu hồi phiên cũ. Vô hiệu hóa các tài khoản thử trong **Quản trị → Tài khoản** sau khi trình bày. Chế độ `npm run dev:demo` vẫn dùng DB tách riêng.

Chạy thử tách biệt bằng `npm run dev:demo`: lệnh này luôn dùng `data-demo/`, bật tài khoản thử và không dùng `DATA_DIR` vận hành. `npm run dev` giữ cấu hình vận hành trong `.env`.

Khi có `MAIL_GATEWAY` và `MAIL_GATEWAY_KEY`, người dùng có thể chọn **Quên mật khẩu?**, nhận mã qua email và đặt mật khẩu mới. Mã dùng một lần, hết hạn sau 10 phút; thao tác thành công thu hồi mọi phiên cũ. Nếu chưa có cổng email, liên hệ quản trị viên để hỗ trợ.

## Sử dụng

- **Sinh viên** chọn ngày, giờ, thời lượng và khu vực, rồi chọn ghế trong sơ đồ theo dãy hoặc chế độ danh sách. Chi tiết hiển thị vị trí, giờ trống và ảnh thật nếu đã được tải. Sau khi xác nhận, vào **Chỗ của tôi** để hủy, gia hạn, trả chỗ sớm, đọc thông báo hoặc xác nhận chỗ từ danh sách chờ.
- **Đổi ghế hoặc giờ** trong Chỗ của tôi cho phép đổi lượt online còn hiệu lực trước giờ bắt đầu. Lượt giữ nguyên thời lượng. Đổi ghế cùng giờ giữ kết quả duyệt và hạn check-in. Đổi giờ cần duyệt lại và dùng hạn mới. Nếu gặp xung đột thì lượt cũ được giữ.
- **Nhận chỗ tại quầy** sinh viên đến trước giờ đặt 5–10 phút và báo mã chỗ. Thủ thư và quản trị viên mở **Điều phối → Xem lịch và người đặt** để xem họ tên, email và mã tra cứu. Nhân viên có thể **Duyệt nhận chỗ** khi lượt còn hiệu lực. Khi sinh viên có mặt, nhân viên bấm **Xác nhận đã đến** trong khoảng từ 10 phút trước giờ đặt đến hạn nhận chỗ. Khi quá hạn, nhân viên nhận thông báo có nút **Mở lượt đặt** để **Hủy chỗ quá hạn**. Nhân viên có tối đa 5 phút để hủy. Hệ thống tự giải phóng ghế khi hết 5 phút hoặc khi hết khung đặt nếu đến sớm hơn, rồi thông báo cho sinh viên và nhân viên.
- **Thông báo** nút hình chuông ở đầu trang hiển thị số tin chưa đọc. Nhân viên nhận tin khi có lượt đặt chờ duyệt. Sinh viên nhận kết quả duyệt hoặc từ chối và lời nhắc trước giờ đặt.
- **Cần xử lý** trong Điều phối xếp lượt quá hạn lên đầu. Lượt chưa duyệt vào nhóm **Chờ duyệt**. Lượt đã duyệt vào **Sắp đến hạn** khi mở cửa sổ nhận chỗ, 10 phút trước giờ bắt đầu. Mỗi nhóm xếp theo hạn check-in đã lưu. Các thay đổi lấy qua SSE và mốc thời gian được kiểm tra lại mỗi 5 giây.
- **Giờ cao điểm Phòng 501** trong mục Thống kê so sánh tỷ lệ sử dụng của dãy A và B theo giờ. Biểu đồ cộng số phút sử dụng và khả dụng trong khoảng ngày rồi mới tính tỷ lệ. Bảng và CSV lấy cùng dữ liệu. Xem [kịch bản demo và bằng chứng](docs/ROOM501-FEATURES.md).
- **Xếp chỗ trực tiếp** thủ thư mở **Điều phối → Xếp chỗ trực tiếp**, chọn thời lượng, tra cứu sinh viên bằng mã hoặc tạo lượt khách nếu đã bật tùy chọn. Lịch sử dụng hỗ trợ gia hạn, chuyển chỗ và trả sớm. Thao tác chuyển chỗ được lưu cùng lúc trong một giao dịch. Nếu chỗ mới bận, lượt cũ được giữ nguyên.
- **Quản trị viên** mở **Quản trị** để thiết lập khu vực, tài khoản, giờ mở cửa, ngày nghỉ và giới hạn đặt chỗ. Mặc định mở 08:00–21:00 từ thứ hai đến thứ sáu và 08:00–18:00 cuối tuần. Mỗi lượt dành cho một ghế cá nhân, mặc định từ 30 phút đến 4 giờ, theo bước 30 phút, đặt trước tối đa 7 ngày. Sinh viên có thể đặt nhiều lượt trong ngày nếu các khung không giao nhau, với tổng thời gian theo giờ mở cửa. Hạn check-in mặc định là 15 phút sau giờ bắt đầu. Thay đổi giờ mở cửa áp dụng khi kiểm tra các yêu cầu tiếp theo.

Hạn check-in phải ngắn hơn thời lượng đặt tối thiểu. Hệ thống lưu hạn khi sinh viên đặt chỗ hoặc khi danh sách chờ được cấp chỗ. Đổi cấu hình chỉ thay đổi hạn của các lượt được cấp chỗ sau đó.

Khi nâng cấp SQLite, hệ thống điền hạn còn thiếu theo cấu hình đang lưu, tối đa đến một phút trước khi khung đặt kết thúc và sớm nhất là giờ bắt đầu. Nếu đã có cảnh báo, hạn cách tối đa đến thời điểm cảnh báo đầu tiên để giữ quyền hủy lượt đang chờ. Nếu cấu hình cũ có hạn bằng hoặc vượt thời lượng tối thiểu, máy chủ giảm hạn cho lượt mới xuống thấp hơn thời lượng tối thiểu một phút.
- **Ảnh thật** vào **Quản trị → Chỗ ngồi và ảnh**, chọn mã chỗ, tải ảnh và kiểm tra cột, hàng. Ảnh là tùy chọn; có thể bật **Đưa vào phục vụ** khi chưa có ảnh. Ảnh chấp nhận JPEG, PNG hoặc WebP, tối đa 5 MB. Ảnh tổng quan cập nhật tại **Khu vực và ảnh**.
- **Mã QR tại chỗ** dẫn đến hướng dẫn nhận chỗ tại quầy. Trước khi in, đặt `PUBLIC_ORIGIN` thành địa chỉ web mà điện thoại truy cập được.
- **Danh sách chờ** hiện khi khu vực hết ghế trống trong khung đã chọn. Hệ thống mời theo thứ tự đăng ký và giữ chỗ tối đa 5 phút hoặc đến giờ bắt đầu nếu sớm hơn. Nếu ghế trống muộn, có thể nhận phần giờ còn lại theo bước đặt và thời lượng tối thiểu. Khi phần còn lại quá ngắn, danh sách chờ kết thúc và **Chỗ của tôi** hiển thị lý do, đồng thời gửi thông báo.
- **Sự cố và báo cáo** nằm ở cuối trang điều phối. Thủ thư có thể lên lịch tạm ngưng từ báo cáo sự cố và xuất thống kê CSV theo ngày, tầng, khu vực và giờ. Tỷ lệ sử dụng dùng số phút có check-in chia cho công suất theo cấu hình chỗ và giờ mở cửa hiện tại, có trừ thời gian tạm ngưng. Báo cáo lịch sử phản ánh cấu hình hiện tại khi quản trị đổi số ghế hoặc giờ mở cửa.

## Phòng căn tin 512 và mượn dụng cụ

- **Phòng 501** giữ 33 ghế đang sử dụng, gồm A01–A11 sát cửa sổ và B01–B22 trong phòng. **Phòng căn tin 512** có 11 chỗ dọc cửa sổ mang mã `T1-512-W01` đến `W11`, và 24 chỗ quanh sáu bàn mang mã `T1-512-T01-1` đến `T06-4`. Chủ dự án xác nhận tổng 35 vị trí phù hợp thực tế ngày 11/12/2026. Cần đối chiếu mã gắn tại chỗ với sơ đồ trước khi phục vụ rộng rãi.
- Sinh viên chọn phòng trước khi xem sơ đồ, sau đó chọn từng ghế. Hai người được đặt hai ghế khác nhau cùng giờ. Thủ thư lọc hàng đợi và lịch theo phòng. Trên trang Điều phối, nút **Tạm ngưng phòng** hiển thị các lượt bị ảnh hưởng, cho nhân viên chuyển sang ghế ở phòng khác hoặc hủy và thông báo. Nếu có người đang sử dụng, cần kết thúc lượt đó trước khi tạm ngưng.
- Quản trị viên vào **Quản trị → Phòng** để đổi tên, kiểu sơ đồ và trạng thái phục vụ. Tại **Chỗ ngồi và ảnh**, sửa vị trí, khu và ảnh ghế. Để đổi mã ghế đã công bố, ẩn mã cũ sau khi xử lý hết lượt tương lai rồi tạo ghế với mã mới để giữ lịch sử mã cũ. Ảnh ghế là tùy chọn; ghế có thể được đưa vào phục vụ khi chưa có ảnh. Tại **Khu vực và ảnh**, chọn phòng cho khu và tải ảnh tổng quan. Các ảnh chưa được cung cấp để thay có thể tải lên từ các màn hình này. Sơ đồ 512 là sơ đồ vị trí dựa trên bản vẽ của người dùng.
- **Mượn dụng cụ** hiển thị theo loại với số món có thể mượn ngay / tổng số đang phục vụ. Chủ dự án xác nhận số lượng vận hành: **20 ổ sạc, 10 mic, 10 dây HDMI, 20 bút bảng**. DB vận hành mới tạo các mã nội bộ `SAC-001`…`SAC-020`, `MIC-001`…`MIC-010`, `HDMI-001`…`HDMI-010`, `BUT-001`…`BUT-020`. Mã món chỉ dùng nội bộ để ngăn hai người mượn cùng một món; giao diện chỉ hiển thị tên loại và số lượng. Sinh viên bấm **Gửi yêu cầu mượn** trên loại dụng cụ; hệ thống tự giữ một món còn trống trong 2 giờ kể từ lúc gửi và báo cho nhân viên kỹ thuật. Không cần có lượt đặt ghế.
- Trước khi gửi yêu cầu mượn, web hiển thị tên dụng cụ, nơi nhận trả và thời gian dự kiến để sinh viên xác nhận. Luồng đặt ghế cũng hiển thị mã ghế, phòng và khung giờ trước khi xác nhận. Chọn **Quay lại** ở bước này không tạo lượt mới.
- Nhân viên **Phòng kỹ thuật** duyệt yêu cầu, xác nhận giao, nhận lại, ghi chú tình trạng, tạm ngưng món hỏng và thêm tên dụng cụ kèm số lượng. Vai trò này được xem lịch sử sử dụng chỗ ngồi theo ngày ở chế độ chỉ đọc, nhưng không thể đặt, duyệt hay điều phối ghế. Thủ thư chỉ xử lý chỗ ngồi. Quản trị viên có cả hai nhóm quyền. Thông báo gần hạn và quá hạn trả được tạo khi máy chủ quét nền. Lịch sử bàn giao nằm trong `equipment_audit`.
- Khi nâng cấp SQLite, bảng `users` được tạo lại với quyền `technical`, giữ nguyên ID tài khoản và các bản ghi phụ thuộc. Ở chế độ thử, tài khoản `kythuat@thu-vien.example` được thêm nếu chưa tồn tại. Nên sao lưu cơ sở dữ liệu trước khi nâng cấp.
- Khi nâng cấp dữ liệu cũ, hệ thống tạo hai phòng mới, gắn các khu hiện có với Phòng 501 và giữ nguyên bảng ghế, lượt đặt, tài khoản, thông báo và lịch sử. Các bảng dụng cụ được thêm vào SQLite. Nên sao lưu SQLite bằng công cụ backup trước khi nâng cấp.

## Cập nhật website trên VPS

Các lệnh sau chạy trong phiên SSH trên VPS, **không chạy trong PowerShell của máy cá nhân**. Việc cập nhật mã không được xóa hoặc tạo lại `DATA_DIR` và `.env`. Trước tiên, dừng dịch vụ để sao lưu cả tệp SQLite và WAL, rồi khởi động lại bản hiện tại:

```bash
cd ~/quan-li-thu-vien
export PATH="$HOME/.local/node-v24.24.0-linux-x64/bin:$PATH"
data_dir="$(node --env-file=.env -p "process.env.DATA_DIR || './data'")"
backup_dir="$HOME/vju-backup/library-$(date +%Y%m%d-%H%M%S)"
umask 077
mkdir -p "$backup_dir"
sudo systemctl stop vju-library
cp -a "$data_dir"/. "$backup_dir"/
ls -lh "$backup_dir"
sudo systemctl start vju-library
```

Nếu sao lưu thất bại, khởi động lại dịch vụ và xử lý lỗi trước khi tiếp tục. Khi đã kiểm tra bản sao lưu, kéo mã và chạy kiểm thử:

```bash
cd ~/quan-li-thu-vien
export PATH="$HOME/.local/node-v24.24.0-linux-x64/bin:$PATH"
git pull --ff-only origin main
npm ci
npm test
```

Chỉ khởi động lại dịch vụ với mã mới khi các lệnh trên đạt. Kiểm tra commit và API công khai:

```bash
sudo systemctl restart vju-library
sudo systemctl status vju-library --no-pager
git rev-parse --short HEAD
curl -fsS -o /dev/null -w 'API HTTP %{http_code}\n' https://sv22.bcse-vju.com/api/catalog
```

Nếu `git pull`, `npm ci` hoặc `npm test` báo lỗi, dừng tại bước đó và kiểm tra trước khi khởi động bản mới. Không chép `.env` hoặc SQLite từ máy phát triển đè lên VPS. Sau khi dịch vụ chạy, kiểm tra đăng ký/đăng nhập, đặt chỗ, quyền nhân viên và cập nhật trạng thái trên hai phiên trình duyệt. Mã nguồn và kết quả tự động chưa thay thế kiểm tra trực tiếp trên website.

Để tự đăng ký ngay khi chưa có cổng email, đặt `ALLOW_UNVERIFIED_REGISTRATION=1` trong `.env` trên VPS rồi khởi động lại `vju-library`. Khi có gateway, dùng xác minh email. Kiểm tra thêm `DEMO_MODE=0`, `SECURE_COOKIE=1`, `PUBLIC_ORIGIN=https://sv22.bcse-vju.com` và `DATA_DIR` trỏ đúng thư mục dữ liệu hiện tại. Không gửi nội dung `.env` hoặc mật khẩu lên GitHub.

## Cấu hình triển khai

Khi nâng cấp từ sơ đồ cũ, lịch đặt đi theo vị trí ghế. Mã A12 đổi thành B12, mã B12 cũ thành B13, còn C01–C09 đổi thành B14–B22. Khi nâng cấp từ bản có phòng nhóm, SQLite ẩn các phòng khỏi sơ đồ và quản trị. Hệ thống giữ mã và lịch sử đã xử lý, kết thúc lượt đang sử dụng, hủy lượt tương lai hoặc lượt chờ phòng nhóm còn mở và thông báo cho tài khoản liên quan. Hệ thống dùng tầng có mã nhỏ nhất để nhận lượt mới và giữ các lượt cũ trong lịch sử. Ảnh thật đã tải vẫn được giữ.

- Dùng một tiến trình máy chủ chạy liên tục với thư mục `DATA_DIR` trên ổ lưu trữ bền vững. Máy chủ xử lý hết hạn lượt, hàng chờ và thông báo khi trình duyệt đóng. Sau khi dịch vụ dừng, lần khởi động tiếp theo xử lý các lượt quá hạn và phần giờ còn lại trước khi bắt đầu nhận yêu cầu. Các trình duyệt nhận thông báo thay đổi qua SSE và tải lại dữ liệu sau khi kết nối lại. Nếu chạy sau reverse proxy, đặt `SECURE_COOKIE=1`, dùng HTTPS và tắt buffering tại `/api/events`.
- Chế độ vận hành dùng `DEMO_MODE=0` và **thư mục dữ liệu riêng**. Điền `ADMIN_EMAIL` và `ADMIN_PASSWORD` cho lần khởi tạo đầu. Để mở tự đăng ký có xác minh, cấu hình `MAIL_GATEWAY` và `MAIL_GATEWAY_KEY`; mã 6 chữ số hết hạn sau 10 phút hoặc khi khởi động lại. Nếu chưa có gateway và chấp nhận đối chiếu thẻ tại quầy, đặt `ALLOW_UNVERIFIED_REGISTRATION=1` rồi khởi động lại. Khi bổ sung gateway, xác minh mã tự động được ưu tiên. Quyền nhân viên do quản trị viên cấp. Quản trị viên có cả quyền điều phối chỗ và quản lý dụng cụ. Tích hợp SSO sau khi trường cung cấp dịch vụ.
- Thông báo trong ứng dụng hoạt động với cấu hình mặc định. Để gửi email, cấu hình `MAIL_GATEWAY` với URL HTTPS của cổng email trường và `MAIL_GATEWAY_KEY`. Cổng nhận POST JSON `{ "to", "subject", "text" }` với Bearer token và tiêu đề `Idempotency-Key`. Tài khoản demo không nhận email.
- SQLite lưu lịch đặt, lượt trực tiếp, khoảng tạm ngưng, ảnh và nhật ký. Ràng buộc ở bảng `bookings` từ chối các khoảng giao nhau theo ghế và tài khoản. Có thể sao lưu cơ sở dữ liệu bằng công cụ backup SQLite hoặc đặt lịch dừng máy chủ trước khi sao chép tệp dữ liệu.

## Kiểm thử

```powershell
npm test
```

Bộ kiểm thử chạy máy chủ thử ở cổng localhost ngẫu nhiên. Các ca bao gồm hai sinh viên đặt trùng, thủ thư xếp chỗ đúng lúc sinh viên đặt, lượt liền nhau, quyền API, SSE, check-in, đến muộn, trả sớm, đổi chỗ nguyên tử, giờ mở cửa, ảnh, hàng chờ, khởi động lại, chuyển đổi dữ liệu phòng nhóm cũ, QR và CSV.

Ca hồi quy T08 kiểm gợi ý theo thời lượng, lượt nối sát, mốc đóng cửa và ngày nghỉ. Chạy `node scripts/check-browser.mjs` để kiểm cả thao tác đổi thời lượng, trạng thái đang tải và đồng bộ hai phiên Chrome.
