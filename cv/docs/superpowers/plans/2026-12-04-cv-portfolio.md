# CV & Portfolio Website Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and deploy Nguyen Pham Xuan Dai's zero-build CV & Portfolio website at `https://portfolio.xuandai.space/` tailored for Prudential Vietnam's *Data Analytics Senior Specialist* role, complete with Light/Dark theme switch, deterministic local QR SVG, A4 2-page ATS print stylesheet, and `family-finance` config commented out.

**Architecture:** Static HTML/CSS/JS module under `webs/cv/` mounted read-only into `portfolio-web-1` (`nginx:alpine`) at `location /`. A deterministic pure-Python ISO/IEC 18004 Version 3-M QR generator produces `cv/assets/qr-portfolio.svg`, verified via a round-trip decoder test in Node's built-in test runner (`node --test`). Print layout uses `@media print` (`@page A4`) to force a crisp light 2-page PDF while hiding web-only controls and project showcase cards.

**Tech Stack:** Vanilla HTML5, CSS3 (`style.css`, `print.css`), Vanilla JS (`main.js`), Python 3 (QR SVG build script), Node.js 20 (`node --test`), Docker Compose + Nginx (`nginx:alpine`).

## Global Constraints

- Zero-build frontend: plain HTML, CSS, and Vanilla JS with no frameworks, bundlers, or external runtime dependencies for CV rendering or QR generation.
- Strict privacy rule: exclude `family-finance` completely from CV/portfolio content and navigation; comment out (do not delete) `family-finance` config lines in `portfolio/nginx.conf` and `portfolio/docker-compose.yml`.
- 100% factual CV content: only real experience, metrics, skills, certifications, and education provided by the user (`Major: International Economic`, `Microsoft DP-600 — Fabric Analytics Engineer Associate`, `Star of Quarter (Apr 2019)`).
- Block internal `docs/`, `tests/`, and `scripts/` paths from public HTTP access in `portfolio/nginx.conf`.
- QR code must encode `https://portfolio.xuandai.space/` with white `#ffffff` quiet zone and `#111827` modules so it scans reliably in both Light and Dark themes.

---

## File Structure

- Create: `cv/scripts/generate_qr.py` — Pure-Python ISO/IEC 18004 Version 3-M QR code SVG generator.
- Create: `cv/assets/qr-portfolio.svg` — Generated SVG QR code for `https://portfolio.xuandai.space/`.
- Create: `cv/tests/qr.test.js` — Node test decoding `cv/assets/qr-portfolio.svg` back to `https://portfolio.xuandai.space/`.
- Create: `cv/index.html` — Semantic CV + `.no-print` utility bar + `.no-print` Selected Web Projects (`bga`, `film_dash`).
- Create: `cv/tests/cv-html.test.js` — Structural, content, and privacy invariant tests for `cv/index.html`.
- Create: `cv/css/style.css` — Light (default) and Dark (`[data-theme="dark"]`) responsive editorial layout.
- Create: `cv/css/print.css` — `@media print` A4 2-page light-mode PDF stylesheet.
- Create: `cv/tests/cv-css.test.js` — CSS rule checks for theme variables and print A4 constraints.
- Create: `cv/js/main.js` — Theme switcher (`localStorage`), Print trigger, Copy URL, and controller exports for Node tests.
- Create: `cv/tests/cv-js.test.js` — Unit tests for `cv/js/main.js`.
- Modify: `portfolio/docker-compose.yml` — Add `../cv` mount; comment out `family-finance` mounts.
- Modify: `portfolio/nginx.conf` — Serve `cv/` at `/`; block `/docs/`, `/tests/`, `/scripts/`; comment out `/family-finance/`.
- Modify: `portfolio/readme.txt` & `README.md` — Document `/` route for `cv/` and commented `family-finance` state.

---

### Task 1: Deterministic QR SVG Generator & Round-Trip Verification

**Files:**
- Create: `cv/scripts/generate_qr.py`
- Create: `cv/assets/qr-portfolio.svg`
- Test: `cv/tests/qr.test.js`

**Interfaces:**
- Produces: `cv/assets/qr-portfolio.svg` encoding `"https://portfolio.xuandai.space/"` (Version 3, 29×29 modules, ECC M, 4-module `#ffffff` quiet zone, `#111827` foreground).

- [ ] **Step 1: Write the failing QR decoder test**

Create `cv/tests/qr.test.js`:

```javascript
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SVG_PATH = path.join(__dirname, '..', 'assets', 'qr-portfolio.svg');
const EXPECTED_URL = 'https://portfolio.xuandai.space/';

function parseSvgMatrix(svgText) {
    const viewBoxMatch = svgText.match(/viewBox="0 0 (\d+) (\d+)"/);
    assert.ok(viewBoxMatch, 'SVG must define integer viewBox');
    const total = Number(viewBoxMatch[1]);
    assert.equal(total, Number(viewBoxMatch[2]), 'SVG viewBox must be square');
    assert.equal(total, 37, 'Version 3 (29) + 2*4 quiet zone must equal 37');

    const bgMatch = svgText.match(/<rect width="37" height="37" fill="#ffffff"\s*\/>/);
    assert.ok(bgMatch, 'SVG must include explicit #ffffff quiet-zone background');

    const matrix = Array.from({ length: 29 }, () => Array(29).fill(0));
    const rectRe = /<rect x="(\d+)" y="(\d+)" width="1" height="1" fill="#111827"\s*\/>/g;
    let m;
    while ((m = rectRe.exec(svgText)) !== null) {
        const x = Number(m[1]) - 4;
        const y = Number(m[2]) - 4;
        assert.ok(x >= 0 && x < 29 && y >= 0 && y < 29, `Module (${x},${y}) out of 29x29 bounds`);
        matrix[y][x] = 1;
    }
    return matrix;
}

function isFunctionModule(r, c) {
    if (r <= 8 && c <= 8) return true;
    if (r <= 8 && c >= 21) return true;
    if (r >= 21 && c <= 8) return true;
    if (r === 6 || c === 6) return true;
    if (r >= 20 && r <= 24 && c >= 20 && c <= 24) return true;
    if (r === 21 && c === 8) return true;
    return false;
}

function maskBit(maskId, r, c) {
    switch (maskId) {
        case 0: return (r + c) % 2 === 0;
        case 1: return r % 2 === 0;
        case 2: return c % 3 === 0;
        case 3: return (r + c) % 3 === 0;
        case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
        case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
        case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
        case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
        default: throw new Error(`Invalid maskId ${maskId}`);
    }
}

function decodeFormatInfo(matrix) {
    const coords = [
        [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
        [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
    ];
    let raw = 0;
    for (const [r, c] of coords) {
        raw = (raw << 1) | matrix[r][c];
    }
    const unmasked = raw ^ 0x5412;
    const eccLevel = (unmasked >> 13) & 0x3;
    const maskId = (unmasked >> 10) & 0x7;
    return { eccLevel, maskId };
}

function decodeDataBytes(matrix, maskId) {
    const bits = [];
    let col = 28;
    let upward = true;
    while (col > 0) {
        if (col === 6) col -= 1;
        for (let i = 0; i < 29; i += 1) {
            const r = upward ? 28 - i : i;
            for (const c of [col, col - 1]) {
                if (!isFunctionModule(r, c)) {
                    const bit = matrix[r][c] ^ (maskBit(maskId, r, c) ? 1 : 0);
                    bits.push(bit);
                }
            }
        }
        col -= 2;
        upward = !upward;
    }

    const bytes = [];
    for (let i = 0; i + 8 <= bits.length; i += 8) {
        let val = 0;
        for (let b = 0; b < 8; b += 1) val = (val << 1) | bits[i + b];
        bytes.push(val);
    }
    return bytes;
}

test('qr-portfolio.svg encodes https://portfolio.xuandai.space/ in valid V3-M QR format', () => {
    assert.ok(fs.existsSync(SVG_PATH), 'qr-portfolio.svg must exist');
    const svgText = fs.readFileSync(SVG_PATH, 'utf8');
    const matrix = parseSvgMatrix(svgText);

    // Dark module at (21, 8)
    assert.equal(matrix[21][8], 1, 'Dark module (21,8) must be set');
    // Timing pattern sample
    assert.equal(matrix[6][8], 1);
    assert.equal(matrix[6][9], 0);
    // Alignment pattern center at (22, 22)
    assert.equal(matrix[22][22], 1);
    assert.equal(matrix[21][21], 0);
    assert.equal(matrix[20][20], 1);

    const { eccLevel, maskId } = decodeFormatInfo(matrix);
    assert.equal(eccLevel, 0, 'ECC level bits must be 00 (Level M)');

    const bytes = decodeDataBytes(matrix, maskId);
    const bitStream = bytes.slice(0, 44).map((b) => b.toString(2).padStart(8, '0')).join('');
    const mode = parseInt(bitStream.slice(0, 4), 2);
    const charCount = parseInt(bitStream.slice(4, 12), 2);
    assert.equal(mode, 4, 'Mode indicator must be Byte mode (0100)');
    assert.equal(charCount, EXPECTED_URL.length);

    let decoded = '';
    for (let i = 0; i < charCount; i += 1) {
        const start = 12 + i * 8;
        decoded += String.fromCharCode(parseInt(bitStream.slice(start, start + 8), 2));
    }
    assert.equal(decoded, EXPECTED_URL);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test cv/tests/qr.test.js`
