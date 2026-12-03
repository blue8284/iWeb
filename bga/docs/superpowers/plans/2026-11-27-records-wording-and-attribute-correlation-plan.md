# Kế hoạch Nâng cấp Thống kê Kỷ lục Chuỗi & Phân tích Tương quan Thuộc tính Game (`dim_game`) — v2

> **Trạng thái:** Đã cập nhật theo phản hồi (Highlight Kỷ lục đầu trang + Vinh danh cuối trang Arena; Chọn kiến trúc **n8n + Python VPS** ghi JSON trực tiếp cho `/bga` + Telegram/Drive ở step sau).
> **Dự án:** Board Game Arena Dashboard (`/home/ubuntu/docker/webs/bga` — truy cập tại `portfolio.xuandai.space/bga/`).

---

## Tổng quan 2 hạng mục lớn

| Hạng mục | Mục tiêu chính | Phạm vi |
|---|---|---|
| **Phần A — Kỷ lục Chuỗi & Chuẩn hóa Wording (Arena)** | **Highlight Kỷ lục mọi thời đại ngay đầu trang** làm điểm sáng cho tab Arena; tách bạch **Đang chạy (up-to-date)** vs **Đỉnh kỳ này** vs **Kỷ lục mọi thời đại**; đặt khu vực **Bảng Vàng Vinh Danh Kỷ Lục** ở **cuối trang Arena**; chuẩn hóa wording Thắng / Không thắng / Về chót. | Frontend (`data.js`, `arena.js`, `style.css`, `tests/`) |
| **Phần B — Pipeline Phân tích Độc lập `dim_game` (n8n + Python VPS → `/bga`)** | Script Python thuần (không dùng AI, chạy < 2 giây) phân tích tương quan thứ hạng vs 5 thuộc tính `dim_game`, ghi thẳng `data/attr_analysis.json` cho trang `/bga` visual + lưu CSV/Markdown trên VPS. **n8n** điều phối lịch chạy định kỳ + step sau gửi Telegram (và/hoặc đẩy Google Drive bằng node n8n). | `~/docker/n8n_jobs/bga_analytics/` + n8n workflow + `~/docker/webs/bga/data/` + `attributes.js` |

---

## Phần A: Kỷ lục Chuỗi & Chuẩn hóa Wording trên Arena

### 1. Chẩn đoán hiện trạng (từ code & 3.913 dòng `fact_play` thực tế)

1. **Spotlight đầu trang đang bị "lệch pha" giữa Đang chạy và Kỷ lục:**
   - `pickSpotlight('curWin', 'periodBestWin')` ưu tiên `curWin > 0` nên ô lớn chỉ hiện chuỗi **đang chạy tính đến hôm nay** (ví dụ Tuấn Huy · *Forest Shuffle* · 4), dòng footer chỉ hiện **kỷ lục trong tháng `TM`** (Xuân Đài · *Point City* · 3).
   - Trong khi dữ liệu `allTimeBest` đã có sẵn ở `data.js` (Tuấn Huy · *The Vale of Eternity* · **11 thắng**, Xuân Đài · *The Vale of Eternity* · **36 không thắng**, Hoài Phan · *Harmonies* · **6 về chót**) nhưng **chưa từng xuất hiện trên giao diện Arena**.
2. **Thiếu mốc ngày của kỷ lục:** `allTimeBest` chưa lưu `startDate → endDate` và trạng thái `isOngoing` (khi kỷ lục chính là chuỗi đang chạy).

---

### 2. Bố cục mới của Tab Arena (Điểm sáng đầu trang + Vinh danh cuối trang)

Thứ tự từ trên xuống dưới trên tab **Arena**:

