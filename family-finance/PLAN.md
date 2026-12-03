# Báo cáo tài chính gia đình — Plan cho AGY

## Mục tiêu

Xây dashboard HTML tiếng Việt để gia đình theo dõi chi tiêu, ngân sách và các khoản sắp đến hạn. Google Sheets hiện được đồng bộ tự động từ email. AGY dùng kết nối Google Drive có sẵn trên VPS để đọc nguồn và kiểm tra schema trước khi triển khai. MVP chạy thử trên VPS, hiển thị trên desktop và điện thoại.

## 1. Nguồn và cấu trúc đã thấy

Cấu hình ID bảng tính bằng `FINANCE_SPREADSHEET_ID` trên VPS hoặc lấy từ cấu hình Google Drive hiện hành của AGY. Lấy ID từ liên kết chủ file đã cung cấp trong cuộc trao đổi riêng. Lần khảo sát trước tải được bản xuất khi chưa đăng nhập, nên kiểm tra quyền chia sẻ với chủ file và dùng phiên đọc có xác thực cho ứng dụng.

| Tab | Cột và vai trò | Cách dùng |
| --- | --- | --- |
| `Credit` | `Received date`, `Card Type`, `Last 4`, `Amount`, `TransDate`, `Status`, `Mess ID`, `PayTo`, `PayFor`, `cate1`, `cate2`, `Transaction Date`, `mapping`, `def`, `Month`, `report_date` | Mua hàng qua thẻ. `mapping` là tên cửa hàng chuẩn hóa và `def` là nhóm suy ra. `Month` và `report_date` phục vụ hai góc nhìn riêng. |
| `Debit` | Các cột ngày, thẻ, tiền, trạng thái và `Mess ID` tương ứng, cùng `Account number`, `Beneficiary`, `Describe`, `cate1`, `cate2`, `report_month` | Giao dịch tài khoản/debit. Có các dòng chuyển nội bộ, chi hộ và phí quản lý. Ghép nhóm từ thông tin người nhận, nội dung và phân loại hiện có. |
| `Mapping` | `Pattern → Name → Cate`, cùng bảng mã thẻ và mốc ngày | Tái sử dụng kết quả mapping hiện có. Kiểm tra mốc chốt theo thẻ trước khi tự tính kỳ sao kê. |
| `Report` | Chọn tháng, nhóm, cửa hàng, cột theo thẻ/tài khoản | Dùng để đối chiếu. Ô `Total paid` trong bản khảo sát cộng `D5:G5`; công thức chi tiết được kiểm tra tổng hợp từ `Credit`. Xác minh phạm vi kỳ và nguồn trước khi so tổng. |
| `Apartment management fee` | `Month`, `amount` | Nguồn mức phí theo tháng. Cần bổ sung ngày đến hạn hoặc lấy từ cấu hình riêng. Ghép với khoản đã trả để cập nhật trạng thái. |
| `Statistic` | Người nhận và nhóm phân loại thường gặp | Tham khảo khi viết quy tắc Debit. |
| `Mail_Triage`, `AutoKill_Senders` | Luồng xử lý email | Ngoài phạm vi báo cáo. |

Khi khảo sát, có giao dịch Credit rơi vào `Month` và `report_date` khác nhau, nhiều dòng Debit thiếu `cate1` nhưng một phần có `cate2`, và có `Mess ID` lặp. Mã hóa các trường hợp này bằng fixture giả lập. Khi chạy đối chiếu thật, giữ số liệu và kết quả chi tiết trên VPS.

## 2. Chuẩn hóa và cách tính