Expected: FAIL with `qr-portfolio.svg must exist`

- [ ] **Step 3: Write `cv/scripts/generate_qr.py` and generate `cv/assets/qr-portfolio.svg`**

Create `cv/scripts/generate_qr.py`:

```python
#!/usr/bin/env python3
"""Generate a deterministic ISO/IEC 18004 Version 3-M QR SVG for a target URL."""

from pathlib import Path

TARGET_URL = "https://portfolio.xuandai.space/"
SIZE = 29
QUIET = 4
DATA_CODEWORDS = 44
EC_CODEWORDS = 26

# GF(256) tables with primitive polynomial 0x11d
GF_EXP = [0] * 512
GF_LOG = [0] * 256
x = 1
for i in range(255):
    GF_EXP[i] = x
    GF_LOG[x] = i
    x <<= 1
    if x & 0x100:
        x ^= 0x11D
for i in range(255, 512):
    GF_EXP[i] = GF_EXP[i - 255]


def gf_mul(a: int, b: int) -> int:
    if a == 0 or b == 0:
        return 0
    return GF_EXP[GF_LOG[a] + GF_LOG[b]]


def rs_generator(degree: int) -> list[int]:
    poly = [1]
    for i in range(degree):
        next_poly = [0] * (len(poly) + 1)
        factor = GF_EXP[i]
        for idx, coef in enumerate(poly):
            next_poly[idx] ^= coef
            next_poly[idx + 1] ^= gf_mul(coef, factor)
        poly = next_poly
    return poly


def rs_remainder(data: list[int], degree: int) -> list[int]:
    gen = rs_generator(degree)
    buf = list(data) + [0] * degree
    for i in range(len(data)):
        coef = buf[i]
        if coef != 0:
            for j in range(len(gen)):
                buf[i + j] ^= gf_mul(gen[j], coef)
    return buf[len(data):]


def encode_byte_mode(payload: bytes) -> list[int]:
    if len(payload) > 42:
        raise ValueError("Payload exceeds Version 3-M Byte capacity")
    bits: list[int] = []

    def push_bits(val: int, width: int) -> None:
        for shift in range(width - 1, -1, -1):
            bits.append((val >> shift) & 1)

    push_bits(0b0100, 4)  # Byte mode
    push_bits(len(payload), 8)
    for b in payload:
        push_bits(b, 8)

    max_bits = DATA_CODEWORDS * 8
    terminator_len = min(4, max_bits - len(bits))
    push_bits(0, terminator_len)
    while len(bits) % 8 != 0:
        bits.append(0)

    codewords = [
        int("".join(str(b) for b in bits[i : i + 8]), 2)
        for i in range(0, len(bits), 8)
    ]
    pad_bytes = (0xEC, 0x11)
    pad_idx = 0
    while len(codewords) < DATA_CODEWORDS:
        codewords.append(pad_bytes[pad_idx % 2])
        pad_idx += 1

    ec = rs_remainder(codewords, EC_CODEWORDS)
    return codewords + ec


def build_base_matrix() -> tuple[list[list[int | None]], list[list[bool]]]:
    grid: list[list[int | None]] = [[None] * SIZE for _ in range(SIZE)]
    locked = [[False] * SIZE for _ in range(SIZE)]

    def set_func(r: int, c: int, val: int) -> None:
        grid[r][c] = val
        locked[r][c] = True

    def place_finder(top: int, left: int) -> None:
        for dr in range(-1, 8):
            for dc in range(-1, 8):
                r, c = top + dr, left + dc
                if not (0 <= r < SIZE and 0 <= c < SIZE):
                    continue
                if dr in (-1, 7) or dc in (-1, 7):
                    set_func(r, c, 0)
                elif dr in (0, 6) or dc in (0, 6) or (2 <= dr <= 4 and 2 <= dc <= 4):
                    set_func(r, c, 1)
                else:
                    set_func(r, c, 0)

    place_finder(0, 0)
    place_finder(0, SIZE - 7)
    place_finder(SIZE - 7, 0)

    for i in range(8, SIZE - 8):
        val = 1 if i % 2 == 0 else 0
        set_func(6, i, val)
        set_func(i, 6, val)

    # Alignment pattern at (22, 22) for Version 3
    for dr in range(-2, 3):
        for dc in range(-2, 3):
            val = 1 if (abs(dr) == 2 or abs(dc) == 2 or (dr == 0 and dc == 0)) else 0
            set_func(22 + dr, 22 + dc, val)

    # Reserve format info cells & dark module
    for i in range(9):
        if i != 6:
            locked[8][i] = True
            locked[i][8] = True
    for i in range(SIZE - 8, SIZE):
        locked[8][i] = True
    for i in range(SIZE - 7, SIZE):
        locked[i][8] = True
    set_func(21, 8, 1)

    return grid, locked


def place_data_bits(grid: list[list[int | None]], locked: list[list[bool]], all_bytes: list[int]) -> None:
    bits = [(byte >> shift) & 1 for byte in all_bytes for shift in range(7, -1, -1)]
    bits.extend([0] * 7)  # Version 3 remainder bits
    bit_idx = 0
    col = SIZE - 1
    upward = True
    while col > 0:
        if col == 6:
            col -= 1
        for i in range(SIZE):
            r = (SIZE - 1 - i) if upward else i
            for c in (col, col - 1):
                if not locked[r][c]:
                    grid[r][c] = bits[bit_idx] if bit_idx < len(bits) else 0
                    bit_idx += 1
        col -= 2
        upward = not upward


def mask_predicate(mask_id: int, r: int, c: int) -> bool:
    return (
        (r + c) % 2 == 0,
        r % 2 == 0,
        c % 3 == 0,
        (r + c) % 3 == 0,
        (r // 2 + c // 3) % 2 == 0,
        (r * c) % 2 + (r * c) % 3 == 0,
        ((r * c) % 2 + (r * c) % 3) % 2 == 0,
        ((r + c) % 2 + (r * c) % 3) % 2 == 0,
    )[mask_id]


def format_bits(mask_id: int) -> int:
    data = (0b00 << 3) | mask_id  # ECC M = 00
    rem = data << 10
    for shift in range(14, 9, -1):
        if rem & (1 << shift):
            rem ^= 0x537 << (shift - 10)
    return ((data << 10) | rem) ^ 0x5412


def apply_mask_and_format(base_grid: list[list[int | None]], locked: list[list[bool]], mask_id: int) -> list[list[int]]:
    mat = [[0] * SIZE for _ in range(SIZE)]
    for r in range(SIZE):
        for c in range(SIZE):
            val = base_grid[r][c] or 0
            if not locked[r][c] and mask_predicate(mask_id, r, c):
                val ^= 1
            mat[r][c] = val

    fmt = format_bits(mask_id)
    coords_a = [
        (8, 0), (8, 1), (8, 2), (8, 3), (8, 4), (8, 5), (8, 7), (8, 8),
        (7, 8), (5, 8), (4, 8), (3, 8), (2, 8), (1, 8), (0, 8),
    ]
    coords_b = [
        (28, 8), (27, 8), (26, 8), (25, 8), (24, 8), (23, 8), (22, 8),
        (8, 21), (8, 22), (8, 23), (8, 24), (8, 25), (8, 26), (8, 27), (8, 28),
    ]
    for idx in range(15):
        bit = (fmt >> (14 - idx)) & 1
        r1, c1 = coords_a[idx]
        r2, c2 = coords_b[idx]
        mat[r1][c1] = bit
        mat[r2][c2] = bit
    return mat


def penalty_score(mat: list[list[int]]) -> int:
    score = 0
    for line in mat + [[mat[r][c] for r in range(SIZE)] for c in range(SIZE)]:
        run_color = line[0]
        run_len = 1
        for cell in line[1:]:
            if cell == run_color:
                run_len += 1
            else:
                if run_len >= 5:
                    score += 3 + (run_len - 5)
                run_color = cell
                run_len = 1
        if run_len >= 5:
            score += 3 + (run_len - 5)

    for r in range(SIZE - 1):
        for c in range(SIZE - 1):
            total = mat[r][c] + mat[r][c + 1] + mat[r + 1][c] + mat[r + 1][c + 1]
            if total in (0, 4):
                score += 3

    pattern_a = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0]
    pattern_b = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1]
    for line in mat + [[mat[r][c] for r in range(SIZE)] for c in range(SIZE)]:
        for i in range(SIZE - 10):
            seg = line[i : i + 11]
            if seg == pattern_a or seg == pattern_b:
                score += 40

    dark = sum(sum(row) for row in mat)
    pct = (dark * 100) / (SIZE * SIZE)
    score += int(abs(pct - 50) // 5) * 10
    return score


def render_svg(mat: list[list[int]]) -> str:
    dim = SIZE + QUIET * 2
    lines = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {dim} {dim}" width="220" height="220" shape-rendering="crispEdges" role="img" aria-label="QR code for {TARGET_URL}">',
        f'  <rect width="{dim}" height="{dim}" fill="#ffffff"/>',
    ]
    for r in range(SIZE):
        for c in range(SIZE):
            if mat[r][c] == 1:
                lines.append(f'  <rect x="{c + QUIET}" y="{r + QUIET}" width="1" height="1" fill="#111827"/>')
    lines.append("</svg>")
    return "\n".join(lines) + "\n"


def main() -> None:
    all_bytes = encode_byte_mode(TARGET_URL.encode("ascii"))
    base_grid, locked = build_base_matrix()
    place_data_bits(base_grid, locked, all_bytes)

    best_mat = min(
        (apply_mask_and_format(base_grid, locked, m) for m in range(8)),
        key=penalty_score,
    )
    out_path = Path(__file__).resolve().parent.parent / "assets" / "qr-portfolio.svg"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(render_svg(best_mat), encoding="utf-8")
    print(f"Wrote {out_path} ({SIZE}x{SIZE} modules)")


if __name__ == "__main__":
    main()
```