1. **Hero Banner + Quick Period Bar (`TM` | `LM` | `3M` | `All`)**: giữ nguyên phong cách gọn hiện tại.
2. **Bento Row 1 — Điểm sáng Kỷ lục & Nhịp độ Kỳ (`2fr : 1fr`)**:
   - **Ô Trái — `🏛️ KỶ LỤC & PHONG ĐỘ` (3 thẻ: Thắng · Không thắng · Về chót):**
     - **Đưa Kỷ lục mọi thời đại lên làm số lớn / điểm sáng chính của Spotlight**: hiển thị rõ **Số ván kỷ lục mọi thời đại**, người giữ kỷ lục, tên game, khoảng thời gian lập kỷ lục (`10/2025`), và badge `🔥 Đang nối dài` nếu kỷ lục đó vẫn đang tiếp diễn.
     - **Dòng đối chiếu ngay bên dưới mỗi thẻ (2 tầng rõ ràng):**
       - `Đang chạy:` [Tên] · [Game] (**X** ván) — *chuỗi up-to-date tính đến ván mới nhất*
       - `Đỉnh kỳ [TM/LM]:` [Tên] · [Game] (**Y** ván)
   - **Ô Phải — `PERIOD PULSE`:** MVP của kỳ + tổng số bàn + thanh tỷ lệ `4P / 3P / 2P`.
3. **Bento Row 2 — Thẻ Thành tích 4 Thành viên (`renderPlayerBentoGrid`)**:
   - Giữ thông số kỳ (`Win Rate`, `W / G`, `Chót`).
   - Trên **3 ô Streak** (`Thắng` / `Không thắng` / `Về chót`):
     - Số lớn: **Đang chạy** (kèm tên game đang giữ chuỗi, hoặc `0` nếu vừa đứt).
     - Dòng phụ tách bạch 2 mốc: `Kỳ: X` · `Kỷ lục: Y (Game)`.
   - Giữ dải `5 ván gần nhất` (`W / • / L`).
4. **Row 3 — Biểu đồ `Wins per Day` (Chart.js)**: giữ nguyên vị trí.
5. **Row 4 (Cuối trang Arena) — `🏆 BẢNG VÀNG VINH DANH KỶ LỤC (All-Time Hall of Fame)`**:
   - Khu vực vinh danh trang trọng ở cuối trang gồm **3 bảng nhỏ đặt cạnh nhau** (1: *Kỷ lục Thắng liên tiếp*, 2: *Kỷ lục Không thắng dài nhất*, 3: *Kỷ lục Về chót dài nhất*).
   - Mỗi bảng liệt kê **cả 4 thành viên từ #1 → #4** theo kỷ lục cá nhân dài nhất của từng người:
     - Hạng `#1` (Vương miện / Highlight viền vàng theo `fav_color`), Tên, **Số ván**, **Tên game**, **Thời gian (`DD/MM/YY – DD/MM/YY`)**, trạng thái `Đang chạy` nếu còn hiệu lực.
   - Có dòng chú thích rõ quy ước: *Tính độc lập theo từng tựa game · Xuyên suốt toàn bộ lịch sử · Bàn 2–4 người (bỏ qua solo ở chuỗi Về chót).*

---

### 3. Chuẩn hóa Wording (Thống nhất toàn giao diện)

| Khái niệm | Wording trên Spotlight & Player Card | Wording trên Bảng Vinh Danh / Tooltip |
|---|---|---|
| `win` | **Thắng liên tiếp** | Chuỗi thắng (`#1` liên tiếp) |
| `notWin` | **Không thắng** *(phụ đề: Khát thắng)* | Chuỗi không về `#1` (hạng `≥ 2` liên tiếp) |
| `last` | **Về chót** | Chuỗi đội sổ / hạng cuối (bàn 2–4P) |
| Current (up-to-date) | **Đang chạy** | Chuỗi đang nối dài tính đến ván gần nhất |
| Period Best | **Đỉnh kỳ này** (hoặc `Kỳ: X`) | Chuỗi dài nhất trong khoảng lọc (`TM` / `LM` / `3M`) |
| All-Time Record | **Kỷ lục** | Kỷ lục mọi thời đại (`2025-08 → nay`) |

---

