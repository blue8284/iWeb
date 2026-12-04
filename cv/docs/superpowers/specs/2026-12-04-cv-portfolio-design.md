# CV & Portfolio Website Design Specification

**Date:** 2026-12-04  
**Owner:** Nguyen Pham Xuan Dai  
**Target Domain:** `https://portfolio.xuandai.space/`  
**Target Role:** Data Analytics Senior Specialist — Prudential Vietnam Assurance Private Ltd. ([LinkedIn Job 4487219128](https://www.linkedin.com/jobs/view/4487219128/))

---

## 1. Goals & Constraints

1. **Primary Purpose:** Deploy a fast, zero-build personal CV & portfolio website at `https://portfolio.xuandai.space/` that:
   - Presents the candidate's real background tailored to Prudential Vietnam's *Data Analytics Senior Specialist* requirements without fabricating any experience, metrics, or credentials.
   - Embeds a crisp, self-contained **QR code** linking to `https://portfolio.xuandai.space/` (and offers a downloadable SVG QR file for external attachments).
   - Prints cleanly from the browser (`window.print()`) as a **2-page A4 ATS-friendly PDF** suitable for email job applications.
2. **Repository & Infrastructure Conventions:**
   - Strictly follow `webs/` zero-build architecture (Vanilla HTML, CSS, ES5/ES6 JS — no frameworks, no bundlers, no external runtime API dependencies for core CV rendering or QR generation).
   - Serve from `portfolio-web-1` (`nginx:alpine`, `127.0.0.1:8766 -> 80`).
3. **Privacy / Hold Constraint:**
   - **Exclude `family-finance` completely** from the portfolio content and navigation.
   - Comment out (do not delete) all `family-finance` configuration lines in `portfolio/nginx.conf` and `portfolio/docker-compose.yml` so the endpoint is disabled on web while keeping local files intact for future review.

---

## 2. Architecture & Deployment

### Directory Structure
```text
webs/
├── cv/
│   ├── index.html          # Semantic CV & portfolio markup (ATS-friendly document order)
│   ├── css/
│   │   ├── style.css       # Web layout, responsive design, Light/Dark CSS variables
│   │   └── print.css       # @media print rules forcing light A4 2-page PDF layout
│   ├── js/
│   │   └── main.js         # Theme switch (Light/Dark + localStorage), Print PDF, Copy URL, QR download
│   ├── assets/
│   │   └── qr-portfolio.svg # Deterministic local SVG QR code for https://portfolio.xuandai.space/
│   └── docs/
│       └── superpowers/
│           ├── specs/2026-12-04-cv-portfolio-design.md
│           └── plans/
└── portfolio/
    ├── docker-compose.yml  # Mount ../cv:/usr/share/nginx/sites/cv:ro; comment out family-finance mounts
    └── nginx.conf          # Serve cv/ at location /; block /docs/; comment out /family-finance/
```

### Nginx & Docker Routing Changes
- **`portfolio/docker-compose.yml`**:
  - Add volume mount: `../cv:/usr/share/nginx/sites/cv:ro`
  - Comment out the three `family-finance` volume mounts (`../family-finance`, `snapshot.json`, `.htpasswd`).
- **`portfolio/nginx.conf`**:
  - Replace `location / { return 404; }` with:
    - `location / { root /usr/share/nginx/sites/cv; index index.html; try_files $uri $uri/ =404; add_header Cache-Control "no-cache"; }`
    - `location ^~ /docs/ { return 404; }` (prevent internal spec/plan docs from being served publicly at `https://portfolio.xuandai.space/docs/`).
  - Comment out `location /family-finance/` and `location ^~ /family-finance/pipeline/` blocks.
  - Keep `/bga/`, `/film_dash/`, `/film_dash/api/`, and `/api/` unchanged.

---

## 3. Content Structure & Prudential JD Alignment

All content is presented in **English**, preserving 100% factual accuracy from the user's CV while aligning terminology with Prudential's JD pillars (*BAU Reporting & Analytics*, *Project-Based Analytics & BI*, *Business Partnership & Stakeholder Management*, *Data Governance & Quality Mindset*).

### Section Order (Single Semantic HTML Flow for Screen + ATS Print)
1. **Header & Identity**
   - Name: **NGUYEN PHAM XUAN DAI**
   - Headline: **Data Analyst | Reporting Automation, BI & Data Governance**
   - Contact strip: Phone (`037 608 8284`), Email (`xuandaial2@gmail.com`), LinkedIn (`linkedin.com/in/xuandai8284`), Portfolio Web (`portfolio.xuandai.space`).
   - QR Block (header right): Inline crisp SVG QR code encoding `https://portfolio.xuandai.space/` with micro-caption *"Scan for online portfolio"*.
2. **Professional Profile**
   - Concise 4-line executive summary highlighting 6+ years across retail and logistics: owning end-to-end BAU reporting, SQL extraction/reconciliation across Oracle DW & PostgreSQL CDP, Power BI semantic modeling & dashboarding, data standards/business rules documentation, and workflow automation (Excel VBA, Python, n8n). References **Microsoft DP-600 (Fabric Analytics Engineer Associate)** readiness for modern cloud/Fabric environments.
3. **Core Competencies (Skills)**
   - Grouped into 4 structured categories matching JD terminology:
     - **BI & Semantic Modeling:** Power BI, DAX, Power Query (M), KPI Design, Data Visualization.
     - **SQL, Data Engineering & Quality:** SQL (Oracle, PostgreSQL), ETL/ELT Pipelines, Data Extraction & Consolidation, Source-to-Report Reconciliation, Data Validation.
     - **Automation & Workflow Tooling:** Excel VBA, Advanced Excel, Python, Google Apps Script, n8n, MCP / AI Workflow Integration.
     - **Data Governance & Business Partnership:** Data Standards, Business Rules & Metric Definitions (ISO week logic, division mappings), Stakeholder Requirement Translation, Root-Cause Investigation.
4. **Professional Experience**
   - **Central Retail** — *Data Analyst* (`Oct 2020 – Present`)
     - End-to-end ownership of the Bipbip BAU data workflow (ingestion, validation, reconciliation, scheduled reporting delivery across business units).
     - Extract, transform, and consolidate Oracle Data Warehouse and PostgreSQL CDP datasets into weekly/monthly sales reporting by revenue, division, and channel.
     - Design and maintain Power BI dashboards and semantic models for retail KPIs, weekly sales trends, week-over-week comparisons, and regional performance.
     - Maintain data standards, business rules, and metric definitions (division mappings, ISO week logic, sales calculations) to ensure single-source-of-truth consistency.
     - Partner with cross-functional business and technical teams to investigate source-to-report discrepancies and strengthen data accuracy and reliability.
     - Build repeatable automated reporting tools (Excel VBA, Python) and recurring data-retrieval workflows (n8n integrations), reducing manual effort and ad-hoc dependencies.
   - **DB Schenker** — *New Production Introduction Leader* (`Oct 2019 – Sep 2020`) & *Junior – Senior Ground Controller (GC)* (`Jun 2018 – Sep 2019`)
     - Analyzed inbound/outbound operational data to deliver KPI reports and peak-season volume forecasts.
     - Built VBA automation tools for the Ground Controller team, reducing manual workload — recognized as **Star of Quarter (Apr 2019)**.
     - Standardized cross-department operational reporting workflows; managed customer dispatching schedules and inventory accuracy reviews.
   - **NIC International Logistics** (`Jun 2017 – May 2018`)
     - Coordinated with suppliers to control equipment quantity and quality, maintaining continuous distribution.
   - **AA Transport and Logistics** (`May 2016 – May 2017`)
     - Managed export shipments end-to-end from customs declaration to Certificates of Origin (COO) submission.
5. **Key Achievements & Certification**
   - **Microsoft DP-600 Certified** — Fabric Analytics Engineer Associate.
   - **Star of Quarter — DB Schenker Vietnam (Apr 2019)** — VBA reporting automation reducing manual effort and operating cost.
   - **ETL Pipeline Design** — Built structured ETL export model ensuring consistent schema across reporting layers.
   - **AI Workflow Integration** — Integrated LLM-based tools into data workflows via n8n and MCP, reducing manual data-retrieval dependency.
6. **Education**
   - **FTU2 – Foreign Trade University** (`Aug 2012 – Apr 2016`) — `Major: International Economic` (exact text from candidate CV).
7. **Selected Web Projects (Web-Only Showcase — hidden in `@media print`)**
   - Clearly tagged `.no-print` so the exported email PDF remains a clean 2-page CV without portfolio clutter.
   - Card 1: **Board Game Arena Analytics (`/bga/`)** — Client-side *Snowflake-lite* star-schema dashboard joining live CSV sheets (`fact_play`, `dim_user`, `dim_game`, `agg_player_game`), featuring streak tracking, head-to-head rivalries, and radar analysis.
   - Card 2: **Film Library & Analytics Dashboard (`/film_dash/`)** — Hybrid static + FastAPI/PostgreSQL analytics dashboard featuring interactive Chart.js waterfall, scatter cross-filtering, and search/browse views.

---

## 4. UI Design, Theme Switch, QR & Print PDF Behavior

### Web Interface (`style.css` + `main.js`)
- **Aesthetic Direction:** Corporate Editorial Analytics — clean typography (`Inter` + `Source Serif 4` or system fallback stack so offline/print never breaks), crisp hairline borders, subtle navy/slate (`#0f2942`) and teal (`#0d7377`) accents suited for financial services / insurance.
- **Top Utility Bar (`.no-print`):**
  - Left: Subtle brand indicator (`portfolio.xuandai.space`).
  - Right controls:
    1. **Theme Switch (`Light` / `Dark`):** Toggles `data-theme="dark"` on `<html>`, persists in `localStorage` (`cv_theme`), respects `prefers-color-scheme` only if no saved preference exists (defaulting to **Light**).
    2. **Copy URL:** Copies `https://portfolio.xuandai.space/` to clipboard with brief visual confirmation.
    3. **Download QR:** Triggers download of `assets/qr-portfolio.svg` (`xuandai-portfolio-qr.svg`) for standalone use.
    4. **Print / Save PDF:** Calls `window.print()`.
- **Responsive Layout:**
  - Desktop (`>= 900px`): Centered A4-proportioned paper sheet (`max-width: 900px`) with clean 2-column grid for Skills and Header+QR, single-column readable Experience timeline, and 2-column Selected Projects showcase at bottom.
  - Mobile (`< 900px`): Stacks gracefully to 1 column; utility bar wraps cleanly.

### Print / PDF Export (`print.css`)
- `@page { size: A4; margin: 12mm 14mm; }`
- Forces Light color tokens (`background: #ffffff`, `color: #111827`) regardless of whether Dark mode is active on screen.
- Hides `.no-print` elements (utility bar, Selected Projects section, external link buttons).
- Removes box-shadows and decorative card elevation; uses crisp 1px borders and compact spacing calibrated so the CV prints cleanly across **2 A4 pages**:
  - **Page 1 target:** Header (+ QR), Professional Profile, Core Competencies (2×2 grid), Central Retail Experience.
  - **Page 2 target:** DB Schenker, NIC International Logistics, AA Transport & Logistics, Key Achievements & Certification, Education.
- Uses `break-inside: avoid` / `page-break-inside: avoid` on individual job blocks, achievement items, and section headers (`break-after: avoid`) so no role or heading splits awkwardly across pages.
- Preserves clean selectable text and clickable hyperlinks (`mailto:`, `tel:`, `linkedin.com/in/xuandai8284`, `portfolio.xuandai.space`) in the generated PDF.

### QR Code Generation
- Generated deterministically into `cv/assets/qr-portfolio.svg` with an explicit white `#ffffff` quiet-zone background and dark `#111827` modules (so it remains scannable in both Light and Dark themes), and embedded via `<img src="assets/qr-portfolio.svg" ...>` in `index.html` so a single asset powers screen display, print PDF, and standalone SVG download.
- Payload: `https://portfolio.xuandai.space/` with standard quiet zone (`margin >= 4 modules`) and Error Correction Level `M` or `Q` so it scans reliably even when printed small (~22mm × 22mm) in the CV header.

---

## 5. Verification Plan

1. Validate `portfolio/nginx.conf` syntax via `nginx -t` inside `portfolio-web-1` (after container recreate/reload) and verify `docker compose config`.
2. Verify HTTP responses on `http://127.0.0.1:8766/`:
   - `/` returns `200 OK` serving `cv/index.html`.
   - `/bga/` and `/film_dash/` still return `200 OK`.
   - `/family-finance/` returns `404` (commented out).
   - `/docs/` returns `404` (blocked).
3. Decode `cv/assets/qr-portfolio.svg` programmatically (or verify QR payload) to confirm it resolves to `https://portfolio.xuandai.space/`.
4. Render `http://127.0.0.1:8766/` in headless Chromium (if available) to verify:
   - Light & Dark theme toggle works and persists.
   - Print-to-PDF (`page.pdf(format='A4', print_background=True)`) produces a clean **2-page** PDF with zero overflow, hidden `.no-print` sections, visible QR code, and selectable text.