Run: `python3 cv/scripts/generate_qr.py`

- [ ] **Step 4: Run QR decoder test to verify it passes**

Run: `node --test cv/tests/qr.test.js`
Expected: PASS (`1` test passing)

- [ ] **Step 5: Commit**

```bash
git add cv/scripts/generate_qr.py cv/assets/qr-portfolio.svg cv/tests/qr.test.js
git commit -m "feat(cv): add deterministic QR SVG generator and decoder test"
```

---

### Task 2: Semantic CV & Portfolio HTML (`cv/index.html`)

**Files:**
- Create: `cv/index.html`
- Test: `cv/tests/cv-html.test.js`

**Interfaces:**
- Consumes: `cv/assets/qr-portfolio.svg`, `cv/css/style.css`, `cv/css/print.css`, `cv/js/main.js`.
- Produces DOM hooks consumed by `main.js`:
  - `#theme-toggle` button (`aria-pressed`, `.theme-label`)
  - `#copy-url-btn` button
  - `#print-pdf-btn` button

- [ ] **Step 1: Write the failing HTML structure & privacy test**

Create `cv/tests/cv-html.test.js`:

```javascript
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const HTML_PATH = path.join(__dirname, '..', 'index.html');

test('cv/index.html includes required CV content, JD alignment, QR, and excludes family-finance', () => {
    assert.ok(fs.existsSync(HTML_PATH), 'cv/index.html must exist');
    const html = fs.readFileSync(HTML_PATH, 'utf8');

    // Privacy check
    assert.equal(/family-finance/i.test(html), false, 'Must not reference family-finance');

    // Core identity & contact
    for (const token of [
        'NGUYEN PHAM XUAN DAI',
        '037 608 8284',
        'xuandaial2@gmail.com',
        'linkedin.com/in/xuandai8284',
        'portfolio.xuandai.space',
        'assets/qr-portfolio.svg',
    ]) {
        assert.ok(html.includes(token), `Missing identity/contact token: ${token}`);
    }

    // Core experience, education, certification, achievements
    for (const token of [
        'Central Retail',
        'Bipbip',
        'DB Schenker',
        'Star of Quarter',
        'NIC International Logistics',
        'AA Transport and Logistics',
        'FTU2',
        'International Economic',
        'Microsoft DP-600',
        'Fabric Analytics Engineer Associate',
    ]) {
        assert.ok(html.includes(token), `Missing CV content token: ${token}`);
    }

    // Web-only projects & interactive controls
    for (const token of [
        'id="theme-toggle"',
        'id="copy-url-btn"',
        'id="print-pdf-btn"',
        'href="/bga/"',
        'href="/film_dash/"',
    ]) {
        assert.ok(html.includes(token), `Missing UI/project token: ${token}`);
    }

    // Ensure print hiding applies to toolbar & projects, NOT QR block
    assert.match(html, /class="utility-bar no-print"/);
    assert.match(html, /class="cv-section projects-section no-print"/);
    assert.doesNotMatch(html, /qr-card[^"]*no-print/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test cv/tests/cv-html.test.js`
Expected: FAIL with `cv/index.html must exist`

- [ ] **Step 3: Write `cv/index.html`**

Create `cv/index.html`:

