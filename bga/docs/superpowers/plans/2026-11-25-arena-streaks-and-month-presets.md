# Arena Streaks & Month Presets (TM / LM) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the `30D` default date filter with calendar-month presets (`TM` default, `LM`, `3M`, `All`) synced with a quick switcher on the Arena tab, and build an accurate 2/3/4-player-aware Streak Engine + Baoyu-inspired Bento Grid UI on Arena.

**Architecture:** Pure date-preset and streak-computation helpers live in `utils.js` and `data.js` with guarded CommonJS/browser exports so Node's built-in test runner (`node --test`) verifies every edge case before UI rendering. `filters.js` manages `TM`/`LM`/`3M`/`All` state and two-way synchronization between the Filter Drawer and Arena Quick Bar, while `arena.js` and `style.css` render the Baoyu Bento Grid + Editorial Tactile spotlight, player streak cards, and recent form dots.

**Tech Stack:** Static HTML5, CSS3 (custom properties, Bento CSS Grid, dark/light themes), Vanilla ES2020+ JavaScript, Chart.js 4.4.7, Node.js 20 built-in test runner (`node:test`).

## Global Constraints

- Static files, no build step, no npm dependencies, plain globals via `window.*` (plus guarded `module.exports` for Node unit tests).
- Script load order in `index.html` remains: `utils.js -> data.js -> filters.js -> modules/player-profile.js -> arena.js -> rivalries.js -> attributes.js -> metagame.js -> main.js`.
- Default date preset is `'TM'` (This Month: 1st of current month to today).
- Presets are `TM`, `LM`, `3M`, `All`.
- Solo tables (`table_size < 2`) never count toward last-place streaks (`is_last_bool === false`).
- Absent players in 2- or 3-player games do not have their streaks modified or broken by tables they did not join.
- Custom inline SVGs must use `currentColor` / CSS variables so both dark and light themes render cleanly.

---

### Task 1: Pure Date Preset Helper (`TM`, `LM`, `3M`, `All`) in `utils.js`

**Files:**
- Modify: `utils.js:120-130, 395-460`
- Test: `tests/presets-and-streaks.test.js` (create)

**Interfaces:**
- Produces: `computeDatePresetRange(preset, referenceDate)` returning `{ preset, dateFrom, dateTo, label, rangeText }` on `window.themeUtils` and CommonJS export.

- [ ] **Step 1: Write the failing test for `computeDatePresetRange`**

Create `/home/ubuntu/docker/webs/bga/tests/presets-and-streaks.test.js`:
```js
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../utils.js');

test('computeDatePresetRange handles TM, LM, 3M, All and Jan->Dec rollover', () => {
    const novRef = new Date(2026, 10, 25); // 2026-11-25
    const tm = utils.computeDatePresetRange('TM', novRef);
    assert.equal(tm.dateFrom, '2026-11-01');
    assert.equal(tm.dateTo, '2026-11-25');
    assert.equal(tm.label, 'This Month');

    const lm = utils.computeDatePresetRange('LM', novRef);
    assert.equal(lm.dateFrom, '2026-10-01');
    assert.equal(lm.dateTo, '2026-10-31');
    assert.equal(lm.label, 'Last Month');

    const threeM = utils.computeDatePresetRange('3M', novRef);
    assert.equal(threeM.dateFrom, '2026-09-01');
    assert.equal(threeM.dateTo, '2026-11-25');

    const all = utils.computeDatePresetRange('all', novRef);
    assert.equal(all.dateFrom, '');
    assert.equal(all.dateTo, '');

    // January -> December rollover for LM and 3M
    const janRef = new Date(2026, 0, 15); // 2026-01-15
    const janLm = utils.computeDatePresetRange('LM', janRef);
    assert.equal(janLm.dateFrom, '2025-12-01');
    assert.equal(janLm.dateTo, '2025-12-31');

    const jan3M = utils.computeDatePresetRange('3M', janRef);
    assert.equal(jan3M.dateFrom, '2025-11-01');
    assert.equal(jan3M.dateTo, '2026-01-15');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test /home/ubuntu/docker/webs/bga/tests/presets-and-streaks.test.js`
Expected: FAIL (`computeDatePresetRange is not a function` or `document is not defined`).

- [ ] **Step 3: Implement `computeDatePresetRange` and guard browser globals in `utils.js`**