- Ưu tiên lấy giá trị đã tính bằng Google Sheets API, đọc các tab và cột cần dùng theo tên tiêu đề. Dùng múi giờ `Asia/Ho_Chi_Minh` để chốt ngày. Xác minh locale, kiểu ngày và đơn vị tiền từ dữ liệu nguồn. Chỉ cộng các khoản cùng đơn vị. Hiển thị tiền VND theo `vi-VN`.
- Chuẩn hóa về các trường `id`, `source`, `account_alias`, `transaction_date`, `transaction_month`, `statement_month`, `amount`, `currency`, `status`, `type`, `category`, `review_reason`. Giữ mapping và ghi đè phân loại trong cấu hình riêng của VPS để lần đồng bộ sau vẫn áp dụng.
- Đọc `TransDate` và đối chiếu với `Transaction Date` trước khi chốt thứ tự ưu tiên. Trong bản khảo sát, công thức `Credit!Transaction Date` lấy phần ngày từ `Received date`, còn `Debit!report_month` lấy tháng từ `Received date`. Có giao dịch sát nửa đêm hoặc cuối tháng thì ưu tiên ngày giao dịch đã xác minh. Nếu phải dùng ngày email, đánh dấu fallback. Dùng `report_date` đã đối chiếu cho kỳ sao kê và ghi rõ nhãn tháng trên giao diện.
- Kiểm tra trạng thái theo từng nguồn. `Thành công` và `Success` đủ điều kiện đưa vào tính sau khi phân loại. Loại các dòng hủy và thất bại. Dùng `source + Mess ID` làm khóa so trùng email ban đầu. Khi cùng ID nhưng khác ngày, số tiền hoặc tài khoản, giữ để duyệt. Chỉ gộp tự động các dòng cùng ID và cùng nội dung giao dịch đã chuẩn hóa. Đọc lại cùng dữ liệu phải ra cùng số tổng.
- Xác minh dấu tiền cùng ngữ nghĩa từng nguồn. Phân loại thành chi tiêu, thu nhập, chuyển nội bộ, trả thẻ, hoàn tiền, chi hộ hoặc cần duyệt. Chuyển nội bộ và trả thẻ được tách khỏi chi tiêu gia đình. Khoản hoàn ghép được trừ vào nhóm chi tương ứng theo tháng nhận hoàn, với liên kết về giao dịch gốc. Khoản chi hộ và phần được hoàn theo dõi riêng cho đến khi xác định phần gia đình chịu.
- Nếu biết chắc là khoản chi nhưng chưa rõ nhóm, vẫn cộng vào tổng chi dưới nhóm **Chưa phân loại**. Nếu chưa rõ là chi, chuyển tiền hay khoản khác, đưa vào **Cần duyệt** và hiện riêng số dòng và giá trị chưa vào tổng. Trạng thái đọc email/Telegram phục vụ workflow cũ.

## 3. Báo cáo HTML

Theo cấu trúc iWeb, triển khai giao diện bằng HTML/CSS/Vanilla JS, không cần bước build. Báo cáo mặc định chọn tháng hiện tại. Trên VPS, dùng AGY hoặc một tác vụ theo lịch để lấy dữ liệu, tổng hợp phía máy chủ và xuất snapshot JSON riêng cho giao diện. Bản đầu chưa cần database hoặc API riêng. Khi làm mới, ghi file tạm rồi thay snapshot sau khi kiểm tra schema và số tổng. Nếu lần chạy lỗi, giữ bản hợp lệ gần nhất và hiển thị thời điểm cập nhật cùng trạng thái dữ liệu.