```html
<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Nguyen Pham Xuan Dai — Data Analyst &amp; BI Specialist</title>
  <meta name="description" content="CV and selected analytics portfolio of Nguyen Pham Xuan Dai — Data Analyst specializing in Power BI, SQL (Oracle & PostgreSQL), Reporting Automation, and Data Governance.">
  <link rel="stylesheet" href="css/style.css?v=1">
  <link rel="stylesheet" href="css/print.css?v=1" media="print">
</head>
<body>
  <header class="utility-bar no-print" aria-label="Portfolio controls">
    <div class="utility-inner">
      <a class="brand-tag" href="https://portfolio.xuandai.space/">portfolio.xuandai.space</a>
      <div class="utility-actions">
        <button id="theme-toggle" class="btn btn-ghost" type="button" aria-pressed="false" aria-label="Toggle dark or light theme">
          <span class="theme-icon" aria-hidden="true">☾</span>
          <span class="theme-label">Dark Mode</span>
        </button>
        <button id="copy-url-btn" class="btn btn-ghost" type="button">Copy Link</button>
        <a class="btn btn-ghost" href="assets/qr-portfolio.svg" download="xuandai-portfolio-qr.svg">Download QR</a>
        <button id="print-pdf-btn" class="btn btn-primary" type="button">Print / Save PDF</button>
      </div>
    </div>
  </header>

  <main class="page-sheet">
    <section class="cv-header" aria-label="Candidate header">
      <div class="identity-block">
        <p class="eyebrow">Data Analytics &amp; Business Intelligence</p>
        <h1 class="candidate-name">NGUYEN PHAM XUAN DAI</h1>
        <p class="candidate-role">Data Analyst | BAU Reporting, Power BI Modeling &amp; Workflow Automation</p>
        <ul class="contact-list">
          <li><span class="contact-label">Phone:</span> <a href="tel:0376088284">037 608 8284</a></li>
          <li><span class="contact-label">Email:</span> <a href="mailto:xuandaial2@gmail.com">xuandaial2@gmail.com</a></li>
          <li><span class="contact-label">LinkedIn:</span> <a href="https://www.linkedin.com/in/xuandai8284" target="_blank" rel="noopener noreferrer">linkedin.com/in/xuandai8284</a></li>
          <li><span class="contact-label">Portfolio:</span> <a href="https://portfolio.xuandai.space/" target="_blank" rel="noopener noreferrer">portfolio.xuandai.space</a></li>
        </ul>
      </div>

      <aside class="qr-card" aria-label="Online portfolio QR code">
        <img class="qr-image" src="assets/qr-portfolio.svg" alt="QR code linking to https://portfolio.xuandai.space/" width="96" height="96">
        <span class="qr-caption">Scan for online portfolio</span>
      </aside>
    </section>

    <section class="cv-section" aria-labelledby="profile-heading">
      <h2 id="profile-heading" class="section-title">Professional Profile</h2>
      <p class="profile-summary">
        Data professional with 6+ years of experience across retail and logistics delivering BAU reporting, BI dashboards, data quality governance, and reporting automation. Proven track record owning end-to-end data workflows — extracting, transforming, and reconciling datasets from Oracle Data Warehouse and PostgreSQL CDP, building Power BI reporting solutions, and documenting standardized business rules and metric definitions. Microsoft DP-600 certified (Fabric Analytics Engineer Associate), skilled at partnering with non-technical stakeholders to translate business needs into accurate, repeatable analytical solutions using SQL, Power BI, Python, Excel VBA, and n8n.
      </p>
    </section>

    <section class="cv-section" aria-labelledby="skills-heading">
      <h2 id="skills-heading" class="section-title">Core Competencies</h2>
      <div class="skills-grid">
        <div class="skill-card">
          <h3>BI &amp; Semantic Modeling</h3>
          <p>Power BI, DAX, Power Query (M), KPI &amp; trend dashboard design, semantic layer structuring, executive reporting.</p>
        </div>
        <div class="skill-card">
          <h3>SQL, ETL &amp; Data Quality</h3>
          <p>SQL (Oracle DW, PostgreSQL CDP), ETL/ELT pipeline design, data extraction &amp; consolidation, source-to-report reconciliation, data validation.</p>
        </div>
        <div class="skill-card">
          <h3>Automation &amp; Workflow Tooling</h3>
          <p>Excel VBA, Advanced Excel, Python, Google Apps Script, n8n workflow orchestration, MCP &amp; LLM-assisted integrations.</p>
        </div>
        <div class="skill-card">
          <h3>Data Governance &amp; Partnership</h3>
          <p>Business rule &amp; data standard documentation (ISO week logic, division mappings, metric definitions), requirement translation, root-cause investigation.</p>
        </div>
      </div>
    </section>

    <section class="cv-section" aria-labelledby="experience-heading">
      <h2 id="experience-heading" class="section-title">Professional Experience</h2>

      <article class="exp-item">
        <div class="exp-header">
          <div>
            <h3 class="exp-company">Central Retail</h3>
            <p class="exp-role">Data Analyst</p>
          </div>
          <span class="exp-period">Oct 2020 – Present</span>
        </div>
        <ul class="exp-bullets">
          <li>Own the end-to-end <strong>Bipbip</strong> BAU data workflow from ingestion, transformation, and reconciliation through scheduled reporting delivery across business units.</li>
          <li>Extract, transform, and consolidate datasets from <strong>Oracle Data Warehouse</strong> and <strong>PostgreSQL CDP</strong> to produce reliable weekly and monthly sales reports by revenue, division, and channel.</li>
          <li>Develop and maintain <strong>Power BI</strong> reports and dashboards tracking retail KPIs, weekly sales trends, week-over-week comparisons, and regional performance.</li>
          <li>Document data standards, business rules, and calculation logic — including division mappings, ISO week logic, and sales metric definitions — to enforce single-source-of-truth consistency.</li>
          <li>Investigate data discrepancies between source systems and reporting outputs alongside cross-functional teams, resolving root causes and improving data accuracy.</li>
          <li>Build and maintain automated reporting tools with <strong>Excel VBA</strong> and <strong>Python</strong>, plus recurring <strong>n8n</strong> data-retrieval integrations, reducing manual workload and ad-hoc request dependency.</li>
        </ul>
      </article>

      <article class="exp-item">
        <div class="exp-header">
          <div>
            <h3 class="exp-company">DB Schenker</h3>
            <p class="exp-role">New Production Introduction Leader</p>
          </div>
          <span class="exp-period">Oct 2019 – Sep 2020</span>
        </div>
        <ul class="exp-bullets">
          <li>Analyzed inbound and outbound operational datasets to deliver KPI reports and volume forecasts supporting peak-season capacity planning.</li>
          <li>Built automated reporting tools using <strong>Excel VBA</strong> for the Ground Controller team, reducing manual effort — recognized as <strong>Star of Quarter (Apr 2019)</strong>.</li>
          <li>Designed and standardized operational reporting workflows across departments to improve reporting consistency and turnaround time.</li>
        </ul>

        <div class="exp-subrole">
          <p class="exp-role">Junior – Senior Ground Controller (GC)</p>
          <span class="exp-period">Jun 2018 – Sep 2019</span>
        </div>
        <ul class="exp-bullets">
          <li>Managed customer dispatching schedules in compliance with service-level requirements.</li>
          <li>Maintained inventory accuracy through structured system management and periodic reconciliation reviews.</li>
        </ul>
      </article>

      <article class="exp-item">
        <div class="exp-header">
          <div>
            <h3 class="exp-company">NIC International Logistics</h3>
            <p class="exp-role">Operations / Equipment Coordination</p>
          </div>
          <span class="exp-period">Jun 2017 – May 2018</span>
        </div>
        <ul class="exp-bullets">
          <li>Coordinated with suppliers to control equipment quantity and quality, ensuring continuous distribution operations.</li>
        </ul>
      </article>

      <article class="exp-item">
        <div class="exp-header">
          <div>
            <h3 class="exp-company">AA Transport and Logistics</h3>
            <p class="exp-role">Export Operations</p>
          </div>
          <span class="exp-period">May 2016 – May 2017</span>
        </div>
        <ul class="exp-bullets">
          <li>Managed export shipments end-to-end from customs declaration through Certificates of Origin (COO) submission.</li>
        </ul>
      </article>
    </section>

    <div class="bottom-two-col">
      <section class="cv-section" aria-labelledby="achievements-heading">
        <h2 id="achievements-heading" class="section-title">Certification &amp; Key Achievements</h2>
        <ul class="achievement-list">
          <li><strong>Microsoft DP-600 Certified — Fabric Analytics Engineer Associate:</strong> Validated expertise in cloud-scale data modeling, SQL/lakehouse analytics, and Power BI semantic engineering.</li>
          <li><strong>Star of Quarter — DB Schenker Vietnam (Apr 2019):</strong> Awarded for building VBA automation tools that cut manual reporting time and operating cost.</li>
          <li><strong>ETL Pipeline Design:</strong> Built an automated ETL export model enforcing consistent data structure across reporting layers.</li>
          <li><strong>AI Workflow Integration:</strong> Integrated LLM-based tools into data workflows via n8n and MCP, reducing dependency on manual data retrieval.</li>
        </ul>
      </section>

      <section class="cv-section" aria-labelledby="education-heading">
        <h2 id="education-heading" class="section-title">Education</h2>
        <div class="edu-item">
          <h3>FTU2 – Foreign Trade University</h3>
          <p class="edu-meta">Aug 2012 – Apr 2016</p>
          <p class="edu-detail">Major: International Economic</p>
        </div>
      </section>
    </div>

    <section class="cv-section projects-section no-print" aria-labelledby="projects-heading">
      <div class="projects-head">
        <h2 id="projects-heading" class="section-title">Selected Analytics Web Projects</h2>
        <span class="projects-note">Live interactive apps hosted on this domain (excluded from PDF print)</span>
      </div>
      <div class="projects-grid">
        <article class="project-card">
          <div class="project-top">
            <h3>Board Game Arena Analytics</h3>
            <span class="project-badge">Snowflake-Lite JS</span>
          </div>
          <p>Client-side analytics dashboard joining 4 live CSV tables (<code>fact_play</code>, <code>dim_user</code>, <code>dim_game</code>, <code>agg_player_game</code>) to compute player streaks, head-to-head rivalries, metagame trends, and attribute radar charts.</p>
          <a class="project-link" href="/bga/">Open /bga/ &rarr;</a>
        </article>

        <article class="project-card">
          <div class="project-top">
            <h3>Film Library &amp; Analytics Dashboard</h3>
            <span class="project-badge">FastAPI + PostgreSQL</span>
          </div>
          <p>Hybrid static &amp; PostgreSQL-backed personal analytics dashboard featuring Chart.js waterfall arrival trends, IMDb rating scatter cross-filtering, cast statistics, and catalog browse views.</p>
          <a class="project-link" href="/film_dash/">Open /film_dash/ &rarr;</a>
        </article>
      </div>
    </section>
  </main>

  <script src="js/main.js?v=1"></script>
</body>
</html>
```