### 4. Thay đổi kỹ thuật Phần A
- **`data.js`:**
  - Mở rộng `scanRows(sortedRows)` lưu thêm `bestWinSpan`, `bestNotWinSpan`, `bestLastSpan` gồm `{ value, startDate, endDate, isOngoing }`.
  - Trong `computePlayerStreaks()`, trả thêm `allTime.spotlight` (`win`, `notWin`, `last` với ties & dates) và `allTime.leaderboards` (top 4 thành viên cho mỗi loại chuỗi).
- **`arena.js` & `style.css`:**
  - Cập nhật `renderBentoHighlightRow` đưa **Kỷ lục mọi thời đại** lên làm điểm sáng + đối chiếu `Đang chạy` và `Đỉnh kỳ`.
  - Cập nhật `renderPlayerBentoGrid` với wording mới & dòng `Kỳ: X · Kỷ lục: Y`.
  - Thêm `renderAllTimeHallOfFame(streakModel)` ở cuối `render()`.
- **`tests/presets-and-streaks.test.js`:**
  - Test `best*Span` (`startDate`, `endDate`, `isOngoing`) và `allTime.leaderboards` với 2P/3P/4P + ties.

---

## Phần B: Phân tích Độc lập `dim_game` bằng Python + n8n → Visual trên `/bga`

### 1. Vì sao chọn **n8n + Python VPS** thay cho Google Apps Script (GAS)

| Tiêu chí | n8n + Python VPS *(Phương án chọn)* | Google Apps Script (GAS) |
|---|---|---|
| **Phục vụ đích đến `/bga`** | Script ghi trực tiếp `~/docker/webs/bga/data/attr_analysis.json` — web `/bga` (`portfolio.xuandai.space/bga/`) load **tức thì (~5ms)** qua cùng origin, không CORS, không proxy, không cần chờ Drive/Sheets publish cache. | GAS không ghi được vào VPS; phải ghi ra Sheet rồi đợi Google publish CSV (thường trễ vài phút) hoặc dùng Web App URL riêng. |
| **Thuần toán học / Thống kê** | Python tính Spearman $\rho$, Pearson $r$, $p$-value, Match-level & Game-level, Bucket Low/Mid/High, Outliers chỉ với **stdlib (`math`, `statistics`, `csv`, `json`)** — chạy **< 1 giây**, không giới hạn 6 phút, dễ viết unit test `pytest`/`unittest`. | JS trong GAS không có sẵn thư viện thống kê, khó test tự động, vướng giới hạn 6 phút & quota UrlFetch. |
| **Đồng bộ hệ sinh thái VPS** | Giống hệt pattern đang chạy ổn định của **`n8n_jobs/film_dash`** (`n8n_generate_data.sh` -> ghi `webs/film_dash/data/`). | Tách rời khỏi hệ thống VPS hiện tại. |
| **Step sau (Telegram / Drive)** | n8n chạy xong script -> **Step 2:** gửi file báo cáo `.md`/`.html` qua Telegram để đọc ngay, hoặc **Step 3:** đẩy file lên Google Drive bằng node Google Drive sẵn có của n8n (khi cần). | Phải tự viết thêm tích hợp Telegram/Drive bằng Apps Script. |

---

### 2. Phương pháp Phân tích Thuần Script (Không dùng AI)

#### 2.1 Audit Dữ liệu đầu vào (từ thực tế đã kiểm tra)
- `fact_play`: 3.913 dòng / 1.082 bàn (`4P: 695`, `3P: 366`, `2P: 7`, `1P: 13`, `8P: 1`).
- `dim_game`: 33 game (28 game đủ 5 chỉ số; **5 game đang trống chỉ số**: `Faraway`, `Splendor`, `Forest Shuffle : Smoky Mountains`, `Point City`, `Summy`; **2 game thiếu dòng**: `6 nimmt!`, `Flip 7: With A Vengeance`).
- Script luôn lọc `table_size >= 2` (bỏ solo, tách hoặc kiểm tra riêng ngoại lệ `table_size > 4`) và xuất kèm danh sách `missing_metadata_games` trong report để nhắc bổ sung `dim_game`.

