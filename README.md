# iWeb — Personal Web Apps Hub (`webs`)

Thư mục `webs/` tập trung mã nguồn các ứng dụng web cá nhân, tổ chức theo mô hình **2 web server độc lập** trên VPS (cùng kết nối vào shared PostgreSQL `postgres:5432` khi cần backend), kết hợp một ứng dụng edge tách riêng trên Cloudflare:

1. **Server `portfolio` (`portfolio-web-1`, `127.0.0.1:8766 -> :80`)**: Nginx aggregator phục vụ nhiều web tĩnh theo path (`portfolio.xuandai.space/<app>/`), gồm **`bga/`** và **`film_dash/`** (kèm proxy `/api/` tới `film-dash-api`), và dự kiến bổ sung `family-finance/`.
2. **Server `imap` (`imap-web`, `127.0.0.1:8767 -> :80` + `imap-api`)**: Cụm Docker riêng cho **iMap** (`imap.xuandai.space`), lưu mã nguồn tại [`imap/`](imap/) (submodule trỏ tới repo `blue8284/iMap`), dùng `imap-api` (FastAPI) và schema `imap` trong shared PostgreSQL.

---

## Sơ đồ deploy web (Deployment Architecture)

```mermaid
flowchart LR
    CF["Browser / Cloudflare Tunnel"] -->|"portfolio.xuandai.space\n(127.0.0.1:8766 -> :80)"| Portfolio["Server 1: portfolio-web-1\n(nginx:alpine)"]
    CF -->|"imap.xuandai.space\n(127.0.0.1:8767 -> :80)"| IMapWeb["Server 2: imap-web\n(nginx:alpine)"]

    Portfolio -->|"/bga/"| BGA["bga/\nStatic HTML + Vanilla JS"]
    Portfolio -->|"/film_dash/"| FilmDash["film_dash/\nStatic HTML + Vanilla JS"]
    Portfolio -->|"/api/ & /film_dash/api/"| FilmAPI["film-dash-api:8000\n(FastAPI)"]
    Portfolio -.->|"/family-finance/ (planned)"| FamilyFin["family-finance/\nDashboard chi tiêu gia đình"]

    BGA -.->|"Client CSV fetch"| GSheets["Google Sheets"]
    FilmDash -.->|"Static snapshots"| FilmJSON["film_dash/data/*.json"]

    IMapWeb -->|"/ (static)"| IMapStatic["imap/public/\nHTML + Vanilla JS + Leaflet"]
    IMapWeb -->|"/api/"| IMapAPI["imap-api:8000\n(FastAPI)"]

    FilmAPI -->|"postgres_internal\npostgres:5432"| PG[("Shared PostgreSQL\nDB: main")]
    IMapAPI -->|"postgres_internal\npostgres:5432 (schema: imap)"| PG
```

### Nguyên lý thiết kế chung
- **Tách 2 server theo phạm vi app**:
  - `portfolio/` là **Single Nginx Aggregator** cho các web dùng chung domain `portfolio.xuandai.space` (`bga`, `film_dash`, tương lai `family-finance`), mount thư mục con `:ro`.
  - `imap/` chạy **stack Docker riêng** (`imap-web` + `imap-api`) vì có hệ thống đăng nhập cookie session, tuyến đường `/api/` riêng và domain riêng (`imap.xuandai.space`).