- [ ] **Step 4: Run HTML test to verify it passes**

Run: `node --test cv/tests/cv-html.test.js`
Expected: PASS (`1` test passing)

- [ ] **Step 5: Commit**

```bash
git add cv/index.html cv/tests/cv-html.test.js
git commit -m "feat(cv): add semantic CV HTML tailored to Prudential JD"
```

---

### Task 3: Web Stylesheet (`cv/css/style.css`) & A4 Print Stylesheet (`cv/css/print.css`)

**Files:**
- Create: `cv/css/style.css`
- Create: `cv/css/print.css`
- Test: `cv/tests/cv-css.test.js`

**Interfaces:**
- Consumes HTML classes and `[data-theme="dark"]` attribute from `cv/index.html` and `cv/js/main.js`.

- [ ] **Step 1: Write the failing CSS invariant test**

Create `cv/tests/cv-css.test.js`:

```javascript
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const STYLE_PATH = path.join(__dirname, '..', 'css', 'style.css');
const PRINT_PATH = path.join(__dirname, '..', 'css', 'print.css');

test('style.css defines Light/Dark tokens and responsive layout rules', () => {
    assert.ok(fs.existsSync(STYLE_PATH), 'style.css must exist');
    const css = fs.readFileSync(STYLE_PATH, 'utf8');
    assert.ok(css.includes(':root'), 'Must define :root light theme tokens');
    assert.ok(css.includes('[data-theme="dark"]'), 'Must define [data-theme="dark"] overrides');
    assert.ok(css.includes('.page-sheet'), 'Must style .page-sheet');
    assert.ok(css.includes('.skills-grid'), 'Must style .skills-grid');
    assert.ok(css.includes('.projects-grid'), 'Must style .projects-grid');
});

test('print.css configures A4 page, forced light ink colors, and hides .no-print', () => {
    assert.ok(fs.existsSync(PRINT_PATH), 'print.css must exist');
    const css = fs.readFileSync(PRINT_PATH, 'utf8');
    assert.match(css, /@page\s*\{[^}]*size:\s*A4/s, 'Must define @page size: A4');
    assert.match(css, /\.no-print\s*\{[^}]*display:\s*none\s*!important/s, 'Must hide .no-print');
    assert.ok(css.includes('break-inside: avoid'), 'Must prevent awkward item splits across pages');
    assert.ok(css.includes('#ffffff'), 'Must enforce white background in print mode');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test cv/tests/cv-css.test.js`
Expected: FAIL with `style.css must exist`

- [ ] **Step 3: Write `cv/css/style.css` and `cv/css/print.css`**

Create `cv/css/style.css`:

