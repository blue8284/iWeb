# Arena Streaks & Month Presets (TM / LM) — Design Spec

**Date:** 2026-11-25
**Target App:** Board Game Arena Dashboard (`/home/ubuntu/docker/webs/bga`, static vanilla JS/CSS/HTML)
**Approach:** Bento Command Grid integrated into the Arena first tab, styled with Baoyu-inspired Bento Grid + Editorial Tactile aesthetics.

---

## 1. Goals & Scope

1. **Replace meaningless `30D` default date preset** with calendar-month presets: **`TM` (This Month, default)**, **`LM` (Last Month)**, **`3M` (Last 3 Calendar Months)**, and **`All`**.
2. **Add quick date preset switching directly on the Arena tab** (two-way synced with the Filter Drawer `#filtersPanel` and `reset()`).
3. **Compute & present 3 player streak types directly on Arena**:
   - **Win Streak (Chuỗi thắng)**: consecutive games won (`is win === '1'`).
   - **Not-Win Streak (Chuỗi thua / không về nhất)**: consecutive games not won (`is win !== '1'`).
   - **Last-Place Streak (Chuỗi chót)**: consecutive multiplayer games finished in last place (`tableSize >= 2` and last rank / `is fallen === '1'` and `is win !== '1'`).
4. **Dual streak perspective**:
   - **Current Streak**: computed across chronological play history up to each player's latest played match (respecting Game / Retired filters, not artificially broken on month boundaries).
   - **Period Best (Kỷ lục trong kỳ)**: longest streak achieved within the active date range (`TM` / `LM` / `3M` / `All`).
5. **Handle 2-, 3-, and 4-player games (and solo games) accurately**:
   - A player's streak only processes tables that player actually participated in; missing a 2- or 3-player table neither extends nor breaks their streak.
   - Solo tables (`tableSize < 2`) are excluded from last-place calculations (because `fact_play` marks solo rows with both `is win = 1` and `is fallen = 1`).
6. **Elevate Arena UI with Baoyu-inspired Bento Grid + Editorial Tactile design**:
   - Asymmetric Bento Highlight Row (Streak Spotlight 2-col + Live Pulse 1-col).
   - Upgraded 4-player Bento cards with crisp borders, tabular monospace metrics, inline 3-streak bars, and 5-match Recent Form dots (`W` / `2-3` / `L`).
   - Custom inline SVG badges styled via CSS custom properties for clean Dark & Light mode support.

---

## 2. Date Range Presets (`TM | LM | 3M | All`)

### Preset Definitions (Local Calendar Dates via `toLocalISODate`)
Given `today = new Date()`:
- **`TM` (Default)**:
  - `dateFrom`: `YYYY-MM-01` of `today`'s month (`new Date(y, m, 1)`)
  - `dateTo`: `toLocalISODate(today)`
- **`LM`**:
  - `dateFrom`: first day of previous month (`new Date(y, m - 1, 1)`)
  - `dateTo`: last day of previous month (`new Date(y, m, 0)`) — handles January -> previous December automatically.
- **`3M`**:
  - `dateFrom`: first day of `m - 2` (`new Date(y, m - 2, 1)`) — covers current month + 2 previous calendar months.
  - `dateTo`: `toLocalISODate(today)`
- **`All`**:
  - `dateFrom`: `''`
  - `dateTo`: `toLocalISODate(today)` (or `''` so future/all dates are unbounded cleanly). Using `''` for both `dateFrom` and `dateTo` avoids clipping any same-day timezone edge.

### UI & State Synchronization
- **Filter Drawer (`index.html`, `filters.js`)**:
  - Replace `.date-presets` buttons (`7D`, `30D`, `90D`, `All`) with `TM` (active), `LM`, `3M`, `All`.
  - Default `filtersModule.state.datePreset = 'TM'`.
  - `filtersModule.reset()` restores `TM`.
  - Active preset displays a subtle active badge/label in the Arena top control bar (`YYYY-MM-DD → YYYY-MM-DD` or formatted `01/11 – 25/11/2026`).
- **Arena Quick Switcher**:
  - Rendered right inside the Arena header / control bar (`#arenaDateQuickBar`) with buttons `TM`, `LM`, `3M`, `All` + human-readable active date span.
  - Clicking a quick preset calls `filtersModule.setDatePreset(range)` which updates both the Arena bar, Filter Drawer buttons, `#dateFrom`/`#dateTo` inputs, and triggers `onFiltersChanged()`.
  - Manually editing `#dateFrom` / `#dateTo` sets `datePreset = 'custom'` and clears active state from both preset button groups.

---

## 3. Data Enrichment & Streak Engine (`data.js` + `arena.js`)

### 3.1 Table-Level Enrichment in `data.js`
During `buildJoinedModel(factData)` (and in `generateMockData()` for local fallback):
1. Group rows by `table id`.
2. For each table, determine `tableSize = rows.length` and `maxRank`:
   - Parse integer `rank` when numeric; fallback to descending `score` ranking if `rank` is missing.
