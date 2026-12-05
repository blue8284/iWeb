# Báo cáo tài chính gia đình (`family-finance`)

Dashboard HTML/CSS/Vanilla JS theo dõi chi tiêu, ngân sách, sao kê và giao dịch cần duyệt.

## Chuẩn bị Google Sheets

Dùng workbook riêng đang có các tab `Credit`, `Debit`, `Mapping`, `Report` và
`Apartment management fee`. Giữ nguyên các tab hiện có. Tạo thêm năm tab sau,
mở từng mẫu TSV và dán nội dung vào ô A1 của tab tương ứng.

| Tên tab | Cột theo thứ tự | Nguồn để copy |
| --- | --- | --- |
| [Finance Budgets](sheet-templates/Finance%20Budgets.tsv) | `month`, `category`, `budget_vnd` | `settings.json → budgets`. Mỗi cặp tháng và nhóm là một dòng. |
| [Finance Accounts](sheet-templates/Finance%20Accounts.tsv) | `account_code`, `account_alias`, `card_cutoff_day`, `card_due_day` | Ghép `account_aliases`, `card_cutoff_days` và `card_due_days` theo mã tài khoản. |
| [Finance Settings](sheet-templates/Finance%20Settings.tsv) | `apartment_due_day` | `settings.json → apartment_due_day`. Tối đa một dòng bên dưới tiêu đề. |
| [Finance Overrides](sheet-templates/Finance%20Overrides.tsv) | `transaction_id`, `type`, `category`, `review_reason` | `settings.json → transaction_overrides`. Dùng khóa của từng mục làm `transaction_id`. |
| [Finance Debit Rules](sheet-templates/Finance%20Debit%20Rules.tsv) | `keywords`, `type`, `category` | `settings.json → debit_rules` nếu đã tùy chỉnh. Mẫu TSV có các quy tắc mặc định hiện tại. |

- Tạo đủ năm tab và giữ hàng tiêu đề kể cả khi chưa có dữ liệu. Nếu cột bị dồn
  vào một ô, dùng **Data → Split text to columns** và chọn tab làm dấu phân tách,
  hoặc nhập file TSV qua **File → Import**.
- Định dạng **Plain text** cho `Finance Budgets!A:A` và `Finance Accounts!A:A`
  trước khi dán. Tháng viết dạng `2026-12` hoặc `default`. Mã tài khoản có đúng
  bốn ký tự số để giữ số 0 đầu, ví dụ `0042`. Giữ mã đó ở dạng văn bản cả
  trong cột `Last 4` của tab giao dịch. Tên nhóm khớp tên trên dashboard.
- Ví dụ một dòng ngân sách là `default` / `Ăn uống` / `800000`. Nhập số nguyên
  VND dương. Khi tháng có cấu hình riêng, điền đủ các nhóm của tháng đó. Khi
  tháng chưa có dòng nào, dashboard dùng nhóm `default`.
- Các cột ngày nhận số từ 1 đến 31. Có thể để trống bí danh, ngày chốt hoặc hạn
  trả của một tài khoản. Bí danh và ngày chốt có thể lấy từ `Mapping` theo
  logic hiện tại. Tab `Apartment management fee` vẫn chứa tháng và số tiền phí.
- `Finance Overrides` chỉ cần nhập các trường muốn ghi đè. Mã giao dịch có ở
  `months[tháng].needs_review[].id` trong snapshot đã xác thực. Cột `type` nhận
  `expense`, `income`, `refund`, `internal_transfer`, `card_payment`,
  `reimbursable` hoặc `needs_review`.
- Trong `Finance Debit Rules`, tách từ khóa bằng `|`, ví dụ `cơm|phở|bún`.
  Quy tắc khớp đầu tiên theo thứ tự hàng được áp dụng. Dán toàn bộ mẫu nếu
  muốn giữ các quy tắc mặc định, hoặc chỉ giữ tiêu đề để dùng phân loại từ
  các cột có sẵn trong tab `Debit`.

## Đồng bộ và phục vụ dashboard trên VPS

Truyền `FINANCE_SPREADSHEET_ID` và `GOOGLE_ACCESS_TOKEN` qua môi trường của
tác vụ đồng bộ. Chế độ này dùng Google Drive API để xuất workbook. Bật Drive
API cho dự án OAuth và cấp token có quyền đọc workbook, ví dụ scope
`https://www.googleapis.com/auth/drive.readonly`. Tác vụ theo lịch cần lấy
token còn hiệu lực cho mỗi lần chạy.

```bash
cd /home/ubuntu/docker/webs/family-finance
python3 -m pipeline.sync_job --sheet-config \
  --output /home/ubuntu/docker/family_finance_runtime/snapshots/snapshot.json
```

Chế độ `--sheet-config` đọc bản xuất của Google trong bộ nhớ. Cấu hình nghiệp vụ
được đọc từ năm tab. Khi tab hoặc ô cấu hình không hợp lệ, tác vụ báo lỗi và
giữ snapshot hợp lệ gần nhất. Lệnh cũ dùng `--config`, `--xlsx` hoặc
`--skip-download` vẫn dùng được cho các tác vụ chưa chuyển.

Nginx phục vụ snapshot JSON cùng origin qua Basic Auth. Mount thư mục chứa
snapshot để Nginx nhìn thấy file mới sau mỗi lần ghi nguyên tử. Thư mục này chỉ
nên chứa snapshot dành cho dashboard. Trong
[`portfolio/docker-compose.yml`](../portfolio/docker-compose.yml) trên VPS,
dùng mount dưới đây và bỏ dòng mount riêng file `snapshots/snapshot.json` nếu
đang có:

```yaml
      - /home/ubuntu/docker/family_finance_runtime/snapshots:/usr/share/nginx/sites/family-finance/data:ro
```

Áp dụng cấu hình volume bằng Docker Compose sau khi đồng bộ thành công lần đầu.
File `.htpasswd`, token và snapshot thật ở ngoài cây Git. Snapshot trong repo
là dữ liệu giả lập để phát triển giao diện. Kiểm tra HTML và JSON trả `401`
khi truy cập chưa xác thực trên VPS có bật Family Finance.

## Kiểm thử

```bash
cd /home/ubuntu/docker/webs/family-finance
python3 -m unittest discover -s pipeline/tests -v
```