```css
:root {
  --bg-canvas: #f3f5f8;
  --bg-sheet: #ffffff;
  --bg-subtle: #f8fafc;
  --bg-badge: #eaf1f8;
  --text-primary: #111827;
  --text-secondary: #374151;
  --text-muted: #6b7280;
  --accent: #0f3d66;
  --accent-strong: #0d7377;
  --border: #d9e1ea;
  --shadow-sheet: 0 10px 30px rgba(15, 23, 42, 0.08);
  --font-sans: "Inter", "Segoe UI", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif;
  --font-serif: "Georgia", "Times New Roman", serif;
}

[data-theme="dark"] {
  --bg-canvas: #0b1220;
  --bg-sheet: #111a2b;
  --bg-subtle: #162238;
  --bg-badge: #1d324d;
  --text-primary: #f1f5f9;
  --text-secondary: #cbd5e1;
  --text-muted: #94a3b8;
  --accent: #60a5fa;
  --accent-strong: #2dd4bf;
  --border: #25354f;
  --shadow-sheet: 0 14px 36px rgba(0, 0, 0, 0.45);
}

*,
*::before,
*::after {
  box-sizing: border-box;
}

html {
  font-size: 16px;
  scroll-behavior: smooth;
}

body {
  margin: 0;
  background: var(--bg-canvas);
  color: var(--text-primary);
  font-family: var(--font-sans);
  line-height: 1.55;
  transition: background-color 0.2s ease, color 0.2s ease;
}

a {
  color: var(--accent);
  text-decoration: none;
}

a:hover,
a:focus-visible {
  text-decoration: underline;
}

/* Utility Bar */
.utility-bar {
  position: sticky;
  top: 0;
  z-index: 20;
  background: var(--bg-sheet);
  border-bottom: 1px solid var(--border);
}

.utility-inner {
  max-width: 920px;
  margin: 0 auto;
  padding: 10px 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.brand-tag {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--text-secondary);
  letter-spacing: 0.01em;
}

.utility-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 12px;
  border-radius: 6px;
  border: 1px solid var(--border);
  font-family: inherit;
  font-size: 0.825rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease;
}

.btn-ghost {
  background: var(--bg-subtle);
  color: var(--text-primary);
}

.btn-ghost:hover {
  border-color: var(--accent);
}

.btn-primary {
  background: var(--accent);
  border-color: var(--accent);
  color: #ffffff;
}

[data-theme="dark"] .btn-primary {
  color: #0b1220;
}

.btn-primary:hover {
  opacity: 0.92;
}

/* Main Sheet */
.page-sheet {
  max-width: 920px;
  margin: 24px auto 48px;
  padding: 36px 40px;
  background: var(--bg-sheet);
  border: 1px solid var(--border);
  border-radius: 10px;
  box-shadow: var(--shadow-sheet);
}

/* Header & QR */
.cv-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 24px;
  padding-bottom: 20px;
  border-bottom: 2px solid var(--accent);
}

.eyebrow {
  margin: 0 0 4px;
  font-size: 0.78rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--accent-strong);
}

.candidate-name {
  margin: 0;
  font-size: 1.9rem;
  line-height: 1.15;
  letter-spacing: -0.01em;
  color: var(--text-primary);
}

.candidate-role {
  margin: 6px 0 12px;
  font-size: 1rem;
  font-weight: 600;
  color: var(--text-secondary);
}

.contact-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  gap: 6px 18px;
  font-size: 0.875rem;
  color: var(--text-secondary);
}

.contact-label {
  font-weight: 600;
  color: var(--text-muted);
}

.qr-card {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 8px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg-subtle);
}

.qr-image {
  display: block;
  width: 92px;
  height: 92px;
  border-radius: 4px;
}

.qr-caption {
  font-size: 0.7rem;
  font-weight: 600;
  color: var(--text-muted);
  text-align: center;
}

/* Sections */
.cv-section {
  margin-top: 22px;
}

.section-title {
  margin: 0 0 10px;
  padding-bottom: 4px;
  border-bottom: 1px solid var(--border);
  font-size: 0.95rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--accent);
}

.profile-summary {
  margin: 0;
  font-size: 0.93rem;
  color: var(--text-secondary);
}

/* Skills */
.skills-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.skill-card {
  padding: 12px 14px;
  background: var(--bg-subtle);
  border: 1px solid var(--border);
  border-radius: 6px;
}

.skill-card h3 {
  margin: 0 0 4px;
  font-size: 0.88rem;
  color: var(--text-primary);
}

.skill-card p {
  margin: 0;
  font-size: 0.84rem;
  color: var(--text-secondary);
}

/* Experience */
.exp-item {
  margin-bottom: 16px;
}

.exp-item:last-child {
  margin-bottom: 0;
}

.exp-header,
.exp-subrole {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
}

.exp-subrole {
  margin-top: 10px;
}

.exp-company {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
  color: var(--text-primary);
}

.exp-role {
  margin: 2px 0 0;
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--accent-strong);
}

.exp-period {
  flex-shrink: 0;
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--text-muted);
}

.exp-bullets,
.achievement-list {
  margin: 7px 0 0;
  padding-left: 18px;
  font-size: 0.89rem;
  color: var(--text-secondary);
}

.exp-bullets li,
.achievement-list li {
  margin-bottom: 5px;
}

.exp-bullets li:last-child,
.achievement-list li:last-child {
  margin-bottom: 0;
}

/* Achievements + Education */
.bottom-two-col {
  display: grid;
  grid-template-columns: 1.55fr 1fr;
  gap: 24px;
  align-items: start;
}

.edu-item h3 {
  margin: 0;
  font-size: 0.96rem;
  color: var(--text-primary);
}

.edu-meta {
  margin: 3px 0;
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--text-muted);
}

.edu-detail {
  margin: 0;
  font-size: 0.88rem;
  color: var(--text-secondary);
}

/* Selected Web Projects */
.projects-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
  flex-wrap: wrap;
}

.projects-head .section-title {
  flex: 1 1 auto;
}

.projects-note {
  font-size: 0.78rem;
  color: var(--text-muted);
}

.projects-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.project-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 16px;
  background: var(--bg-subtle);
  border: 1px solid var(--border);
  border-radius: 8px;
}

.project-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
  margin-bottom: 8px;
}

.project-top h3 {
  margin: 0;
  font-size: 0.95rem;
  color: var(--text-primary);
}

.project-badge {
  flex-shrink: 0;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--bg-badge);
  color: var(--accent);
  font-size: 0.72rem;
  font-weight: 700;
}

.project-card p {
  margin: 0 0 12px;
  font-size: 0.85rem;
  color: var(--text-secondary);
}

.project-card code {
  font-size: 0.79rem;
}

.project-link {
  font-size: 0.85rem;
  font-weight: 700;
}

@media (max-width: 760px) {
  .page-sheet {
    margin: 0;
    padding: 22px 18px;
    border-radius: 0;
    border-left: none;
    border-right: none;
    box-shadow: none;
  }

  .cv-header {
    flex-direction: column;
  }

  .skills-grid,
  .bottom-two-col,
  .projects-grid {
    grid-template-columns: 1fr;
  }

  .exp-header,
  .exp-subrole {
    flex-direction: column;
    gap: 2px;
  }
}
```

Create `cv/css/print.css`:

```css
@page {
  size: A4;
  margin: 11mm 13mm;
}

:root,
[data-theme="dark"] {
  --bg-canvas: #ffffff;
  --bg-sheet: #ffffff;
  --bg-subtle: #f8fafc;
  --text-primary: #111827;
  --text-secondary: #1f2937;
  --text-muted: #4b5563;
  --accent: #0f3d66;
  --accent-strong: #0d7377;
  --border: #cbd5e1;
}

html,
body {
  background: #ffffff !important;
  color: #111827 !important;
  font-size: 12.2px;
  line-height: 1.42;
}

.no-print {
  display: none !important;
}

.page-sheet {
  max-width: none;
  margin: 0;
  padding: 0;
  border: none;
  border-radius: 0;
  box-shadow: none;
  background: #ffffff !important;
}

a {
  color: #0f3d66;
  text-decoration: none;
}

.cv-header {
  padding-bottom: 12px;
  gap: 16px;
}

.candidate-name {
  font-size: 1.65rem;
}

.candidate-role {
  margin: 4px 0 8px;
  font-size: 0.92rem;
}

.contact-list {
  font-size: 0.84rem;
  gap: 4px 14px;
}

.qr-card {
  padding: 6px;
  background: #ffffff;
}

.qr-image {
  width: 78px;
  height: 78px;
}

.qr-caption {
  font-size: 0.65rem;
}

.cv-section {
  margin-top: 14px;
}

.section-title {
  margin-bottom: 7px;
  font-size: 0.88rem;
  break-after: avoid;
  page-break-after: avoid;
}

.profile-summary {
  font-size: 0.88rem;
}

.skills-grid {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.skill-card {
  padding: 8px 10px;
  break-inside: avoid;
  page-break-inside: avoid;
}

.skill-card h3 {
  font-size: 0.84rem;
}

.skill-card p {
  font-size: 0.8rem;
}

.exp-item {
  margin-bottom: 11px;
  break-inside: avoid;
  page-break-inside: avoid;
}

.exp-bullets,
.achievement-list {
  margin-top: 5px;
  font-size: 0.85rem;
}

.exp-bullets li,
.achievement-list li {
  margin-bottom: 3px;
}

.bottom-two-col {
  grid-template-columns: 1.6fr 1fr;
  gap: 16px;
  break-inside: avoid;
  page-break-inside: avoid;
}
```