3. Attach derived normalized booleans to each row:
   - `table_size`: number of players at that table.
   - `is_win_bool`: `row['is win'] === '1'`.
   - `is_last_bool`: `tableSize >= 2 && !is_win_bool && (row['is fallen'] === '1' || parsedRank === maxRank)`.
   - `sort_key`: timestamp from `row['end date time']` (normalized `"YYYY-MM-DD HH:MM"` -> epoch ms, falling back to `row['end date']`) with `Number(row['table id']) || 0` as deterministic tie-breaker.
4. Also fix `generateMockData()` to include variable 2–4 player tables and accurate `rank` / `is fallen` values so offline mock testing exercises 2/3/4-player streak logic.

### 3.2 Streak Calculation Function
A pure helper `computePlayerStreaks(allHistoryRows, periodRows, options)` (on `dataModule` or `arenaModule`, reusable by other modules):
- **Filter consistency**:
  - `allHistoryRows` comes from `dataModule.getFilteredData({ ...filters, dateFrom: '', dateTo: '', winsOnly: false })` — so game selection, retired-games toggle, and player selection still apply, while date bounds and `winsOnly` do NOT distort actual match chronology!
  - `periodRows` comes from `dataModule.getFilteredData({ ...filters, winsOnly: false })` (or respecting `winsOnly` only for win-count display if needed — note: if `winsOnly` is checked, streak calculation should clearly handle or reflect filtered matches; keeping `winsOnly: false` for accurate loss/last-place streaks or noting when `winsOnly` is active avoids broken math, while standard `arenaStats` win count respects `filters`). Specifically: if `filters.winsOnly` is `true`, non-wins are filtered out of `data`, so computing streaks on `{ ...filters, winsOnly: false }` guarantees Win / Not-Win / Last-Place streaks remain truthful even if someone explores `winsOnly`, OR we keep `periodRows` matching `filters` when `winsOnly` is off (the 99% case). Using `{ ...filters, winsOnly: false }` for streak truth is unambiguous and prevents fake infinite win streaks when `winsOnly` is toggled.
- **Per-player chronological scan**:
  - Group rows by `username` (`row.name`), sort ascending by `sort_key`.
  - Track 3 running counters across a sequence:
    - `curWin`: increments on `is_win_bool`, else resets to `0`.
    - `curNotWin`: increments on `!is_win_bool`, else resets to `0`.
    - `curLast`: increments on `is_last_bool`, else resets to `0` (note: solo tables have `is_last_bool === false`, so solo play resets `curLast` to `0` because the player did not finish last in a multiplayer game).
  - **Current Streaks** = final `curWin`, `curNotWin`, `curLast` at the end of `allHistoryRows` for that player, plus `currentActiveType` (`'win' | 'not_win' | 'none'`) and `recentForm` (last 5 matches: `'W'`, `'L'` for last place, `'M'` for middle/non-win non-last, plus tooltip metadata: game name, date, rank/tableSize).
  - **Period Best Streaks** = max `curWin`, max `curNotWin`, max `curLast` observed across `periodRows` for that player (plus `bestGame` or date range if helpful, and `lastPlaces` count in period).

### 3.3 Edge Cases Covered
- **2-player game**: Rank 1 -> Win (`curWin++`, `curNotWin=0`, `curLast=0`). Rank 2 -> Not-Win & Last (`curWin=0`, `curNotWin++`, `curLast++`).
- **3-player game**: Rank 1 -> Win. Rank 2 -> Not-Win only (`curNotWin++`, `curLast=0`). Rank 3 -> Not-Win & Last (`curNotWin++`, `curLast++`).
- **Player absent from a 2–3 player table**: Table does not appear in that player's row list, so their streaks are untouched.
- **Ties in last place / `is fallen`**: `fact_play` already marks exact last finisher with `is fallen = 1`; checking `is_last_bool = tableSize >= 2 && !is_win_bool && (is_fallen || rank === maxRank)` matches live data 100%.
- **Empty period (e.g., start of month with 0 games in TM)**:
  - Period stats show clean empty state for period chart/cards, while **Current Streak** (from all-time history) can still be shown if games exist in history, or a clear CTA to switch to `LM` / `All` is offered! (Specifically, if `periodRows.length === 0`, show a helpful inline empty state with a 1-click "Xem tháng trước (LM)" button.)

---

## 4. Visual & Layout Design (Baoyu Bento Grid + Editorial Tactile)

### 4.1 Arena Page Structure (Top to Bottom)
1. **Arena Hero + Quick Period Bar**:
   - Keep the existing hero banner identity, refined with cleaner contrast and a crisp **Quick Date Switcher (`TM` | `LM` | `3M` | `All`)** + formatted date pill (e.g., `01 Nov – 25 Nov 2026`).
   - Hero live pills show: **Tables Played**, **Total Wins**, **2P / 3P / 4P Split** (e.g., `12G` · `4P×8 · 3P×4`).