#### 2.2 Chuẩn hóa Thứ hạng (Công bằng 2P / 3P / 4P)
$$\text{perf\_score} = \frac{\text{table\_size} - \text{rank}}{\text{table\_size} - 1} \in [0, 1]$$
- Hạng `#1` = `1.00`, hạng chót = `0.00`, hạng 2/4 = `0.667`, hạng 3/4 = `0.333`, hạng 2/3 = `0.500`.

#### 2.3 Các chỉ số được tính trong script
1. **Tương quan 2 tầng (`Match-level` & `Game-level`)** cho từng `(player × attribute)` trên 5 thuộc tính (`complexity`, `strategy`, `luck`, `interaction`, `avg_duration`) + thêm `actual_duration_min`:
   - **Match-level:** tính Spearman $\rho$, Pearson $r$, và $p$-value trên toàn bộ các ván chơi hợp lệ ($n$ ván).
   - **Game-level:** gom trung bình `perf_score` theo từng tựa game trước (với điều kiện `plays >= min_plays`, mặc định `3`), rồi mới tính Spearman $\rho$ giữa điểm trung bình từng game và thuộc tính của game ($k$ game) — giúp **loại bỏ hiện tượng 1 game chơi quá nhiều kéo lệch toàn bộ kết quả**.
2. **Phân nhóm Low / Mid / High (Bucketed Profile):**
   - Thang 1–5 (`complexity`, `strategy`, `luck`, `interaction`): **Low (0–2)** · **Mid (3)** · **High (4–5)**.
   - `avg_duration`: **Nhanh (≤ 15p)** · **Vừa (16–30p)** · **Dài (> 30p)**.
   - Tính `plays`, `distinct_games`, `avg_perf_score` (0–100%), `win_rate`, `last_rate`, và `delta_vs_baseline` (chênh lệch so với điểm trung bình của chính người đó).
3. **Độ tin cậy & Ngưỡng chủ quan ($N = 4$):**
   - Gắn cờ `confidence`: `low` nếu `distinct_games < 3` hoặc `plays < 15`; `moderate` nếu đủ mẫu; đánh dấu `notable` nếu `|ρ| >= 0.15` (match-level) hoặc `|ρ| >= 0.30` (game-level) kèm `p < 0.05`.
4. **Top Game Vượt kỳ vọng / Dưới kỳ vọng (Residuals):**
   - So sánh `avg_perf_score` thực tế của người chơi ở mỗi game với điểm dự đoán từ hồi quy đa biến/tương quan thuộc tính -> liệt kê top 3 "Game tủ (vượt kỳ vọng)" và top 3 "Game kỵ rơ (dưới kỳ vọng)".

---

### 3. Kiến trúc File, Pipeline & Đầu ra

#### 3.1 Thư mục Pipeline trên VPS (theo chuẩn `n8n_jobs/`)
```text
/home/ubuntu/docker/n8n_jobs/bga_analytics/
├── run_analysis.sh          # Wrapper cho n8n SSH Node & /icm (giống n8n_generate_data.sh)
├── run_analysis.py          # Entry point: fetch CSV -> compute -> ghi output
├── stats_math.py            # Pure-Python Spearman rho, Pearson r, p-value (không cần scipy)
├── analyzer.py              # Match-level, Game-level, Buckets, Outliers, Data Audit
├── report_formatter.py      # Sinh báo cáo Markdown tóm tắt dễ đọc trên Telegram/VPS
└── tests/
    └── test_analyzer.py     # Unit tests kiểm tra công thức & edge cases 2P/3P/4P
```

#### 3.2 Đầu ra ghi tại VPS (và sẵn sàng cho n8n step sau)
Script ghi ra `/home/ubuntu/docker/webs/bga/data/`:
- **`attr_analysis.json`**: file chính phục vụ trang `/bga` (chứa `generated_at`, `data_audit`, `players`, `correlations` [match & game level], `buckets`, `outliers`).
- **`attr_correlation.csv`** & **`attr_buckets.csv`**: dạng bảng phẳng, mở trực tiếp bằng Excel/Sheets hoặc đẩy Drive qua n8n.
- **`attr_report.md`**: báo cáo tóm tắt bằng tiếng Việt dễ đọc cho mỗi lần chạy (gửi thẳng về Telegram qua n8n hoặc bot `xiaomama`).