- [ ] **Step 4: Run CSS test to verify it passes**

Run: `node --test cv/tests/cv-css.test.js`
Expected: PASS (`2` tests passing)

- [ ] **Step 5: Commit**

```bash
git add cv/css/style.css cv/css/print.css cv/tests/cv-css.test.js
git commit -m "feat(cv): add Light/Dark web stylesheet and A4 print CSS"
```

---

### Task 4: Interactive Controller (`cv/js/main.js`) & Unit Tests

**Files:**
- Create: `cv/js/main.js`
- Test: `cv/tests/cv-js.test.js`

**Interfaces:**
- Produces (exported for Node tests, auto-wired in browser):
  - `resolveInitialTheme(storage)` -> `'light' | 'dark'`
  - `applyTheme(doc, theme)` -> `void`
  - `toggleTheme(doc, storage)` -> `'light' | 'dark'`
  - `copyPortfolioUrl(nav, btn)` -> `Promise<boolean>`
  - `initCvPage(win, doc, storage, nav)` -> `void`

- [ ] **Step 1: Write the failing controller unit test**

Create `cv/tests/cv-js.test.js`:

```javascript
const test = require('node:test');
const assert = require('node:assert/strict');
const ctrl = require('../js/main.js');

function makeMockDoc() {
    const attrs = {};
    const labelEl = { textContent: '' };
    const iconEl = { textContent: '' };
    const themeBtn = {
        attrs: {},
        setAttribute(k, v) { this.attrs[k] = v; },
        querySelector(sel) {
            if (sel === '.theme-label') return labelEl;
            if (sel === '.theme-icon') return iconEl;
            return null;
        },
        addEventListener() {},
    };
    const copyBtn = { textContent: 'Copy Link', addEventListener() {} };
    const printBtn = { addEventListener() {} };

    return {
        documentElement: {
            setAttribute(k, v) { attrs[k] = v; },
            getAttribute(k) { return attrs[k] || null; },
        },
        getElementById(id) {
            if (id === 'theme-toggle') return themeBtn;
            if (id === 'copy-url-btn') return copyBtn;
            if (id === 'print-pdf-btn') return printBtn;
            return null;
        },
        _themeBtn: themeBtn,
        _labelEl: labelEl,
    };
}

function makeMockStorage(initial = {}) {
    const map = { ...initial };
    return {
        getItem(k) { return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null; },
        setItem(k, v) { map[k] = String(v); },
    };
}

test('resolveInitialTheme defaults to light and respects valid saved cv_theme', () => {
    assert.equal(ctrl.resolveInitialTheme(makeMockStorage()), 'light');
    assert.equal(ctrl.resolveInitialTheme(makeMockStorage({ cv_theme: 'dark' })), 'dark');
    assert.equal(ctrl.resolveInitialTheme(makeMockStorage({ cv_theme: 'invalid' })), 'light');
});

test('toggleTheme switches light <-> dark and persists to storage', () => {
    const doc = makeMockDoc();
    const storage = makeMockStorage();
    ctrl.applyTheme(doc, 'light');
    assert.equal(doc.documentElement.getAttribute('data-theme'), 'light');
    assert.equal(doc._labelEl.textContent, 'Dark Mode');

    const next = ctrl.toggleTheme(doc, storage);
    assert.equal(next, 'dark');
    assert.equal(doc.documentElement.getAttribute('data-theme'), 'dark');
    assert.equal(storage.getItem('cv_theme'), 'dark');
    assert.equal(doc._themeBtn.attrs['aria-pressed'], 'true');
    assert.equal(doc._labelEl.textContent, 'Light Mode');
});

test('copyPortfolioUrl copies canonical URL via clipboard API', async () => {
    let copied = '';
    const nav = {
        clipboard: {
            async writeText(txt) { copied = txt; },
        },
    };
    const btn = { textContent: 'Copy Link' };
    const ok = await ctrl.copyPortfolioUrl(nav, btn);
    assert.equal(ok, true);
    assert.equal(copied, 'https://portfolio.xuandai.space/');
    assert.equal(btn.textContent, 'Copied!');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test cv/tests/cv-js.test.js`
Expected: FAIL with `Cannot find module '../js/main.js'`

- [ ] **Step 3: Write `cv/js/main.js`**

Create `cv/js/main.js`:

```javascript
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    var api = factory();
    root.CvController = api;
    if (typeof document !== 'undefined') {
      document.addEventListener('DOMContentLoaded', function () {
        var storage = null;
        try {
          storage = root.localStorage;
        } catch (err) {
          storage = null;
        }
        api.initCvPage(root, document, storage, root.navigator);
      });
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  var THEME_KEY = 'cv_theme';
  var PORTFOLIO_URL = 'https://portfolio.xuandai.space/';

  function resolveInitialTheme(storage) {
    if (!storage) return 'light';
    try {
      var saved = storage.getItem(THEME_KEY);
      return saved === 'dark' ? 'dark' : 'light';
    } catch (err) {
      return 'light';
    }
  }

  function applyTheme(doc, theme) {
    var normalized = theme === 'dark' ? 'dark' : 'light';
    doc.documentElement.setAttribute('data-theme', normalized);
    var toggleBtn = doc.getElementById('theme-toggle');
    if (!toggleBtn) return;

    toggleBtn.setAttribute('aria-pressed', normalized === 'dark' ? 'true' : 'false');
    var label = toggleBtn.querySelector('.theme-label');
    var icon = toggleBtn.querySelector('.theme-icon');
    if (label) {
      label.textContent = normalized === 'dark' ? 'Light Mode' : 'Dark Mode';
    }
    if (icon) {
      icon.textContent = normalized === 'dark' ? '☀' : '☾';
    }
  }

  function toggleTheme(doc, storage) {
    var current = doc.documentElement.getAttribute('data-theme');
    var next = current === 'dark' ? 'light' : 'dark';
    applyTheme(doc, next);
    if (storage) {
      try {
        storage.setItem(THEME_KEY, next);
      } catch (err) {
        // Ignore storage quota / privacy mode errors
      }
    }
    return next;
  }

  async function copyPortfolioUrl(nav, btn) {
    if (!nav || !nav.clipboard || typeof nav.clipboard.writeText !== 'function') {
      return false;
    }
    try {
      await nav.clipboard.writeText(PORTFOLIO_URL);
      if (btn) {
        btn.textContent = 'Copied!';
        if (typeof setTimeout === 'function') {
          setTimeout(function () {
            btn.textContent = 'Copy Link';
          }, 1800);
        }
      }
      return true;
    } catch (err) {
      return false;
    }
  }

  function initCvPage(win, doc, storage, nav) {
    applyTheme(doc, resolveInitialTheme(storage));

    var themeBtn = doc.getElementById('theme-toggle');
    if (themeBtn) {
      themeBtn.addEventListener('click', function () {
        toggleTheme(doc, storage);
      });
    }

    var copyBtn = doc.getElementById('copy-url-btn');
    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        copyPortfolioUrl(nav, copyBtn);
      });
    }

    var printBtn = doc.getElementById('print-pdf-btn');
    if (printBtn && win && typeof win.print === 'function') {
      printBtn.addEventListener('click', function () {
        win.print();
      });
    }
  }

  return {
    resolveInitialTheme: resolveInitialTheme,
    applyTheme: applyTheme,
    toggleTheme: toggleTheme,
    copyPortfolioUrl: copyPortfolioUrl,
    initCvPage: initCvPage,
  };
});
```