| Khối | Nội dung |
| --- | --- |
| **Tổng quan tháng** | Tổng chi ròng đã ghi nhận, ngân sách còn lại ở các nhóm có hạn mức, khoản còn phải trả trong 30 ngày tới và giao dịch cần duyệt. Hiện phạm vi nguồn và ngày cập nhật. |
| **Chi theo nhóm và ngân sách** | Bảng hoặc thanh tiến độ theo nhóm, gồm ngân sách, thực chi, còn lại và vượt hạn mức. Hiện “Chưa đặt ngân sách” cho nhóm chưa có hạn mức. Cấu hình MVP theo tháng và nhóm trên VPS. |
| **Xu hướng 6 tháng** | Biểu đồ theo tháng giao dịch, gồm tổng và nhóm chi lớn. Khi so tháng đang diễn ra với tháng trước, so cùng số ngày và ghi rõ kỳ so sánh. |
| **Sao kê và khoản đến hạn** | Xem theo thẻ và kỳ sao kê. Danh sách 30 ngày gồm ngày đến hạn, số tiền và trạng thái dự kiến/chưa trả/đã trả. Khớp phí quản lý và thanh toán thẻ với giao dịch đã ghi nhận để cập nhật trạng thái. Khoản thiếu ngày đến hạn hiển thị riêng. |
| **Cần duyệt** | Liệt kê giao dịch chưa rõ loại, thiếu nhóm, nghi trùng hoặc hoàn tiền chưa ghép. Có bộ lọc theo lý do và nguồn. Bản đầu sửa quy tắc hoặc ghi đè qua cấu hình riêng trên VPS. |

Sau MVP, chỉ thêm báo cáo thu–chi ròng và tiết kiệm khi xác minh đã bao phủ thu nhập, tiền mặt và các nguồn khác. Có thể thêm tóm tắt Telegram cuối tuần sau khi các số dashboard đã đối chiếu được.

## 4. Tích hợp VPS và iWeb

- Repo công khai chỉ chứa mã giao diện, tài liệu và dữ liệu mẫu giả lập. ID bảng tính, token, file xuất từ Google, snapshot thật và log có thông tin giao dịch nằm ngoài cây Git. Giao diện chỉ nhận trường đã làm gọn, dùng bí danh tài khoản. Trình duyệt tải snapshot từ VPS qua cùng origin.
- Đề xuất route `/family-finance/` trong Nginx aggregator ở `portfolio/`. Chạy thử qua loopback hoặc mạng riêng. Khi mở cho gia đình, xác thực ở tầng Cloudflare Access hoặc reverse proxy cho cả HTML lẫn JSON. Kiểm tra truy cập trực tiếp tới origin và URL JSON. Dữ liệu thật phải được bảo vệ trước khi bật route qua tunnel. Dùng `Cache-Control: private, no-store` cho phản hồi chứa số liệu thật.
- AGY kiểm tra kết nối hiện có trước. Nếu kết nối chỉ đọc được qua Drive export, dùng bản xuất có xác thực trên VPS và kiểm tra ngày, cột công thức và kiểu tiền trước khi tổng hợp. Nếu quyền chưa đủ, ghi lại tab hoặc thao tác cụ thể đang thiếu để chủ file xử lý.

## 5. Thứ tự làm và tiêu chí bàn giao

1. **Kiểm tra nguồn trên VPS.** Xác nhận AGY đọc được các tab cần thiết, kiểm tra ngày, trạng thái, dấu tiền, đơn vị, ngày chốt sao kê và một tháng đã chốt có cả Credit lẫn Debit. Ghi rõ ngân hàng/tài khoản nào đã được bao phủ bằng bí danh.
2. **Làm luồng tổng hợp.** Dùng fixture giả lập có giao dịch cuối tháng, email trùng, hủy, trả thẻ, chuyển nội bộ, hoàn tiền và dòng chưa phân loại. Đối chiếu một tháng theo từng nguồn và giải thích các chênh lệch với `Report` do phạm vi, kỳ báo cáo hoặc quy tắc loại trừ.
3. **Dựng dashboard.** Hoàn thành năm khối ở trên, bộ chọn tháng, bố cục điện thoại và trạng thái chưa có dữ liệu hoặc dữ liệu cũ. Kiểm tra lại các số tổng khi đổi tháng và khi thiếu ngân sách.
4. **Chạy thử trên VPS.** Kiểm tra chạy lại cho kết quả nhất quán, lỗi đồng bộ giữ nguyên snapshot gần nhất và tài khoản chưa xác thực không đọc được HTML hoặc JSON thật. Bàn giao lệnh chạy, đường dẫn cấu hình và đường dẫn nội bộ để gia đình xem thử.