In `utils.js`:
1. Guard `document.addEventListener('DOMContentLoaded', ...)` with `if (typeof document !== 'undefined')`.
2. Add `computeDatePresetRange(preset = 'TM', referenceDate = new Date())`:
```js
function formatShortDateLabel(isoDate) {
    if (!isoDate) return '';
    const [y, m, d] = isoDate.split('-');
    return `${d}/${m}`;
}

function computeDatePresetRange(preset = 'TM', referenceDate = new Date()) {
    const ref = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
    const y = ref.getFullYear();
    const m = ref.getMonth();
    const key = String(preset || 'TM').toUpperCase();

    if (key === 'ALL') {
        return {
            preset: 'all',
            dateFrom: '',
            dateTo: '',
            label: 'All Time',
            rangeText: 'Toàn bộ lịch sử'
        };
    }

    if (key === 'LM') {
        const from = new Date(y, m - 1, 1);
        const to = new Date(y, m, 0);
        const dateFrom = toLocalISODate(from);
        const dateTo = toLocalISODate(to);
        return {
            preset: 'LM',
            dateFrom,
            dateTo,
            label: 'Last Month',
            rangeText: `${formatShortDateLabel(dateFrom)} – ${formatShortDateLabel(dateTo)}/${to.getFullYear()}`
        };
    }

    if (key === '3M') {
        const from = new Date(y, m - 2, 1);
        const dateFrom = toLocalISODate(from);
        const dateTo = toLocalISODate(ref);
        return {
            preset: '3M',
            dateFrom,
            dateTo,
            label: 'Last 3 Months',
            rangeText: `${formatShortDateLabel(dateFrom)} – ${formatShortDateLabel(dateTo)}/${ref.getFullYear()}`
        };
    }

    // Default: TM (This Month)
    const from = new Date(y, m, 1);
    const dateFrom = toLocalISODate(from);
    const dateTo = toLocalISODate(ref);
    return {
        preset: 'TM',
        dateFrom,
        dateTo,
        label: 'This Month',
        rangeText: `${formatShortDateLabel(dateFrom)} – ${formatShortDateLabel(dateTo)}/${ref.getFullYear()}`
    };
}
```
3. Guard `window.theme` / `window.themeUtils` and export `computeDatePresetRange`, `formatShortDateLabel` on `window.themeUtils` and `module.exports`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test /home/ubuntu/docker/webs/bga/tests/presets-and-streaks.test.js`
Expected: PASS.

---

### Task 2: Table Enrichment & 2/3/4-Player Streak Engine in `data.js`

**Files:**
- Modify: `data.js:101-165, 203-290, 365-384`
- Test: `tests/presets-and-streaks.test.js`

**Interfaces:**
- Consumes: `fact_play` rows in `buildJoinedModel` / `generateMockData`.
- Produces:
  - Enriched row fields: `table_size`, `is_win_bool`, `is_last_bool`, `sort_key`, `table_id_num`.
  - `dataModule.enrichTableRows(rows)`
  - `dataModule.computePlayerStreaks(allHistoryRows, periodRows, playerCatalog)` returning `{ players, spotlight, summary }`.

- [ ] **Step 1: Add failing tests for `enrichTableRows` and `computePlayerStreaks`**

Append tests to `/home/ubuntu/docker/webs/bga/tests/presets-and-streaks.test.js` covering:
- Solo game (`table id: '1'`, 1 row, `is win: '1'`, `is fallen: '1'`) -> `is_last_bool === false`, resets `curLast` to `0`.
- 2-player game (`Point Salad`, `A` rank 1, `B` rank 2 `is fallen: '1'`) -> `B` gets `is_last_bool === true`, `curNotWin++`, `curLast++`; absent players `C` and `D` keep their prior streaks untouched!
- 3-player game (`YRO`, `A` rank 1, `C` rank 2, `B` rank 3 `is fallen: '1'`) -> `C` gets `curNotWin++` and `curLast = 0`; `B` gets `curNotWin++` and `curLast++`.
- Cross-month boundary: `A` won 2 games at end of LM + 1 game at start of TM -> `current.win === 3`, `periodBest.win === 1` when `periodRows` is TM only.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test /home/ubuntu/docker/webs/bga/tests/presets-and-streaks.test.js`
Expected: FAIL (`enrichTableRows` / `computePlayerStreaks` undefined).

- [ ] **Step 3: Implement `enrichTableRows`, `computePlayerStreaks`, and mock-data fix in `data.js`**

