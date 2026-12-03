const $ = (id) => document.getElementById(id);

const REASON_LABELS = {
  missing_category: "Thiếu nhóm chi",
  needs_classification: "Chưa rõ loại giao dịch",
  duplicate_conflict: "Nghi trùng Mess ID",
  unmatched_refund: "Hoàn tiền chưa ghép",
  invalid_amount: "Số tiền lỗi (#NUM!)",
  unknown_status: "Trạng thái chưa xác minh",
};

const DUE_STATUS_LABELS = {
  paid: ["Đã trả", "badge-good"],
  scheduled: ["Dự kiến", "badge-muted"],
  unpaid: ["Chưa trả", "badge-danger"],
};

const vndFormatter = new Intl.NumberFormat("vi-VN");
const formatVnd = (n) => (n == null || Number.isNaN(Number(n)) ? "—" : `${vndFormatter.format(Math.round(Number(n)))} ₫`);
const formatShortVnd = (n) => {
  const val = Math.abs(Number(n || 0));
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1).replace(".0", "")}tr`;
  if (val >= 1_000) return `${Math.round(val / 1_000)}k`;
  return String(Math.round(val));
};

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[ch]));
}

function currentMonthVN() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value;
  const m = parts.find((p) => p.type === "month")?.value;
  return `${y}-${m}`;
}

let SNAPSHOT = null;
let SELECTED_MONTH = "";

async function loadSnapshot() {
  $("loading-state").hidden = false;
  $("error-state").hidden = true;
  $("dashboard-content").hidden = true;

  try {
    const res = await fetch("./data/snapshot.json", { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data || !Array.isArray(data.available_months) || !data.months) {
      throw new Error("Cấu trúc snapshot JSON không hợp lệ.");
    }
    SNAPSHOT = data;

    const months = [...data.available_months].sort().reverse();
    const currentYm = currentMonthVN();
    SELECTED_MONTH = months.includes(currentYm)
      ? currentYm
      : (months.includes(data.default_month) ? data.default_month : months[0]);

    const sel = $("month-select");
    sel.innerHTML = months.map((m) => `<option value="${escapeHTML(m)}">${escapeHTML(m)}</option>`).join("");
    sel.value = SELECTED_MONTH;

    renderBanner(data);
    renderMonth(SELECTED_MONTH);

    $("loading-state").hidden = true;
    $("dashboard-content").hidden = false;
  } catch (err) {
    $("loading-state").hidden = true;
    $("error-message").textContent = `Không thể đọc snapshot báo cáo (${err.message}).`;
    $("error-state").hidden = false;
  }
}

function renderBanner(data) {
  const banner = $("status-banner");
  const messages = [];
  if (data.data_status && data.data_status !== "ok") {
    messages.push(`Dữ liệu đang dùng bản gần nhất (${data.data_status}).`);
  }
  const genTime = Date.parse(data.generated_at);
  if (Number.isFinite(genTime)) {
    const ageHours = (Date.now() - genTime) / 3_600_000;
    if (ageHours > 48) {
      messages.push(`Dữ liệu cập nhật cách đây ${Math.floor(ageHours)} giờ.`);
    }
  }
  if (!data.available_months?.length) {
    messages.push("Chưa có dữ liệu tháng nào.");
  }
  if (messages.length) {
    banner.textContent = messages.join(" ");
    banner.hidden = false;
  } else {
    banner.hidden = true;
  }
}

function renderMonth(ym) {
  const m = SNAPSHOT.months[ym];
  if (!m) return;

  $("overview-month-label").textContent = ym;
  $("stmt-month-label").textContent = ym;
  const updatedStr = new Date(SNAPSHOT.generated_at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
  $("meta-updated").textContent = `Cập nhật: ${updatedStr}`;

  // Khối 1: KPI
  $("kpi-net-spending").textContent = formatVnd(m.net_spending_vnd);
  const cmp = m.comparison;
  if (cmp) {
    const diff = m.net_spending_vnd - cmp.prev_period_spending_vnd;
    const sign = diff > 0 ? "+" : "";
    $("kpi-comparison").textContent = `${cmp.label}: ${sign}${formatVnd(diff)} (kỳ trước ${formatVnd(cmp.prev_period_spending_vnd)})`;
  } else {
    $("kpi-comparison").textContent = "";
  }

  if (m.budget_remaining_vnd == null) {
    $("kpi-budget-remaining").textContent = "Chưa đặt ngân sách";
    $("kpi-budget-note").textContent = "Cấu hình hạn mức nhóm trên VPS";
  } else {
    $("kpi-budget-remaining").textContent = formatVnd(m.budget_remaining_vnd);
    $("kpi-budget-note").textContent = m.budget_remaining_vnd < 0 ? "Đang vượt hạn mức các nhóm có ngân sách" : "Tổng còn lại của các nhóm đã đặt hạn mức";
  }

  const unpaidDue = (SNAPSHOT.upcoming_due_30d || []).filter((d) => d.status !== "paid");
  const dueTotal = unpaidDue.reduce((acc, d) => acc + (d.amount_vnd || 0), 0);
  $("kpi-due-30d").textContent = formatVnd(dueTotal);
  $("kpi-due-note").textContent = `${unpaidDue.length} khoản chưa trả / dự kiến trong 30 ngày`;

  $("kpi-review-excluded").textContent = `${m.needs_review_excluded_count} dòng`;
  $("kpi-review-note").textContent = `Giá trị chưa vào tổng: ${formatVnd(m.needs_review_excluded_vnd)}`;

  $("meta-sources").textContent = (SNAPSHOT.sources || []).join(" · ");
  $("meta-accounts").textContent = (SNAPSHOT.covered_accounts || []).join(" · ") || "—";

  const rec = SNAPSHOT.reconciliation;
  const recEl = $("meta-reconciliation");
  if (rec) {
    recEl.hidden = false;
    recEl.innerHTML = `<strong>Đối chiếu Report (${escapeHTML(rec.month)}):</strong> Sheet = ${escapeHTML(formatVnd(rec.report_total_vnd))} · Pipeline (phạm vi Report) = ${escapeHTML(formatVnd(rec.pipeline_report_scope_vnd))} · Chênh lệch = ${escapeHTML(formatVnd(rec.diff_report_scope_vnd))}. <span>${escapeHTML(rec.scope_note)}</span>`;
  } else {
    recEl.hidden = true;
  }

  // Khối 2: Categories & Budgets
  $("extra-flows").innerHTML = [
    `Chuyển nội bộ: <strong>${escapeHTML(formatVnd(m.internal_transfer_vnd))}</strong>`,
    `Trả thẻ: <strong>${escapeHTML(formatVnd(m.card_payment_vnd))}</strong>`,
    `Chi hộ: <strong>${escapeHTML(formatVnd(m.reimbursable_vnd))}</strong>`,
  ].map((html) => `<span class="flow-chip">${html}</span>`).join("");

  const catBody = $("category-tbody");
  if (!m.categories.length) {
    catBody.innerHTML = `<tr><td colspan="5" class="empty-cell">Chưa có khoản chi ghi nhận trong tháng ${escapeHTML(ym)}.</td></tr>`;
  } else {
    catBody.innerHTML = m.categories.map((c) => {
      const hasBudget = c.budget_vnd != null && c.budget_vnd > 0;
      const pct = hasBudget ? Math.min(100, Math.max(0, Math.round((c.actual_vnd / c.budget_vnd) * 100))) : 0;
      const statusBadge = !hasBudget
        ? `<span class="badge badge-muted">Chưa đặt ngân sách</span>`
        : c.over_budget
          ? `<span class="badge badge-danger">Vượt ${escapeHTML(formatVnd(Math.abs(c.remaining_vnd)))}</span>`
          : `<span class="badge badge-good">Còn ${escapeHTML(formatVnd(c.remaining_vnd))}</span>`;

      return `
        <tr>
          <td>${escapeHTML(c.category)}</td>
          <td class="num">${hasBudget ? escapeHTML(formatVnd(c.budget_vnd)) : `<span class="badge badge-muted">Chưa đặt ngân sách</span>`}</td>
          <td class="num">${escapeHTML(formatVnd(c.actual_vnd))}</td>
          <td class="num">${statusBadge}</td>
          <td>
            ${hasBudget ? `<div class="progress-track"><div class="progress-fill ${c.over_budget ? "over" : ""}" style="width:${pct}%"></div></div>` : "—"}
          </td>
        </tr>
      `;
    }).join("");
  }

  // Khối 3: 6-month Trend
  renderTrend(ym);

  // Khối 4: Due & Statements
  renderDueAndStatements(m);

  // Khối 5: Needs review
  populateReasonFilter(m.needs_review || []);
  renderReviewTable();
}

function renderTrend(selectedYm) {
  const allMonths = [...SNAPSHOT.available_months].sort();
  const idx = allMonths.indexOf(selectedYm);
  const start = Math.max(0, idx - 5);
  const windowMonths = allMonths.slice(start, idx + 1);
  const series = windowMonths.map((ym) => ({
    ym,
    total: SNAPSHOT.months[ym]?.net_spending_vnd || 0,
    categories: SNAPSHOT.months[ym]?.categories || [],
  }));
  const maxVal = Math.max(1, ...series.map((s) => s.total));

  $("trend-compare-note").textContent = SNAPSHOT.months[selectedYm]?.comparison?.label || "";
  $("trend-chart").innerHTML = series.map((s) => {
    const h = Math.max(4, Math.round((Math.max(0, s.total) / maxVal) * 120));
    return `
      <div class="trend-col">
        <span class="trend-val">${escapeHTML(formatShortVnd(s.total))}</span>
        <div class="trend-bar-wrap">
          <div class="trend-bar ${s.ym === selectedYm ? "active" : ""}" style="height:${h}px" title="${escapeHTML(s.ym)}: ${escapeHTML(formatVnd(s.total))}"></div>
        </div>
        <span class="trend-lbl">${escapeHTML(s.ym.slice(5))}/${escapeHTML(s.ym.slice(2, 4))}</span>
      </div>
    `;
  }).join("");

  const catTotals = new Map();
  for (const s of series) {
    for (const c of s.categories) {
      catTotals.set(c.category, (catTotals.get(c.category) || 0) + (c.actual_vnd || 0));
    }
  }
  const topCats = [...catTotals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  $("trend-top-cats").innerHTML = topCats.length
    ? topCats.map(([cat, total]) => `<div class="top-cat-row"><span>${escapeHTML(cat)}</span><strong>${escapeHTML(formatVnd(total))}</strong></div>`).join("")
    : `<p class="kpi-note">Chưa có dữ liệu nhóm chi trong 6 tháng.</p>`;
}

function renderDueAndStatements(m) {
  const dueItems = SNAPSHOT.upcoming_due_30d || [];
  $("due-list").innerHTML = dueItems.length
    ? dueItems.map((d) => {
        const [label, cls] = DUE_STATUS_LABELS[d.status] || ["Dự kiến", "badge-muted"];
        return `
          <li class="item-row">
            <div>
              <strong>${escapeHTML(d.title)}</strong>
              <span class="item-sub">Đến hạn: ${escapeHTML(d.due_date)} · ${escapeHTML(d.account_alias)}</span>
            </div>
            <div class="num">
              <div>${escapeHTML(formatVnd(d.amount_vnd))}</div>
              <span class="badge ${cls}">${escapeHTML(label)}</span>
            </div>
          </li>
        `;
      }).join("")
    : `<li class="item-row"><span class="kpi-note">Không có khoản có ngày đến hạn trong 30 ngày tới.</span></li>`;

  const missingDue = SNAPSHOT.missing_due_date_items || [];
  const missingBox = $("missing-due-box");
  if (missingDue.length) {
    missingBox.hidden = false;
    $("missing-due-list").innerHTML = missingDue.map((d) => `
      <li class="item-row">
        <div>
          <strong>${escapeHTML(d.title)}</strong>
          <span class="item-sub">Thiếu cấu hình ngày đến hạn</span>
        </div>
        <div class="num">${escapeHTML(formatVnd(d.amount_vnd))}</div>
      </li>
    `).join("");
  } else {
    missingBox.hidden = true;
  }

  const stmts = m.statements || [];
  $("statement-list").innerHTML = stmts.length
    ? stmts.map((s) => {
        const [label, cls] = DUE_STATUS_LABELS[s.status] || ["Dự kiến", "badge-muted"];
        return `
          <li class="item-row">
            <div>
              <strong>${escapeHTML(s.account_alias)}</strong>
              <span class="item-sub">Kỳ ${escapeHTML(s.statement_month)}${s.due_date ? ` · Hạn ${escapeHTML(s.due_date)}` : " · Chưa cấu hình ngày đến hạn"}</span>
            </div>
            <div class="num">
              <div>${escapeHTML(formatVnd(s.amount_vnd))}</div>
              <span class="badge ${cls}">${escapeHTML(label)}</span>
            </div>
          </li>
        `;
      }).join("")
    : `<li class="item-row"><span class="kpi-note">Chưa có phát sinh sao kê thẻ trong kỳ này.</span></li>`;
}

function populateReasonFilter(items) {
  const sel = $("filter-reason");
  const reasons = [...new Set(items.map((i) => i.review_reason))].sort();
  const prev = sel.value;
  sel.innerHTML = `<option value="">Tất cả lý do (${items.length})</option>` +
    reasons.map((r) => `<option value="${escapeHTML(r)}">${escapeHTML(REASON_LABELS[r] || r)}</option>`).join("");
  if (reasons.includes(prev)) sel.value = prev;
}

function renderReviewTable() {
  const m = SNAPSHOT.months[SELECTED_MONTH];
  const reasonFilter = $("filter-reason").value;
  const sourceFilter = $("filter-source").value;
  const items = (m?.needs_review || []).filter((i) =>
    (!reasonFilter || i.review_reason === reasonFilter) &&
    (!sourceFilter || i.source === sourceFilter)
  );

  const tbody = $("review-tbody");
  if (!items.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty-cell">Không có giao dịch cần duyệt phù hợp bộ lọc.</td></tr>`;
    return;
  }

  tbody.innerHTML = items.map((i) => `
    <tr>
      <td>${escapeHTML(i.transaction_date)}</td>
      <td>${escapeHTML(i.source.toUpperCase())} · ${escapeHTML(i.account_alias)}</td>
      <td>${escapeHTML(i.merchant_label)}</td>
      <td><span class="badge badge-warn">${escapeHTML(REASON_LABELS[i.review_reason] || i.review_reason)}</span></td>
      <td>${i.in_total ? `<span class="badge badge-muted">Đã vào tổng (Chưa phân loại)</span>` : `<span class="badge badge-danger">Chưa vào tổng</span>`}</td>
      <td class="num">${escapeHTML(formatVnd(i.amount_vnd))}</td>
    </tr>
  `).join("");
}

$("month-select").addEventListener("change", (e) => {
  SELECTED_MONTH = e.target.value;
  renderMonth(SELECTED_MONTH);
});
$("filter-reason").addEventListener("change", renderReviewTable);
$("filter-source").addEventListener("change", renderReviewTable);
$("btn-reload").addEventListener("click", loadSnapshot);

loadSnapshot();
