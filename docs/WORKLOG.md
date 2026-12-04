# Nhật ký 9 công việc CSE3045

Đề tài quản lý và đặt chỗ ngồi thư viện. Mốc đối chiếu ban đầu là `v1.0.0-cse3045`. Ngày ghi nhận 04/12/2026. Kế hoạch bốn tuần trong [PLAN](PLAN.md) là ước lượng. Tiến độ được ghi theo ngày chạy và commit thu được thực tế.

| Mục | Việc đã đối chiếu hoặc bổ sung | Hiện vật để kiểm tra |
| --- | --- | --- |
| 1 | So sánh ba phương án và chọn bài toán hai luồng chung lịch | [Ghi chép ý tưởng](#1-chọn-bài-toán) |
| 2 | Rà user story P0/P1 và viết luồng chấp nhận cho cải tiến lần này | [User story](PROJECT.md), [kịch bản chấp nhận mới](#2-user-story-và-kịch-bản-chấp-nhận) |
| 3 | Rà quy tắc lịch, phạm vi API, riêng tư và yêu cầu sử dụng | [Tiêu chí yêu cầu](#3-tiêu-chí-yêu-cầu) |
| 4 | Đối chiếu thành phần và thiết kế thay đổi ở đường phục vụ giờ trống | [Kiến trúc](ARCHITECTURE.md), [thiết kế thay đổi](#4-thiết-kế-thay-đổi) |
| 5 | Chốt WBS, ước lượng, phụ thuộc, điểm kiểm và kế hoạch quản lý thay đổi | [Kế hoạch 4 tuần](PLAN.md), [rủi ro](RISKS.md), [backlog phiên này](#5-backlog-của-lần-cập-nhật) |
| 6 | Liên kết từ yêu cầu đến test, log và tag | [Danh mục bằng chứng](#6-truy-vết-và-quy-ước) |
| 7 | Tích hợp giờ gợi ý đúng thời lượng và khóa xác nhận khi chờ phản hồi | [Thay đổi mã](#7-phát-triển-và-tích-hợp) |
| 8 | Tái hiện lỗi, sửa và kiểm lại API, SQLite cùng hai phiên Chrome | [Kiểm thử](#8-kiểm-thử-và-cải-tiến) |
| 9 | Chốt tự nghiệm thu, hướng dẫn chạy và mốc bàn giao | [Biên bản](RELEASE-v1.0.1.md) |

## 1. Chọn bài toán

Cho điểm 1–3 theo brief và phạm vi chạy cục bộ, trong đó 3 là tốt nhất. Đây là đánh giá khi lập kế hoạch. Chưa có khảo sát thực địa.

| Phương án | Giá trị cho sinh viên (×2) | Giá trị cho thủ thư (×2) | Khả thi 4 tuần (×1) | Tổng |
| --- | ---: | ---: | ---: | ---: |
| Trang tra sơ đồ, ảnh và tiện ích | 2 | 1 | 3 | 9 |
| Điều phối tại quầy | 1 | 3 | 3 | 11 |
| Đặt online và xếp tại quầy trên cùng lịch | 3 | 3 | 2 | 14 |

Chọn phương án thứ ba. Node.js, SQLite và giao diện web đáp ứng phạm vi một máy và có thể kiểm đồng thời với hai phiên. QR, email và dịch vụ hạ tầng chỉ thêm ở chỗ có lợi ích rõ. Ưu tiên kiểm chứng được đường đi của dữ liệu đặt chỗ và giới hạn triển khai.

## 2. User story và kịch bản chấp nhận

**US-01a, P0.** Khi chọn một thời lượng, sinh viên muốn xem các giờ bắt đầu mà ghế còn trống trong toàn bộ thời lượng đó để chọn nhanh mà không tự tính giờ kết thúc.

- Cho một ghế đã được giữ 10:00–11:00, khi chọn 60 phút thì 09:00 được gợi ý, 09:30 bị loại. Khi rút còn 30 phút thì 09:30 được gợi ý.
- Khi người dùng chọn giờ từ danh sách, thời lượng giữ nguyên. Sơ đồ và hộp xác nhận dùng cùng khoảng thời gian.
- Trong lúc đang lấy dữ liệu khoảng mới, nút đặt chờ dữ liệu tương ứng. Nếu người khác đặt ghế sau khi tải, máy chủ vẫn có quyền từ chối và trả gợi ý.

## 3. Tiêu chí yêu cầu

| ID | Tiêu chí | Cách xác minh |
| --- | --- | --- |
| FR-01 | Giờ gợi ý phải chứa đủ thời lượng; tuân giờ mở cửa, ngày nghỉ, bước và giới hạn đặt | T08 có lượt chắn 10:00–11:00, ca liền kề, giờ đóng, ngày nghỉ |
| FR-02 | Chọn gợi ý không tự đổi thời lượng; xác nhận theo đúng khoảng đang hiển thị | B01 mở chi tiết, đổi thời lượng và chọn giờ gợi ý |
| NFR-01 | Trang đang tải phải biểu thị bận và chưa cho mở xác nhận bằng dữ liệu cũ | B01 giữ phản hồi API trong lúc thao tác và kiểm nút đặt |
| NFR-02 | Trạng thái lấy từ máy chủ và giữ riêng danh tính người đặt | T01, T02, T04 và B01 của [TEST-REPORT](TEST-REPORT.md) |
| NFR-03 | Demo tự khởi tạo, cài lặp được từ lockfile, có ca lỗi và nhật ký | Cài và thử lại từ tag phát hành |

## 4. Thiết kế thay đổi

| Thành phần | Cách thực hiện |
| --- | --- |
| `GET /api/availability` | Dùng chênh lệch `ends - starts` để tính ứng viên trong ngày. Giữ trường `seats[].slots` là mảng timestamp. Lượt trực tiếp vẫn dùng giờ hiện tại |
| `library.mjs` | Mỗi ứng viên sử dụng cùng thời lượng đã chọn. Duyệt theo bước của quy định. So với giờ đóng, thời gian hiện tại và các lượt giao nhau |
| `public/app.js` | Nhãn ghi thời lượng của gợi ý. Khi chọn giờ, cập nhật bộ lọc và tải lại. Chỉ cho phép đặt khi bản đồ đã phản hồi cho khoảng đang dùng |
| SQLite | Trigger kiểm lại lúc ghi và giữ quy tắc khoảng nửa mở; không đổi schema |

Luồng kiểm chứng là bộ lọc → tải khả dụng → API ghép ca theo ghế → render danh sách giờ → chọn giờ và lấy trạng thái → người dùng xác nhận. Xung đột ở bước cuối vẫn được xử lý bằng phản hồi HTTP 409.

## 5. Backlog của lần cập nhật

| Mã | Công việc | Ước lượng | Phụ thuộc và điểm kiểm |
| --- | --- | ---: | --- |
| CSE-A | Đối chiếu yêu cầu, rủi ro và thiết kế | 45 phút | Kiểm được luồng hiện tại, có kịch bản đầu ra cụ thể |
| CSE-B | Tái hiện lỗi và cải tiến gợi ý khoảng giờ | 70 phút | Sau CSE-A; kiểm khoảng trước/sau lượt chặn |
| CSE-C | Thử API và Chrome, lưu log | 45 phút | Sau CSE-B; API, UI và hai phiên đều qua |
| CSE-D | Tự nghiệm thu và đóng gói | 35 phút | Sau CSE-C; cài và chạy từ tag |

Quản lý thay đổi bằng tiêu chí chấp nhận và ca hồi quy. Rủi ro chính là gợi ý một giờ có chỗ trong 30 phút nhưng hết chỗ với 60 phút, hoặc hộp xác nhận lẫn dữ liệu giữa hai lần tải. Khi gặp, đối chiếu lịch trả về từ API và điều kiện bật nút đặt. Cấu hình dùng mẫu repo; DB và thông tin xác thực thật nằm ngoài Git.

## 6. Truy vết và quy ước

Mỗi nhóm thay đổi có commit riêng. Biên bản và log phát hành nằm trong repo. Ghi ngày thật, mức đạt và phần chưa chạy. Lịch sử Git bốn tuần không thể suy ra từ WBS. Tra theo [README](../README.md), [yêu cầu](PROJECT.md), [kiểm thử](TEST-REPORT.md) và [bàn giao](RELEASE.md).

## 7. Phát triển và tích hợp

Ngày 04/12/2026, ứng viên giờ được chuyển sang tính từ thời lượng yêu cầu tại [library.mjs](../library.mjs). [Giao diện](../public/app.js) giữ lựa chọn thời lượng, phát yêu cầu mới và khóa đặt cho đến khi bản đồ phản hồi. REST, SSE và quy tắc SQLite tiếp tục được kiểm qua đường vào của ứng dụng.

## 8. Kiểm thử và cải tiến

Chạy ca [T08 trên mã cũ](evidence/cse3045-1.0.1/t08-before.txt) trước khi sửa. Assertion đúng tình huống 09:30 thất bại. Sau khi sửa, [8 ca API và SQLite](evidence/cse3045-1.0.1/api-tests.txt) đạt, và [Chrome](evidence/cse3045-1.0.1/browser-check.txt) xác nhận thời lượng, khóa nút khi đang tải và đồng bộ. Không cần thay đổi schema hay di trú dữ liệu cho cải tiến này.

## 9. Nghiệm thu và triển khai

Phiên bản `v1.0.1-cse3045` dùng cùng SQLite và cấu hình demo. [Biên bản](RELEASE-v1.0.1.md) ghi kết quả, giới hạn, hướng dẫn vận hành và demo lỗi. Bộ PDF đã chốt ở `v1.0.0-cse3045` là mốc báo cáo lịch sử. Khi trình bày bản cải tiến, dùng thêm [báo cáo kiểm thử](TEST-REPORT.md) và biên bản mới.