In `data.js`:
1. Add `parsePlayTimestamp(row)` parsing `row['end date time']` (`YYYY-MM-DD HH:MM`) -> epoch ms, falling back to `this.parseDate(row['end date']).getTime()`.
2. Add `enrichTableRows(rows)`: groups by `table id` (or unique fallback key if missing), computes `table_size`, `maxRank` (from numeric `rank` or score order), `is_win_bool`, `is_last_bool = tableSize >= 2 && !isWin && (isFallen || rank === maxRank)`, `sort_key`, `table_id_num`. Call it at the end of `buildJoinedModel` and `generateMockData`.
3. Update `generateMockData()` so mock tables vary between 2, 3, and 4 players and set `is fallen = (index === playersAtTable.length - 1) ? '1' : '0'`.
4. Implement `computePlayerStreaks(allHistoryRows, periodRows, playerCatalog = [])`:
   - Sorts each player's rows by `(a.sort_key - b.sort_key) || (a.table_id_num - b.table_id_num)`.
   - Scans `allHistoryRows` for `current` (`win`, `notWin`, `last`), `allTimeBest`, and `recentForm` (last 5 matches).
   - Scans `periodRows` for `period` (`games`, `wins`, `lasts`, `winRate`, `avgScore`, `bestWin`, `bestNotWin`, `bestLast`).
   - Builds `spotlight` (`win`, `notWin`, `last`), selecting the leader by highest active `current` streak (falling back to highest `period` best when all `current` values are 0), and keeping `recordHolder` for the period max.
   - Builds `summary`: `totalTables`, `totalWins`, `sizeMix` (`p2`, `p3`, `p4`, `other`, `solo`) counted per unique `table id` in `periodRows`.
5. Guard `window.dataModule` and add `if (typeof module !== 'undefined' && module.exports) module.exports = dataModule;`.

- [ ] **Step 4: Run tests to verify all pass**

Run: `node --test /home/ubuntu/docker/webs/bga/tests/presets-and-streaks.test.js`
Expected: All tests PASS.

---

### Task 3: Month Presets (`TM | LM | 3M | All`) & Quick Bar Sync in `index.html` & `filters.js`

**Files:**
- Modify: `index.html:83-96, 128-149`
- Modify: `filters.js:25-175, 195-205, 338-392`

**Interfaces:**
- Consumes: `computeDatePresetRange` from `utils.js`.
- Produces: `filtersModule.setDatePreset(range)` method, `filtersModule.getPresetMeta()` returning active preset info, and `#arenaQuickControls` mount point in `index.html`.

- [ ] **Step 1: Update `index.html` date preset buttons and add `#arenaQuickControls`**

In `index.html`:
- Replace `.date-presets` buttons with:
  ```html
  <div class="date-presets">
      <button class="preset-btn active" data-range="TM">TM</button>
      <button class="preset-btn" data-range="LM">LM</button>
      <button class="preset-btn" data-range="3M">3M</button>
      <button class="preset-btn" data-range="all">All</button>
  </div>
  ```
- Inside `#arenaModule`, right below `.arena-hero-banner` (or inside `#arenaQuickControls`), add:
  ```html
  <div class="arena-quick-bar" id="arenaQuickControls" aria-label="Quick period selector"></div>
  ```

- [ ] **Step 2: Update `filters.js` for `TM` default, `setDatePreset`, and `reset()`**

In `filters.js`:
- Change `state.datePreset` default from `'30'` to `'TM'`.
- Update `applyDatePreset(range)` to use `computeDatePresetRange(range)` and populate `dateFrom` / `dateTo`.
- Add `setDatePreset(range)` so both the drawer buttons and Arena quick bar update `.preset-btn` active classes, apply dates, and trigger `onFiltersChanged()`.
- Add `getPresetMeta()` returning `{ preset: this.state.datePreset, dateFrom: this.state.dateFrom, dateTo: this.state.dateTo, ... }` using `computeDatePresetRange` (or custom range text when `'custom'`).
- Update `populateOptions()` and `reset()` to apply `'TM'`.
- Update `setDateRangeEnabled(enabled)` to also dim/disable `.preset-btn` buttons cleanly when switching to all-time tabs (`metagameModule`, `attributesModule`).

- [ ] **Step 3: Syntax check `filters.js`**

Run: `node --check /home/ubuntu/docker/webs/bga/filters.js`
Expected: Exit code 0.

---

### Task 4: Baoyu Bento Grid UI & Streak Visualization in `arena.js`, `main.js`, and `style.css`

**Files:**
- Modify: `arena.js:1-354`
- Modify: `main.js:175-235`
- Modify: `style.css:855-1085, 1315-1378`

**Interfaces:**
- Consumes: `dataModule.computePlayerStreaks(allHistoryRows, periodRows, allPlayers)`, `filtersModule.getFilters()`, `filtersModule.setDatePreset(range)`, `filtersModule.getPresetMeta()`.
- Produces:
  - Quick Period Bar (`TM | LM | 3M | All` + formatted date pill) inside `#arenaQuickControls`.
  - Bento Row 1 (`Streak Spotlight` 2fr + `Monthly Pulse` 1fr).
  - Bento Row 2 (`Player Performance & Streak Matrix` with 3-streak trio + 5-match Recent Form dots).
  - Updated `heroLiveStats` showing Tables, Wins, and 2P/3P/4P mix in `main.js`.

- [ ] **Step 1: Upgrade `main.js` `updateHeroStats` with preset label & table-size mix**