#### 3.3 Luồng n8n đề xuất
1. **Trigger:** `Schedule Trigger` (ví dụ mỗi Chủ Nhật 23:00 hoặc sau khi sync dữ liệu) + `Manual Trigger`.
2. **Node 1 (SSH):** chạy `bash /home/ubuntu/docker/n8n_jobs/bga_analytics/run_analysis.sh`.
3. **Node 2 (Read Binary/Text File hoặc Telegram):** đọc `attr_report.md` / `attr_analysis.json` -> gửi tin nhắn tóm tắt + đính kèm `attr_report.md` (hoặc `.csv`) qua **Telegram**.
4. **Node 3 (Tuỳ chọn — Google Drive):** nếu sau này bạn nối OAuth Google Drive trong n8n, chỉ cần thêm 1 node `Google Drive -> Upload/Update` trỏ tới các file trong `bga/data/` mà **không phải sửa 1 dòng code Python nào**.

---

### 4. Visual hóa lên Trang `/bga` (`attributes.js` + `data.js`)

Khi đã có `data/attr_analysis.json`, nâng cấp tab **🧠 Analysis** (`attributesModule`):
1. `data.js` (hoặc `attributes.js`) fetch `./data/attr_analysis.json` (có fallback nhẹ về tính client nếu file chưa tồn tại).
2. **Chart 1 — Ma trận Tương quan (4 Players × 5 Attributes):**
   - Heatmap / Diverging Bar Chart có nút gạt **Theo ván (`Match-level`) ↔ Theo tựa game (`Game-level`)**.
   - Màu xanh (`+`) = thuộc tính càng cao hạng càng tốt; màu cam/đỏ (`-`) = thuộc tính càng cao càng dễ tụt hạng; tooltip hiện `ρ`, `p-value`, `n ván`, `k game`, và tag `Mẫu nhỏ` nếu chưa đủ dày.
3. **Chart 2 — Đường Phong độ theo Mức Thuộc tính (`Low → Mid → High`):**
   - Chọn từng thuộc tính (`Complexity`, `Strategy`, `Luck`, `Interaction`, `Duration`) để so sánh `Perf Score (0–100%)` và `Win Rate` giữa 4 người chơi.
4. **Card "Data Audit & Lưu ý":** hiển thị ngày cập nhật cuối của bài phân tích (`generated_at`) và liệt kê nhẹ các game đang thiếu trong `dim_game`.

---

## Thứ tự Triển khai Đề xuất

1. **Bước 1 (Frontend Arena — Phần A):** Sửa `data.js`, `arena.js`, `style.css`, `tests/presets-and-streaks.test.js` -> Highlight Kỷ lục mọi thời đại ở đầu trang Spotlight + tách Đang chạy/Kỳ/Kỷ lục + Bảng Vàng Vinh Danh ở cuối Arena + chuẩn hóa wording.
2. **Bước 2 (Python Analytics + `/bga` Data — Phần B):** Tạo `/home/ubuntu/docker/n8n_jobs/bga_analytics/` + unit tests -> chạy sinh `~/docker/webs/bga/data/attr_analysis.json`, `.csv`, `attr_report.md`.
3. **Bước 3 (Visual trên `/bga` — Phần B):** Nâng cấp `attributes.js` đọc `./data/attr_analysis.json` và vẽ Ma trận Tương quan + Biểu đồ Low/Mid/High.
4. **Bước 4 (Tự động hóa n8n / Telegram):** Bàn giao script `run_analysis.sh` + hướng dẫn ghép vào n8n (chạy định kỳ + gửi Telegram / tùy chọn đẩy Drive).