- **No build step / No framework ở frontend**: HTML, CSS và Vanilla JS thuần (Leaflet / Chart.js đóng gói cục bộ hoặc CDN).
- **Quản lý Git thống nhất**:
  - Repo chính [`blue8284/iWeb`](https://github.com/blue8284/iWeb) quản lý `portfolio/`, `bga/`, `film_dash/`, `family-finance/`, `hen-san-sai-gon/` và tài liệu gốc.
  - Thư mục [`imap/`](imap/) là git submodule trỏ tới repo [`blue8284/iMap`](https://github.com/blue8284/iMap) (tránh trùng lặp/double-track với thư mục ngoài).
- **Tách bạch tầng dữ liệu theo nhu cầu từng app**:
  - `bga/` hoàn toàn **serverless/static**: dữ liệu nằm trên Google Sheets, trình duyệt tự tải 4 sheet CSV song song và join theo mô hình *Snowflake-lite* trong JS.
  - `film_dash/` kết hợp **hybrid**: vừa đọc snapshot JSON tĩnh (`data/*.json`) cho kho phim / watchlist / nền tảng xem, vừa gọi **FastAPI backend** (`film-dash-api`) qua Nginx `/api/` để truy vấn PostgreSQL.
  - `imap/` dùng **FastAPI + PostgreSQL (`imap` schema)** toàn phần qua `imap-api`.
  - `hen-san-sai-gon/` là mã nguồn Cloudflare Worker + D1 (bản đồ sân cầu lông TP.HCM), không deploy trong 2 server Docker trên VPS.

---

## Cấu trúc thư mục

```text
webs/
├── README.md                  # Tài liệu kiến trúc tổng thể & sơ đồ deploy
├── .gitmodules                # Submodule imap -> git@github.com:blue8284/iMap.git
│
├── portfolio/                 # Server 1: Nginx aggregator & Docker Compose
│   ├── docker-compose.yml     # Service portfolio-web-1 (127.0.0.1:8766 -> 80)
│   ├── nginx.conf             # Path routing (/bga/, /film_dash/) & proxy (/api/)
│   └── readme.txt             # Ghi chú vận hành nhanh
│
├── bga/                       # Board Game Arena — Dashboard nhóm 4 người chơi
│   ├── index.html             # Layout chính & thứ tự load script
│   ├── style.css              # Design system & layout dashboard
│   ├── player-profile.css     # Style cho modal hồ sơ người chơi
│   ├── utils.js               # Theme config, date preset helpers (TM/LM/3M/All)
│   ├── data.js                # Fetch Google Sheets CSV, parse & join fact/dim/agg
│   ├── filters.js             # Filter drawer (game, retired toggle, player, date, wins-only)
│   ├── arena.js               # Tab Arena: Bento grid, streak theo (player, game), daily chart
│   ├── rivalries.js            # Tab Rivalries: thống kê đối đầu head-to-head
│   ├── metagame.js            # Tab Metagame: win rate, high/low score, streaks theo game
│   ├── attributes.js          # Tab Analysis: radar chart phân tích thuộc tính game/người chơi
│   ├── auth.js                # Xác thực nhẹ bằng login_spell (sessionStorage)
│   ├── main.js                # App controller khởi tạo và kết nối các module
│   ├── modules/               # Thư mục module tách riêng (hiện index.html dùng player-profile.js ở đây)
│   ├── styles/                # Bản CSS phụ trợ (player-profile.css)
│   ├── tests/                 # Unit tests (Node.js built-in test runner)
│   ├── docs/                  # Spec & implementation plans (superpowers/)
│   ├── CONTEXT.md             # Tài liệu schema Google Sheets & file map
│   ├── VISION.md              # Lộ trình 3 phase của BGA dashboard
│   ├── WORKING.md             # Hướng dẫn làm việc theo từng file
│   └── readme.txt             # Ghi chú triển khai
│
├── film_dash/                 # Film Dashboard (V4) — Thư viện phim cá nhân ("Night Cinema")
│   ├── index.html             # App shell: sidebar, stats subtabs, browse, watchlist, PiP & modal
│   ├── css/style.css          # Theme Night Cinema (Netflix red #e50914 + IMDb gold #f5c518)
│   ├── js/
│   │   ├── data.js            # Load data/*.json (films, watchlist, stats) & helper lookup
│   │   ├── data.v2.js         # Phiên bản cũ giữ lại tham khảo
│   │   ├── main.js            # Điều phối sidebar, view switching, theme toggle
│   │   ├── stats.js           # 6 subtab thống kê (gọi FastAPI /api/* + stats.json)
│   │   ├── browse.js          # Kho phim: tìm kiếm, lọc genre/năm/rating/resolution, grid & list
│   │   ├── watchlist.js       # Watchlist theo phim & theo diễn viên/đạo diễn
│   │   ├── film-detail.js     # Chi tiết phim, cast chips, link Fshare (active/dead versions)
│   │   └── player.js          # Floating YouTube Trailer Player (PiP kéo thả, thu nhỏ)
│   ├── data/
│   │   ├── films.json         # Dữ liệu phim export từ PostgreSQL
│   │   ├── watchlist.json     # Danh sách watchlist
│   │   └── stats.json         # Thống kê tĩnh (Where to Watch, Distribution, fallback)
│   ├── docs/                  # Design specs & plans qua các phiên bản (V2 -> V4)
│   └── readme.txt             # Ghi chú kiến trúc API, DB sync & changelog
│
├── imap/                      # Server 2: iMap v2 (submodule blue8284/iMap)
│   ├── docker-compose.yml     # Stack imap-web (127.0.0.1:8767 -> 80) + imap-api
│   ├── nginx/default.conf     # Static + proxy /api/ -> imap-api:8000
│   ├── api/                   # FastAPI backend, migrations & pytest suite
│   ├── public/                # Frontend HTML/CSS/JS + Leaflet
│   └── tests/                 # Node timeline unit tests
│
├── hen-san-sai-gon/           # Hẹn Sân Sài Gòn — Bản đồ sân cầu lông TP.HCM (Cloudflare Worker + D1)
│   ├── public/                # Static frontend + CSV/GeoJSON sân cầu lông
│   ├── worker/                # Cloudflare Worker API
│   └── drizzle/               # D1 SQLite migrations
│
└── family-finance/            # Kế hoạch dashboard tài chính gia đình (PLAN.md)
```

---

## Chi tiết từng thành phần

### 1. [`portfolio/`](portfolio/) — Server 1: Nginx Aggregator (`127.0.0.1:8766`)
- **Container**: `portfolio-web-1` (`nginx:alpine`), expose nội bộ `127.0.0.1:8766:80` để Cloudflare Tunnel trỏ vào `portfolio.xuandai.space`.
- **Routing trong [`portfolio/nginx.conf`](portfolio/nginx.conf)**:
  - `/bga/` → `../bga/`
  - `/film_dash/` → `../film_dash/` (kèm `Cache-Control: no-cache` để trình duyệt/CDN luôn revalidate file JS/CSS mới)
  - `/film_dash/api/` và `/api/` → `proxy_pass http://film-dash-api:8000/api/`
  - `/` → `404` (chỉ phục vụ các route đã khai báo)

### 2. [`imap/`](imap/) — Server 2: iMap v2 (`127.0.0.1:8767`)
- **Container**: `imap-web` (`nginx:alpine`, `127.0.0.1:8767:80`) + `imap-api` (FastAPI `uvicorn` cổng `8000`), trỏ từ Cloudflare Tunnel `imap.xuandai.space`.
- **Database**: Kết nối shared PostgreSQL (`postgres:5432`, DB `main`, schema `imap`) qua external network `postgres_internal`.
- **Repo Git**: Submodule trỏ tới [`blue8284/iMap`](https://github.com/blue8284/iMap). Khi cập nhật code iMap, commit & push trong `webs/imap/`, sau đó cập nhật con trỏ submodule ở `webs/`.

### 3. [`bga/`](bga/) — Board Game Arena Dashboard
Dashboard theo dõi thành tích chơi board game của nhóm người chơi, hoạt động hoàn toàn phía client.

- **Mô hình dữ liệu (*Snowflake-lite*)**: [`bga/data.js`](bga/data.js) fetch song song 4 sheet từ Google Sheets (xuất CSV, fallback qua CORS proxy khi cần):
  - `fact_play`: từng lượt chơi (`end date`, `game name`, `name`, `score`, `is win`).
  - `dim_user`: thông tin hiển thị người chơi (`username`, `display_name`, `fav_color`, `login_spell`).
  - `dim_game`: metadata game (`game_display`, `game_alias` phân tách bằng `|`, thời lượng, độ phức tạp/chiến thuật/may mắn/tương tác, tự tính `is_active_15`).
  - `agg_player_game`: bảng tổng hợp sẵn theo cặp `(game, username)`.
- **Các view chính**:
  - **Arena** ([`bga/arena.js`](bga/arena.js)): Bento command grid hiển thị phong độ gần đây, streak theo từng cặp `(player, game)` kèm badge tên game, quick period presets (`TM` - This Month, `LM` - Last Month, `3M`, `All`) và biểu đồ xu hướng.
  - **Rivalries** ([`bga/rivalries.js`](bga/rivalries.js)): Ma trận và biểu đồ đối đầu trực tiếp giữa các người chơi.
  - **Metagame** ([`bga/metagame.js`](bga/metagame.js)): So sánh chỉ số chuyên sâu theo game (`win_rate`, `wins`, `lasts`, `score_max`, `score_min`, `streak_win_best`, `streak_loss_best`).
  - **Analysis** ([`bga/attributes.js`](bga/attributes.js)): Radar chart đánh giá điểm mạnh người chơi theo thuộc tính của từng game.
  - **Player Profile** ([`bga/modules/player-profile.js`](bga/modules/player-profile.js)): Modal chi tiết khi bấm vào tên/avatar người chơi.
- **Lưu ý cấu trúc file trong `bga/`**: [`bga/index.html`](bga/index.html) hiện load các file JS nằm trực tiếp ở thư mục gốc `bga/` (`utils.js`, `data.js`, `filters.js`, `arena.js`, `rivalries.js`, `attributes.js`, `metagame.js`, `main.js`) và chỉ lấy `player-profile.js` từ `bga/modules/`. Các file còn lại trong `bga/modules/` (`arena.js`, `rivalries.js`, `metagame.js`, `metagame.js.backup`) là các bản tách module trước đó/tham khảo.
- **Kiểm thử**: Có unit test cho date preset & streak logic tại [`bga/tests/presets-and-streaks.test.js`](bga/tests/presets-and-streaks.test.js).

### 4. [`film_dash/`](film_dash/) — Personal Film Library Dashboard (V4)
Dashboard quản lý và khám phá kho phim cá nhân (tích hợp link tải Fshare), thiết kế theo giao diện *Night Cinema* (tông tối, đỏ Netflix + vàng IMDb, font `DM Serif Display`).

- **Các module giao diện**:
  - **Thống kê (`StatsModule` — [`film_dash/js/stats.js`](film_dash/js/stats.js))**: Gồm 6 subtab:
    1. *New Arrivals* (`GET /api/new-arrivals`): Biểu đồ waterfall phim mới & phim bị xóa theo ngày (`7d`/`30d`/`90d`), click cột để lọc danh sách theo ngày.
    2. *Top Downloads* (`GET /api/top-downloads`): Biểu đồ theo năm và thể loại, click lọc chéo danh sách phim tải nhiều.
    3. *Top Rated* (`GET /api/top-rated`): Scatter plot (năm vs điểm IMDb, màu theo genre) kèm dải poster cuộn ngang.
    4. *Top Cast* (`GET /api/people`): Thống kê diễn viên/đạo diễn nổi bật và filmography.
    5. *Where to Watch* & *Distribution*: Đọc từ [`film_dash/data/stats.json`](film_dash/data/stats.json).
  - **Kho phim (`BrowseModule` — [`film_dash/js/browse.js`](film_dash/js/browse.js))**: Lọc theo tên, thể loại, khoảng năm, rating tối thiểu, độ phân giải (`4K`/`1080p`/`720p`), diễn viên/đạo diễn; hỗ trợ chế độ Grid và List.
  - **Watchlist (`WatchlistModule` — [`film_dash/js/watchlist.js`](film_dash/js/watchlist.js))**: Theo dõi danh sách phim và nhân vật quan tâm từ [`film_dash/data/watchlist.json`](film_dash/data/watchlist.json).
  - **Chi tiết phim & Trailer PiP**: [`film_dash/js/film-detail.js`](film_dash/js/film-detail.js) hiển thị poster, plot, cast, danh sách phiên bản file Fshare (phân biệt bản còn sống và bản dead) qua API `GET /api/film/{imdb_id}` hoặc dữ liệu local; [`film_dash/js/player.js`](film_dash/js/player.js) phát trailer YouTube dạng cửa sổ nổi PiP.
- **Backend đi kèm (ngoài repo này)**: FastAPI container `film-dash-api` (`~/docker/film_dash_api/`) kết nối PostgreSQL, được reverse proxy thông qua [`portfolio/nginx.conf`](portfolio/nginx.conf).

---

## Chạy và kiểm tra nhanh

**Server 1 (`portfolio` — `bga` + `film_dash`):**
```bash
cd portfolio
docker compose up -d
```

**Server 2 (`imap`):**
```bash
cd imap
docker compose up -d --build
```

**Kiểm thử nhanh:**
```bash
node --test bga/tests/presets-and-streaks.test.js
node --test imap/tests/timeline.test.mjs
docker exec imap-api pytest -q /app/tests/test_ux_redesign.py /app/tests/test_auth_and_places.py
```

> **Lưu ý khi chỉnh sửa**:
> - Các file tĩnh của `bga/` và `film_dash/` được mount trực tiếp vào `portfolio-web-1`; riêng `film_dash/` sử dụng query param `?nocache=...` trong [`film_dash/index.html`](film_dash/index.html) để ép trình duyệt tải bản CSS/JS mới khi cần.
> - Tài liệu thiết kế chi tiết theo từng giai đoạn phát triển nằm trong [`bga/docs/`](bga/docs/) và [`film_dash/docs/`](film_dash/docs/).