In `main.js`:
- Read `filtersModule.getPresetMeta()` so `heroSubtitle` shows `"This Month · 🔥 <Player> leads with <N> wins"` (or `"Last Month · ..."`).
- Compute unique tables by `table id` and display pills: `Tables`, `Wins`, and `2P/3P/4P` mix (or `Players` if single).

- [ ] **Step 2: Implement Baoyu Bento Grid + Streak UI in `arena.js`**

In `arena.js`:
- Add `renderQuickControls()` rendering `TM`, `LM`, `3M`, `All` quick pills and active date range badge into `#arenaQuickControls`, bound to `filtersModule.setDatePreset(range)`.
- Compute `allHistoryRows = dataModule.getFilteredData({ ...filters, dateFrom: '', dateTo: '', winsOnly: false })` and `periodStreakRows = dataModule.getFilteredData({ ...filters, winsOnly: false })`.
- Call `dataModule.computePlayerStreaks(allHistoryRows, periodStreakRows, dataModule.getUniquePlayers())`.
- Render **Bento Row 1** (`.arena-bento-row`):
  - **Streak Spotlight** (`.bento-spotlight`): 3 cards (`Win Streak`, `Not-Win Streak`, `Last-Place Streak`) with custom inline SVG emblems (flame crown, frost shield, anchor), showing `Current` streak (or `Period Best` fallback) + period record line.
  - **Monthly Pulse** (`.bento-pulse`): Period MVP + Table-size distribution bar (2P / 3P / 4P counts & proportions).
- Render **Bento Row 2** (`.player-bento-grid`):
  - Cards sorted by period `winRate` (then `wins`, then `games`), clickable player name opening `playerProfileModule.open(username)`.
  - Each card contains: Header (color dot, name, `#1` crown if top), KPI row (`Win Rate %`, `W / G`, `Lasts`), **3-Streak Strip** (`Thắng`, `K.Thắng`, `Chót` showing `Hiện tại` and `Kỷ lục kỳ`, highlighting active streaks `>= 2`), and **5-match Recent Form** dots (`W` / `M` / `L` with hover tooltips showing game, date, rank/table size).
- When `periodRows.length === 0`, render a clean empty state with a 1-click button to switch to `LM` or `All` (while still showing `Streak Spotlight` from history if `allHistoryRows.length > 0`!).
- Keep `renderChart(data)` cleanly titled (`📈 Daily Wins Trend`).

- [ ] **Step 3: Add Baoyu Bento + Editorial Tactile CSS in `style.css`**

In `style.css`:
- Add styles for `.arena-quick-bar`, `.quick-preset-pill`, `.quick-range-badge`.
- Add `.arena-bento-row` (`grid-template-columns: 2fr 1fr`, responsive single-column under `960px`).
- Add `.bento-panel`, `.spotlight-grid` (3 columns), `.spotlight-card` (with semantic `--streak-win`, `--streak-notwin`, `--streak-last` accents), `.pulse-mix-bar`.
- Add `.player-bento-grid`, `.player-bento-card`, `.streak-trio`, `.streak-pill` (with `.is-hot`, `.is-cold`, `.is-danger` active glow), `.form-strip`, `.form-dot` (`W`, `M`, `L`).
- Ensure light mode and dark mode (`[data-theme="dark"]`) both have crisp contrast and subtle borders.

- [ ] **Step 4: Syntax check all modified JS files**

Run: `node --check /home/ubuntu/docker/webs/bga/utils.js /home/ubuntu/docker/webs/bga/data.js /home/ubuntu/docker/webs/bga/filters.js /home/ubuntu/docker/webs/bga/arena.js /home/ubuntu/docker/webs/bga/main.js`
Expected: Exit code 0.

---

### Task 5: End-to-End Verification against Live Data & HTTP Server

**Files:**
- Verify: All modified files + `tests/presets-and-streaks.test.js`

- [ ] **Step 1: Run full Node unit test suite**

Run: `node --test /home/ubuntu/docker/webs/bga/tests/presets-and-streaks.test.js`
Expected: 0 failures.

- [ ] **Step 2: Run live Google Sheets sanity verification via Node**

Run a one-shot Node check fetching live CSVs (`fact_play`, `dim_user`, `dim_game`) through `dataModule.parseCSV` + `buildJoinedModel` + `computePlayerStreaks` for `TM` and `LM` to confirm real player streaks, 2/3/4-player handling, and zero `NaN`/`undefined` values.

- [ ] **Step 3: Verify served HTML/JS/CSS and DOM rendering**

Check via `python3 -m http.server` (or existing nginx) + headless browser / Playwright if installed, or curl + JSDOM/syntax checks, ensuring zero errors, `TM` active by default, and clean layout.

- [ ] **Step 4: Commit implementation cleanly**

Commit only the `bga/` changes with a descriptive message.