2. **Bento Row 1 — Streak Spotlight & Live Pulse (`grid-template-columns: 2fr 1fr` on desktop, stacked on mobile)**:
   - **Left Cell (`Streak Spotlight`, 2fr)**:
     - Header: `STREAK RADAR` + subtle subtitle `"Chuỗi hiện tại · Kỷ lục trong kỳ"`.
     - Inside: 3 compact tactical sub-cards side-by-side:
       1. **Chuỗi Thắng (Hot Hand)**: Custom SVG flame/crown mark. Shows leader with highest *Current Win Streak* (or period best if all current = 0, clearly labeled `Đang chạy` vs `Kỷ lục kỳ`), value in `JetBrains Mono`, player color dot.
       2. **Khát Thắng (Not-Win Drought)**: Custom SVG hourglass/frost mark. Shows player with longest *Current Not-Win Streak* (and period max), value, player badge.
       3. **Chuỗi Chót (Anchor / Last-Place)**: Custom SVG anchor/weighted-die mark. Shows player with active *Current Last-Place Streak* (and period max), noting 2P/3P/4P fair rule.
   - **Right Cell (`Monthly Pulse`, 1fr)**:
     - Shows period MVP (highest win rate / wins in TM or LM), total sessions, and table-size mix bar (2P / 3P / 4P stacked visual bar).
3. **Bento Row 2 — Player Performance & Streak Cards (`grid-template-columns: repeat(auto-fit, minmax(260px, 1fr))`)**:
   - Each player card displays:
     - Top bar in `player.fav_color`, clickable player name (opens `playerProfileModule`), rank badge (`#1` crown if top).
     - **Primary KPI**: `Win Rate %` + `W / G` + `🥇 1st · 💀 Last` counts in period.
     - **Streak Trio Strip** (3 tactile pill cells inside the card):
       - `WIN`: Current (`3`) · Best (`5`)
       - `NOT-WIN`: Current (`0`) · Max (`4`)
       - `LAST`: Current (`0`) · Max (`2`)
       Active current streaks ≥ 2 get an accent glow/pill highlight!
     - **Recent 5 Matches (`FORM`)**: 5 small rounded squares/dots showing recent sequence (`W` green, `M` neutral, `L` coral/red) with native hover `title` showing game + date + rank/size (e.g. `Faraway · 25/11 · #1/4`).
4. **Row 3 — Daily Wins Trend Chart**:
   - Existing Chart.js line chart wrapped in a clean Bento card with title & legend.

### 4.2 Baoyu Design Tokens & SVG Craft
- All custom inline SVGs (flame/crown, frost/shield, anchor) use `currentColor` / CSS custom properties (`--color-success`, `--color-warning`, `--color-danger`, `--color-text-muted`) so they adapt seamlessly to both `data-theme="dark"` and light mode.
- Editorial Tactile refinement in `style.css`: crisp `1px solid` hairline dividers, subtle inner surfaces (`--color-surface-elevated` / `--color-card`), `font-variant-numeric: tabular-nums`, and responsive collapse (`2fr 1fr` -> `1fr` below `960px`, 3 spotlight sub-cards -> stack/scroll cleanly on mobile).

---

## 5. Files Modified / Added

- `index.html`: Update `.date-presets` buttons (`TM`, `LM`, `3M`, `All`), add `#arenaQuickControls` container in `#arenaModule`.
- `filters.js`: Implement `TM`, `LM`, `3M`, `All` date calculation, default `'TM'`, `setDatePreset(range)` method, sync with quick bar, update `reset()`.
- `data.js`: Enrich `buildJoinedModel` with `table_size`, `is_win_bool`, `is_last_bool`, `sort_key`; add `computePlayerStreaks(filters)` helper; improve `generateMockData()` for 2–4 player tables.
- `arena.js`: Render Bento Quick Bar, Streak Spotlight + Monthly Pulse Bento Row, upgraded Player Performance + Streak + Form cards, and Daily Wins Chart; add 1-click fallback to `LM` when `TM` has 0 games yet.
- `style.css`: Add Bento Grid, Streak Spotlight, Player Streak Trio, Recent Form Dots, and Quick Date Switcher styles (Dark + Light + Responsive).
- `main.js`: Ensure `heroSubtitle` / `heroLiveStats` reflect the active preset label (`This Month`, `Last Month`, etc.) and 2P/3P/4P breakdown.

---

## 6. Verification Plan

1. **Automated / CLI verification**:
   - Run a Node/Python verification script against real `fact_play` data (and unit test edge cases: 2-player, 3-player, 4-player, solo table, absent player, month boundary TM/LM, Jan->Dec LM rollover) to confirm streak counts and date boundaries are 100% accurate.
   - Check JS syntax of all modified `.js` files (`node --check` or similar).
2. **Browser / Live DOM verification**:
   - Serve `/home/ubuntu/docker/webs/bga` locally (or inspect running container) and verify in headless browser / curl + DOM check: default `TM` loads cleanly, switching `TM` <-> `LM` <-> `3M` <-> `All` updates both Arena & Filter Drawer, dark/light themes render cleanly with zero console errors.