- [ ] **Step 4: Run JS unit tests to verify they pass**

Run: `node --test cv/tests/*.test.js`
Expected: PASS (`6` tests across `qr.test.js`, `cv-html.test.js`, `cv-css.test.js`, `cv-js.test.js`)

- [ ] **Step 5: Commit**

```bash
git add cv/js/main.js cv/tests/cv-js.test.js
git commit -m "feat(cv): add theme switch, print trigger, and copy URL controller"
```

---

### Task 5: Nginx, Docker Compose, Docs Update & Live Deployment Verification

**Files:**
- Modify: `portfolio/docker-compose.yml:8-14`
- Modify: `portfolio/nginx.conf:19-47`
- Modify: `portfolio/readme.txt`
- Modify: `README.md`

**Interfaces:**
- Mounts `../cv:/usr/share/nginx/sites/cv:ro` into `portfolio-web-1`.
- Serves `cv/` at `/`, blocks `/docs/`, `/tests/`, `/scripts/`, and comments out `family-finance`.

- [ ] **Step 1: Update `portfolio/docker-compose.yml`**

Edit `portfolio/docker-compose.yml` to add `../cv:/usr/share/nginx/sites/cv:ro` and comment out the three `family-finance` volume mounts:

```yaml
services:
  portfolio-web-1:
    image: nginx:alpine
    container_name: portfolio-web-1
    restart: unless-stopped
    ports:
      - "127.0.0.1:8766:80"
    volumes:
      - ./nginx.conf:/etc/nginx/conf.d/default.conf:ro
      - ../cv:/usr/share/nginx/sites/cv:ro
      - ../bga:/usr/share/nginx/sites/bga:ro
      - ../film_dash:/usr/share/nginx/sites/film_dash:ro
      # - ../family-finance:/usr/share/nginx/sites/family-finance:ro
      # - /home/ubuntu/docker/family_finance_runtime/snapshots/snapshot.json:/usr/share/nginx/sites/family-finance/data/snapshot.json:ro
      # - /home/ubuntu/docker/family_finance_runtime/nginx/.htpasswd:/etc/nginx/family_finance.htpasswd:ro
```

- [ ] **Step 2: Update `portfolio/nginx.conf`**

Edit `portfolio/nginx.conf` to comment out `family-finance` locations, block internal `/docs/`, `/tests/`, `/scripts/` directories, and serve `cv/` at `location /`:

```nginx
server {
    listen 80;
    server_name _;

    location /bga/ {
        alias /usr/share/nginx/sites/bga/;
        index index.html;
    }

    location /film_dash/ {
        alias /usr/share/nginx/sites/film_dash/;
        index index.html;

        # Luôn revalidate với origin theo Last-Modified/ETag
        # Tránh browser/Cloudflare cache bản cũ (stats.js stale gây lỗi)
        add_header Cache-Control "no-cache";
    }

    # location /family-finance/ {
    #     alias /usr/share/nginx/sites/family-finance/;
    #     index index.html;
    #
    #     auth_basic "Family Finance";
    #     auth_basic_user_file /etc/nginx/family_finance.htpasswd;
    #     add_header Cache-Control "private, no-store" always;
    # }
    #
    # location ^~ /family-finance/pipeline/ {
    #     return 404;
    # }

    location /film_dash/api/ {
        proxy_pass http://film-dash-api:8000/api/;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }

    location /api/ {
        proxy_pass http://film-dash-api:8000/api/;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }

    location ~ ^/(docs|tests|scripts)/ {
        return 404;
    }

    location / {
        root /usr/share/nginx/sites/cv;
        index index.html;
        try_files $uri $uri/ =404;
        add_header Cache-Control "no-cache";
    }
}
```

- [ ] **Step 3: Update `portfolio/readme.txt` and `README.md`**

Update `portfolio/readme.txt` routes & dependencies:

```text
Dependencies: ../cv/, ../bga/ and ../film_dash/ directories must exist (bind-mounted read-only)
Routes:
  - portfolio.xuandai.space/            → ~/docker/webs/cv/
  - portfolio.xuandai.space/bga/        → ~/docker/webs/bga/
  - portfolio.xuandai.space/film_dash/  → ~/docker/webs/film_dash/
  (family-finance route commented out / on hold)
```

Update `README.md` lines 15–19 and lines 101–105 to reflect `/` serving `cv/` and `/family-finance/` disabled (commented out in `portfolio/nginx.conf`):

```markdown
    Portfolio -->|"/"| CV["cv/\nCV & Portfolio (Static + Print PDF)"]
    Portfolio -->|"/bga/"| BGA["bga/\nStatic HTML + Vanilla JS"]
    Portfolio -->|"/film_dash/"| FilmDash["film_dash/\nStatic HTML + Vanilla JS"]
    Portfolio -->|"/api/ & /film_dash/api/"| FilmAPI["film-dash-api:8000\n(FastAPI)"]
```

and in section `1. portfolio/`:

```markdown
- **Routing trong [`portfolio/nginx.conf`](portfolio/nginx.conf)**:
  - `/` → `../cv/` (trang CV & Portfolio chính, kèm `Cache-Control: no-cache`; chặn `/docs/`, `/tests/`, `/scripts/`)
  - `/bga/` → `../bga/`
  - `/film_dash/` → `../film_dash/` (kèm `Cache-Control: no-cache` để trình duyệt/CDN luôn revalidate file JS/CSS mới)
  - `/film_dash/api/` và `/api/` → `proxy_pass http://film-dash-api:8000/api/`
  - `/family-finance/` → tạm tắt (comment out trong `nginx.conf` và `docker-compose.yml`)
```

- [ ] **Step 4: Apply Docker Compose changes & verify live endpoints + test suites**

Run:
```bash
cd /home/ubuntu/docker/webs/portfolio && docker compose config -q && docker compose up -d
docker exec portfolio-web-1 nginx -t
curl -s -o /dev/null -w "/ -> %{http_code}\n" http://127.0.0.1:8766/
curl -s -o /dev/null -w "/assets/qr-portfolio.svg -> %{http_code}\n" http://127.0.0.1:8766/assets/qr-portfolio.svg
curl -s -o /dev/null -w "/bga/ -> %{http_code}\n" http://127.0.0.1:8766/bga/
curl -s -o /dev/null -w "/film_dash/ -> %{http_code}\n" http://127.0.0.1:8766/film_dash/
curl -s -o /dev/null -w "/family-finance/ -> %{http_code}\n" http://127.0.0.1:8766/family-finance/
curl -s -o /dev/null -w "/docs/ -> %{http_code}\n" http://127.0.0.1:8766/docs/
curl -s -o /dev/null -w "/tests/ -> %{http_code}\n" http://127.0.0.1:8766/tests/
curl -s -o /dev/null -w "/scripts/ -> %{http_code}\n" http://127.0.0.1:8766/scripts/
cd /home/ubuntu/docker/webs && node --test cv/tests/*.test.js bga/tests/presets-and-streaks.test.js
```

Expected:
- `nginx -t` succeeds (`syntax is ok`, `test is successful`).
- `/`, `/assets/qr-portfolio.svg`, `/bga/`, `/film_dash/` return `200`.
- `/family-finance/`, `/docs/`, `/tests/`, `/scripts/` return `404`.
- All Node unit tests pass.

- [ ] **Step 5: Commit**

```bash
git add portfolio/docker-compose.yml portfolio/nginx.conf portfolio/readme.txt README.md
git commit -m "feat(portfolio): mount cv site at root and comment out family-finance"
```
