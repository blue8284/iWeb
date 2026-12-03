# Báo cáo tài chính gia đình (`family-finance`)

Dashboard HTML/CSS/Vanilla JS (zero-build) theo dõi chi tiêu gia đình, ngân sách theo nhóm, xu hướng 6 tháng, sao kê / khoản đến hạn và giao dịch cần duyệt.

## Bảo mật dữ liệu & phân tách Git

- **Trong repo Git công khai (`webs/family-finance/`):** chỉ chứa giao diện (`index.html`, `css/`, `js/`), luồng tổng hợp (`pipeline/`), unit tests và `data/snapshot.json` **dữ liệu mẫu giả lập**.
- **Ngoài cây Git (trên VPS `/home/ubuntu/docker/family_finance_runtime/`):**
  - `config/settings.json`: ID bảng tính, bí danh tài khoản (`account_aliases`), ngày chốt/hạn thanh toán (`card_cutoff_days`, `card_due_days`, `apartment_due_day`), ngân sách theo tháng/nhóm (`budgets`) và ghi đè phân loại (`transaction_overrides`).
  - `raw/sheet.xlsx`: bản xuất nguồn từ Google Sheets.
  - `snapshots/snapshot.json`: snapshot thật được mount đè `:ro` vào container `portfolio-web-1` tại `/family-finance/data/snapshot.json`.
  - `nginx/.htpasswd` & `config/basic_auth.txt`: thông tin xác thực HTTP Basic Auth cho `/family-finance/`.
- Route `/family-finance/` trong [`portfolio/nginx.conf`](../portfolio/nginx.conf) bật `auth_basic` cho cả HTML lẫn JSON, trả `Cache-Control: private, no-store` và chặn `/family-finance/pipeline/` (`404`).

## Lệnh chạy & kiểm thử

Chạy đồng bộ dữ liệu thật từ Google Sheets (hoặc dùng `--skip-download` để tổng hợp lại từ file `.xlsx` đã tải):

```bash
cd /home/ubuntu/docker/webs/family-finance
python3 -m pipeline.sync_job \
  --config /home/ubuntu/docker/family_finance_runtime/config/settings.json \
  --output /home/ubuntu/docker/family_finance_runtime/snapshots/snapshot.json
```

Chạy unit tests (dùng fixture giả lập):

```bash
cd /home/ubuntu/docker/webs/family-finance
python3 -m unittest discover -s pipeline/tests -v
```
