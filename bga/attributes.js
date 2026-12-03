// ═══════════════════════════════════════════════════
// Attributes Module — Player Performance by Game Attribute
// ═══════════════════════════════════════════════════

const attributesModule = {
    elements: {
        correlationContainer: null,
        radarContainer: null,
        statsContainer: null,
        radarCharts: [],
        corrChart: null,
        bucketChart: null
    },

    analysisState: {
        data: null,
        loaded: false,
        level: 'match', // 'match' | 'game'
        selectedAttr: 'complexity'
    },

    async init() {
        this.cacheElements();
        chartDefaults();
        await this.loadAnalysisData();
        await this.render();
        return this;
    },

    cacheElements() {
        this.elements.correlationContainer = document.getElementById('attributesCorrelation');
        this.elements.radarContainer = document.getElementById('attributesRadars');
        this.elements.statsContainer = document.getElementById('attributesStats');
    },

    async loadAnalysisData() {
        if (this.analysisState.loaded) return this.analysisState.data;
        this.analysisState.loaded = true;
        try {
            const resp = await fetch('./data/attr_analysis.json', { cache: 'no-cache' });
            if (resp.ok) {
                this.analysisState.data = await resp.json();
            }
        } catch (err) {
            console.warn('Could not load ./data/attr_analysis.json:', err.message);
        }
        return this.analysisState.data;
    },

    async render() {
        const filters = filtersModule.getFilters();
        // Ignore date range — show all-time data for analysis
        const allTimeFilters = { ...filters, dateFrom: '', dateTo: '' };
        const data = dataModule.getFilteredData(allTimeFilters);

        // Determine which players to show
        const allPlayers = dataModule.getUniquePlayers();
        const selectedPlayers = filters.players.length > 0
            ? allPlayers.filter(p => filters.players.includes(p.username))
            : allPlayers;

        // Render precomputed dim_game correlation section
        this.renderCorrelationSection(selectedPlayers);

        if (data.length === 0) {
            this.showNoData();
            return;
        }

        // Calculate attribute performance for each player
        const attrData = this.calculateAttributePerformance(data, selectedPlayers);

        // Render radar grid
        this.renderRadars(attrData);

        // Render game stats table
        this.renderGameStats(data, selectedPlayers);

        // Animate
        requestAnimationFrame(() => {
            animateStaggered('.attr-radar-cell, .corr-insight-card', 'animate-fade-in-up', 0.08);
        });
    },

    // ── Precomputed dim_game Correlation Visuals ──

    renderCorrelationSection(selectedPlayers) {
        const container = this.elements.correlationContainer;
        if (!container) return;

        if (this.elements.corrChart) {
            this.elements.corrChart.destroy();
            this.elements.corrChart = null;
        }
        if (this.elements.bucketChart) {
            this.elements.bucketChart.destroy();
            this.elements.bucketChart = null;
        }
        container.innerHTML = '';

        const analysis = this.analysisState.data;
        if (!analysis || !Array.isArray(analysis.players) || analysis.players.length === 0) {
            return;
        }

        const selectedUsernames = new Set(selectedPlayers.map(p => p.username));
        const players = analysis.players.filter(p =>
            selectedUsernames.size === 0 || selectedUsernames.has(p.username)
        );
        if (players.length === 0) return;

        const attrs = analysis.attributes || [];
        const audit = analysis.data_audit || {};
        const level = this.analysisState.level;
        const corrKey = level === 'game' ? 'game_correlations' : 'match_correlations';

        const section = document.createElement('div');
        section.className = 'attr-corr-section';

        // Header + Level Toggle + Run Date Badge
        const head = document.createElement('div');
        head.className = 'attr-corr-head';

        const formatRunTimestamp = (isoStr, runDateStr) => {
            if (isoStr) {
                const d = new Date(isoStr);
                if (!Number.isNaN(d.getTime())) {
                    const dd = String(d.getDate()).padStart(2, '0');
                    const mm = String(d.getMonth() + 1).padStart(2, '0');
                    const yyyy = d.getFullYear();
                    const hh = String(d.getHours()).padStart(2, '0');
                    const min = String(d.getMinutes()).padStart(2, '0');
                    return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
                }
            }
            return runDateStr || 'N/A';
        };

        const runLabel = formatRunTimestamp(analysis.generated_at, analysis.run_date);
        const snapCount = analysis.snapshot_count || 1;

        const titleWrap = document.createElement('div');
        titleWrap.className = 'bento-title-group';
        titleWrap.innerHTML = `
            <span class="bento-kicker">DIM_GAME CORRELATION · N = 4 PLAYERS</span>
            <h3 class="bento-heading">Tương quan Thứ hạng vs Thuộc tính Game</h3>
            <div class="attr-run-meta-row">
                <span class="attr-run-badge" title="Generated at ${analysis.generated_at || ''}">📅 Ngày chạy báo cáo: <strong>${runLabel}</strong></span>
                <span class="bento-meta-note">
                    ${audit.valid_multiplayer_rows || 0} lượt 2–4P (${audit.date_from || ''} → ${audit.date_to || ''})
                    · Chuẩn hóa hạng 0–100% · ${snapCount} snapshot lưu trữ
                </span>
            </div>
        `;

        const toggleWrap = document.createElement('div');
        toggleWrap.className = 'attr-level-toggle';
        toggleWrap.innerHTML = `
            <button type="button" class="attr-toggle-btn ${level === 'match' ? 'active' : ''}" data-level="match" title="Tính trên từng ván chơi">Theo ván (Match)</button>
            <button type="button" class="attr-toggle-btn ${level === 'game' ? 'active' : ''}" data-level="game" title="Mỗi tựa game (≥3 ván) tính 1 điểm bằng nhau">Theo game (Game)</button>
        `;
        toggleWrap.querySelectorAll('button').forEach(btn => {
            btn.addEventListener('click', () => {
                this.analysisState.level = btn.dataset.level;
                this.renderCorrelationSection(selectedPlayers);
            });
        });

        head.appendChild(titleWrap);
        head.appendChild(toggleWrap);
        section.appendChild(head);

        // Disclaimer / Audit bar
        const auditBar = document.createElement('div');
        auditBar.className = 'attr-audit-bar';
        const missingList = [
            ...(audit.missing_from_dim_game || []),
            ...((audit.missing_attr_in_dim_game || []).map(x => x.game))
        ];
        const missingNote = missingList.length > 0
            ? ` · Thiếu metadata dim_game: ${missingList.join(', ')}`
            : '';
        auditBar.textContent = `ℹ️ ${analysis.methodology?.disclaimer || ''}${missingNote}`;
        section.appendChild(auditBar);

        // Grid: Matrix Heatmap (left) + Diverging Bar Chart (right)
        const topGrid = document.createElement('div');
        topGrid.className = 'attr-corr-grid';

        // 1) Heatmap table
        const matrixCard = document.createElement('div');
        matrixCard.className = 'bento-panel attr-matrix-card';
        matrixCard.innerHTML = `
            <div class="attr-card-subhead">
                <strong>Ma trận Spearman ρ (${level === 'game' ? 'Game-level' : 'Match-level'})</strong>
                <span>Dương (+): chỉ số cao → hạng cao · Âm (−): chỉ số cao → dễ tụt hạng · * p &lt; 0.05</span>
            </div>
        `;

        const table = document.createElement('table');
        table.className = 'attr-corr-table';
        const thead = document.createElement('thead');
        const hr = document.createElement('tr');
        hr.innerHTML = '<th>Thành viên</th><th>TB Perf</th>' +
            attrs.map(a => `<th title="${a.en} (${a.scale})">${this.ATTR_ICONS[a.key] || ''} ${a.label}</th>`).join('');
        thead.appendChild(hr);
        table.appendChild(thead);

        const tbody = document.createElement('tbody');
        players.forEach(p => {
            const tr = document.createElement('tr');
            const nameTd = document.createElement('td');
            nameTd.className = 'corr-player-cell';
            nameTd.innerHTML = `<span class="chip-dot" style="background:${p.fav_color}"></span><span>${p.display_name}</span>`;
            tr.appendChild(nameTd);

            const baseTd = document.createElement('td');
            baseTd.className = 'corr-base-cell';
            baseTd.textContent = `${p.baseline_perf_pct.toFixed(1)}%`;
            baseTd.title = `${p.total_plays} ván · Win ${p.baseline_win_pct}% · Last ${p.baseline_last_pct}%`;
            tr.appendChild(baseTd);

            attrs.forEach(a => {
                const c = (p[corrKey] && p[corrKey][a.key]) || {};
                const rho = c.spearman_rho;
                const pVal = c.spearman_p;
                const td = document.createElement('td');
                td.className = 'corr-heat-cell';
                if (rho === null || rho === undefined) {
                    td.textContent = '—';
                } else {
                    const sig = pVal !== null && pVal !== undefined && pVal < 0.05 ? '*' : '';
                    td.textContent = `${rho >= 0 ? '+' : ''}${rho.toFixed(2)}${sig}`;
                    const intensity = Math.min(0.45, Math.abs(rho) * (level === 'game' ? 0.55 : 1.8));
                    if (rho > 0.02) {
                        td.style.background = `rgba(34, 197, 94, ${intensity.toFixed(2)})`;
                    } else if (rho < -0.02) {
                        td.style.background = `rgba(239, 68, 68, ${intensity.toFixed(2)})`;
                    }
                    if (sig) td.classList.add('is-significant');
                    td.title = `${p.display_name} × ${a.label}\nSpearman ρ = ${rho >= 0 ? '+' : ''}${rho.toFixed(3)} (p=${pVal ?? 'n/a'})\nPearson r = ${c.pearson_r ?? 'n/a'}\nMẫu: ${c.n_obs} (${c.n_games} game) · Độ tin cậy: ${c.confidence}`;
                }
                tr.appendChild(td);
            });
            tbody.appendChild(tr);
        });
        table.appendChild(tbody);
        matrixCard.appendChild(table);
        topGrid.appendChild(matrixCard);

        // 2) Diverging Correlation Chart
        const chartCard = document.createElement('div');
        chartCard.className = 'bento-panel attr-chart-card';
        chartCard.innerHTML = `
            <div class="attr-card-subhead">
                <strong>Biểu đồ Hướng tác động (Spearman ρ)</strong>
                <span>So sánh mức nhạy của 4 thành viên theo thuộc tính</span>
            </div>
            <div class="attr-mini-canvas-wrap"><canvas id="attrCorrCanvas"></canvas></div>
        `;
        topGrid.appendChild(chartCard);
        section.appendChild(topGrid);

        // 3) Low / Mid / High Bucketed Profile Chart
        const bucketCard = document.createElement('div');
        bucketCard.className = 'bento-panel attr-bucket-card';
        const selAttr = this.analysisState.selectedAttr;
        const bucketHead = document.createElement('div');
        bucketHead.className = 'attr-bucket-head';
        bucketHead.innerHTML = `
            <div class="attr-card-subhead">
                <strong>Phong độ theo Mức Thuộc tính (Low → Mid → High)</strong>
                <span>Điểm chuẩn hóa 0–100% (100% = Nhất, 0% = Chót) để tránh lệch cỡ bàn 2P/3P/4P</span>
            </div>
        `;
        const attrPills = document.createElement('div');
        attrPills.className = 'attr-pill-bar';
        attrs.forEach(a => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `attr-pill-btn${selAttr === a.key ? ' active' : ''}`;
            btn.textContent = `${this.ATTR_ICONS[a.key] || ''} ${a.label}`;
            btn.addEventListener('click', () => {
                this.analysisState.selectedAttr = a.key;
                this.renderCorrelationSection(selectedPlayers);
            });
            attrPills.appendChild(btn);
        });
        bucketHead.appendChild(attrPills);
        bucketCard.appendChild(bucketHead);

        const bucketWrap = document.createElement('div');
        bucketWrap.className = 'attr-bucket-canvas-wrap';
        bucketWrap.innerHTML = '<canvas id="attrBucketCanvas"></canvas>';
        bucketCard.appendChild(bucketWrap);
        section.appendChild(bucketCard);

        // 4) Player Insights & Outliers Cards
        const insightGrid = document.createElement('div');
        insightGrid.className = 'corr-insights-grid';
        players.forEach(p => {
            const card = document.createElement('article');
            card.className = 'corr-insight-card';
            card.style.setProperty('--stat-accent', p.fav_color);

            const overList = (p.outliers?.overperforming || [])
                .map(g => `<span class="outlier-pill is-up" title="Thực tế ${g.actual_perf_pct}% vs kỳ vọng ${g.expected_perf_pct}% (${g.plays} ván)">+${g.residual_pct}% ${g.game}</span>`)
                .join('');
            const underList = (p.outliers?.underperforming || [])
                .map(g => `<span class="outlier-pill is-down" title="Thực tế ${g.actual_perf_pct}% vs kỳ vọng ${g.expected_perf_pct}% (${g.plays} ván)">${g.residual_pct}% ${g.game}</span>`)
                .join('');

            card.innerHTML = `
                <div class="corr-insight-top">
                    <span class="corr-insight-name"><i class="chip-dot" style="background:${p.fav_color}"></i>${p.display_name}</span>
                    <span class="corr-insight-meta">${p.baseline_perf_pct.toFixed(1)}% Perf · ${p.baseline_win_pct.toFixed(1)}% Win · ${p.total_plays} ván</span>
                </div>
                <ul class="corr-insight-list">
                    ${(p.insights || []).map(txt => `<li>${txt}</li>`).join('')}
                </ul>
                <div class="corr-outlier-rows">
                    ${overList ? `<div class="outlier-group"><span class="outlier-lbl">Game tủ:</span>${overList}</div>` : ''}
                    ${underList ? `<div class="outlier-group"><span class="outlier-lbl">Kỵ rơ:</span>${underList}</div>` : ''}
                </div>
            `;
            insightGrid.appendChild(card);
        });
        section.appendChild(insightGrid);

        // 5) Rolling Window Maturity / Evolution Table (All-Time vs 90D vs 30D)
        if (players.some(p => p.windows && p.windows.all_time)) {
            const winCard = document.createElement('div');
            winCard.className = 'bento-panel attr-window-card';
            winCard.innerHTML = `
                <div class="attr-card-subhead">
                    <strong>📈 Theo dõi Thay đổi &amp; Độ ổn định (All-Time → 90 ngày → 30 ngày gần nhất)</strong>
                    <span>So sánh điểm chuẩn hóa (Perf %) &amp; độ dao động (Std) theo mốc dữ liệu mới nhất (${audit.date_to || ''}) · Dữ liệu chuỗi thời gian lưu tại <code>data/player_evolution.csv</code></span>
                </div>
            `;
            const wTable = document.createElement('table');
            wTable.className = 'attr-corr-table attr-window-table';
            wTable.innerHTML = `
                <thead>
                    <tr>
                        <th>Thành viên</th>
                        <th>All-Time (Perf ± Std)</th>
                        <th>90 ngày gần nhất</th>
                        <th>30 ngày gần nhất</th>
                        <th>Biến động 30D vs TB</th>
                    </tr>
                </thead>
            `;
            const wBody = document.createElement('tbody');
            players.forEach(p => {
                const wAll = p.windows?.all_time;
                const w90 = p.windows?.last_90d;
                const w30 = p.windows?.last_30d;
                const tr = document.createElement('tr');

                const fmtW = (w) => w ? `${w.perf_pct.toFixed(1)}% <span class="w-sub">(${w.plays}v · ±${w.perf_std_pct.toFixed(0)})</span>` : '—';
                let deltaHtml = '—';
                if (wAll && w30 && w30.plays >= 3) {
                    const diff = w30.perf_pct - wAll.perf_pct;
                    const cls = diff >= 2 ? 'is-up' : (diff <= -2 ? 'is-down' : 'is-flat');
                    deltaHtml = `<span class="window-delta ${cls}">${diff >= 0 ? '+' : ''}${diff.toFixed(1)}%</span>`;
                } else if (w30 && w30.plays > 0) {
                    deltaHtml = `<span class="w-sub">Mẫu ít (${w30.plays}v)</span>`;
                }

                tr.innerHTML = `
                    <td class="corr-player-cell"><span class="chip-dot" style="background:${p.fav_color}"></span><span>${p.display_name}</span></td>
                    <td class="mono-cell">${fmtW(wAll)}</td>
                    <td class="mono-cell">${fmtW(w90)}</td>
                    <td class="mono-cell">${fmtW(w30)}</td>
                    <td class="mono-cell">${deltaHtml}</td>
                `;
                wBody.appendChild(tr);
            });
            wTable.appendChild(wBody);
            winCard.appendChild(wTable);
            section.appendChild(winCard);
        }

        container.appendChild(section);

        // Render Chart.js instances
        requestAnimationFrame(() => {
            const corrCanvas = document.getElementById('attrCorrCanvas');
            if (corrCanvas) {
                this.elements.corrChart = new Chart(corrCanvas, {
                    type: 'bar',
                    data: {
                        labels: attrs.map(a => a.label),
                        datasets: players.map(p => ({
                            label: p.display_name,
                            data: attrs.map(a => p[corrKey]?.[a.key]?.spearman_rho ?? 0),
                            backgroundColor: hexToRgba(p.fav_color, 0.78),
                            borderColor: p.fav_color,
                            borderWidth: 1,
                            borderRadius: 4
                        }))
                    },
                    options: {
                        indexAxis: 'y',
                        responsive: true,
                        maintainAspectRatio: false,
                        scales: {
                            x: {
                                suggestedMin: level === 'game' ? -0.8 : -0.25,
                                suggestedMax: level === 'game' ? 0.8 : 0.25,
                                grid: { color: theme.colors.border },
                                ticks: { color: theme.colors.textLight, font: { size: 10 } }
                            },
                            y: {
                                grid: { display: false },
                                ticks: { color: theme.colors.text, font: { size: 11, weight: '600' } }
                            }
                        },
                        plugins: {
                            legend: {
                                position: 'top',
                                labels: { usePointStyle: true, boxWidth: 8, font: { size: 11 } }
                            },
                            tooltip: {
                                callbacks: {
                                    label: ctx => `${ctx.dataset.label}: ρ = ${ctx.parsed.x >= 0 ? '+' : ''}${ctx.parsed.x.toFixed(3)}`
                                }
                            }
                        }
                    }
                });
            }

            const bucketCanvas = document.getElementById('attrBucketCanvas');
            if (bucketCanvas) {
                const bucketOrder = ['low', 'mid', 'high'];
                const bucketLabels = bucketOrder.map(bkey => {
                    for (const p of players) {
                        const b = p.buckets?.[selAttr]?.[bkey];
                        if (b?.label) return b.label;
                    }
                    return bkey.toUpperCase();
                });

                this.elements.bucketChart = new Chart(bucketCanvas, {
                    type: 'bar',
                    data: {
                        labels: bucketLabels,
                        datasets: players.map(p => ({
                            label: p.display_name,
                            data: bucketOrder.map(bkey => p.buckets?.[selAttr]?.[bkey]?.avg_perf_pct ?? null),
                            backgroundColor: hexToRgba(p.fav_color, 0.78),
                            borderColor: p.fav_color,
                            borderWidth: 1.5,
                            borderRadius: 5
                        }))
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        scales: {
                            y: {
                                min: 0,
                                max: 100,
                                title: { display: true, text: 'Avg Perf Score (%)', color: theme.colors.textLight, font: { size: 11 } },
                                grid: { color: theme.colors.border },
                                ticks: { color: theme.colors.textLight, callback: v => `${v}%` }
                            },
                            x: {
                                grid: { display: false },
                                ticks: { color: theme.colors.text, font: { size: 11, weight: '600' } }
                            }
                        },
                        plugins: {
                            legend: {
                                position: 'top',
                                labels: { usePointStyle: true, boxWidth: 8, font: { size: 11 } }
                            },
                            tooltip: {
                                callbacks: {
                                    label: ctx => {
                                        const p = players[ctx.datasetIndex];
                                        const bkey = bucketOrder[ctx.dataIndex];
                                        const b = p?.buckets?.[selAttr]?.[bkey];
                                        if (!b) return `${ctx.dataset.label}: N/A`;
                                        const sign = b.delta_vs_baseline_pct >= 0 ? '+' : '';
                                        return `${ctx.dataset.label}: ${b.avg_perf_pct}% Perf (${sign}${b.delta_vs_baseline_pct}% vs TB) · Win ${b.win_rate_pct}% · ${b.plays} ván (${b.distinct_games} game)`;
                                    }
                                }
                            }
                        }
                    }
                });
            }
        });
    },

    // ── Attributes: 4 radar dimensions + duration icon/label ──

    ATTRIBUTES: ['complexity', 'strategy', 'luck', 'interaction'],
    ATTR_LABELS: {
        complexity: 'Complexity',
        strategy: 'Strategy',
        luck: 'Luck',
        interaction: 'Interaction',
        avg_duration: 'Duration'
    },
    ATTR_ICONS: {
        complexity: '🧩',
        strategy: '♟️',
        luck: '🎲',
        interaction: '🤝',
        avg_duration: '⏱️'
    },

    // ── Calculate per-player performance per attribute ──

    calculateAttributePerformance(data, players) {
        const maxRankOverall = data.reduce((max, r) => Math.max(max, parseInt(r.rank) || 0), 0);

        return players.map(player => {
            const playerData = data.filter(r => r.name === player.username);
            if (playerData.length === 0) return null;

            // Overall avg rank
            const overallAvgRank = this.avg(playerData.map(r => parseInt(r.rank)));

            // Per-attribute scores
            const scores = {};
            this.ATTRIBUTES.forEach(attr => {
                // Group games by attribute level (1-5)
                const byLevel = {};
                playerData.forEach(r => {
                    const val = parseInt(r[attr]);
                    if (val >= 1 && val <= 5) {
                        if (!byLevel[val]) byLevel[val] = [];
                        byLevel[val].push(parseInt(r.rank));
                    }
                });

                // Mid-to-high games (level 3-5)
                const midHigh = [];
                const low = [];
                Object.entries(byLevel).forEach(([level, ranks]) => {
                    const lvl = parseInt(level);
                    if (lvl >= 3) midHigh.push(...ranks);
                    else low.push(...ranks);
                });

                const avgMidHigh = midHigh.length >= 2 ? this.avg(midHigh) : null;
                const avgLow = low.length >= 2 ? this.avg(low) : null;
                const gamesMidHigh = midHigh.length;

                // Performance score (0-100): how well does player rank
                // in games heavy on this attribute?
                let score = null;
                let displayRank = null;

                if (avgMidHigh !== null) {
                    displayRank = avgMidHigh;
                    // Normalize: 1st place = 100, last = 0
                    const denominator = (maxRankOverall > 1) ? (maxRankOverall - 1) : 1;
                    score = Math.max(0, (1 - (avgMidHigh - 1) / denominator)) * 100;
                }

                // Differential: how much better/worse vs overall
                let diff = null;
                if (avgMidHigh !== null && overallAvgRank !== null) {
                    diff = overallAvgRank - avgMidHigh; // positive = better at high-attr games
                }

                scores[attr] = {
                    avgRank: displayRank,
                    avgLow,
                    avgMidHigh,
                    diff,
                    score,
                    games: gamesMidHigh,
                    byLevel
                };
            });

            return {
                username: player.username,
                display_name: player.display_name,
                fav_color: player.fav_color,
                overallAvgRank,
                scores,
                totalGames: playerData.length
            };
        }).filter(Boolean);
    },

    avg(arr) {
        return arr.reduce((s, v) => s + v, 0) / arr.length;
    },

    // ── Render Radar Grid ─────────────────────────

    renderRadars(attrData) {
        if (!this.elements.radarContainer) return;

        // Destroy previous charts
        if (this.elements.radarCharts.length) {
            this.elements.radarCharts.forEach(c => c.destroy());
            this.elements.radarCharts = [];
        }

        this.elements.radarContainer.innerHTML = '';

        if (attrData.length === 0) {
            this.elements.radarContainer.appendChild(
                createEmptyState('📡', 'Not enough data for attribute analysis.')
            );
            return;
        }

        // Section header
        const title = document.createElement('h2');
        title.textContent = 'Performance by Game Attribute';
        title.style.cssText = `
            font-size: var(--font-size-base);
            font-weight: var(--font-weight-semibold);
            margin-bottom: var(--spacing-sm);
            color: var(--color-text);
        `;
        this.elements.radarContainer.appendChild(title);

        const subtitle = document.createElement('p');
        subtitle.textContent = 'Radar shows avg rank in medium-to-high attribute games (≥3). Higher area = better performance.';
        subtitle.style.cssText = `
            font-size: var(--font-size-xs);
            color: var(--color-text-muted);
            margin-bottom: var(--spacing-lg);
        `;
        this.elements.radarContainer.appendChild(subtitle);

        // Build grid
        const cols = Math.min(attrData.length, 3);
        const grid = document.createElement('div');
        grid.className = 'attr-radar-grid';
        grid.style.cssText = `
            display: grid;
            grid-template-columns: repeat(${cols}, 1fr);
            gap: var(--spacing-lg);
            margin-bottom: var(--spacing-xl);
        `;

        attrData.forEach(pd => {
            const cell = document.createElement('div');
            cell.className = 'attr-radar-cell';
            cell.style.cssText = `
                background: var(--color-card);
                border: 1px solid var(--color-border);
                border-radius: var(--radius-lg);
                padding: var(--spacing-md);
            `;

            // Header: player name + overall avg rank
            const header = document.createElement('div');
            header.style.cssText = `
                display: flex;
                justify-content: space-between;
                align-items: center;
                margin-bottom: var(--spacing-sm);
            `;

            const name = document.createElement('span');
            name.textContent = pd.display_name;
            name.style.cssText = `
                color: ${pd.fav_color};
                font-size: var(--font-size-sm);
                font-weight: var(--font-weight-semibold);
            `;

            const badge = document.createElement('span');
            badge.textContent = `Avg Rank ${pd.overallAvgRank.toFixed(2)}`;
            badge.style.cssText = `
                font-size: 10px;
                color: var(--color-text-muted);
                background: var(--color-neutral);
                padding: 2px 8px;
                border-radius: 999px;
                border: 1px solid var(--color-border-light);
            `;

            header.appendChild(name);
            header.appendChild(badge);
            cell.appendChild(header);

            // Small stat row showing games per attribute
            const statRow = document.createElement('div');
            statRow.style.cssText = `
                display: flex;
                gap: var(--spacing-sm);
                margin-bottom: var(--spacing-sm);
                font-size: 9px;
                color: var(--color-text-muted);
                flex-wrap: wrap;
            `;
            this.ATTRIBUTES.forEach(attr => {
                const s = pd.scores[attr];
                if (s && s.games >= 2) {
                    const pill = document.createElement('span');
                    pill.style.cssText = `
                        background: var(--color-primary-subtle);
                        padding: 1px 6px;
                        border-radius: 4px;
                    `;
                    pill.textContent = `${this.ATTR_ICONS[attr]} ${s.avgRank?.toFixed(2)} (${s.games}g)`;
                    statRow.appendChild(pill);
                }
            });
            cell.appendChild(statRow);

            // Canvas
            const canvas = document.createElement('canvas');
            canvas.style.maxHeight = '220px';
            canvas.style.maxWidth = '280px';
            canvas.style.margin = '0 auto';
            cell.appendChild(canvas);

            grid.appendChild(cell);
        });

        this.elements.radarContainer.appendChild(grid);

        // Create chart instances after layout
        requestAnimationFrame(() => {
            const canvases = grid.querySelectorAll('canvas');
            attrData.forEach((pd, i) => {
                if (canvases[i]) {
                    const chart = this.createRadarChart(canvases[i], pd);
                    this.elements.radarCharts.push(chart);
                }
            });
        });
    },

    createRadarChart(canvas, playerData) {
        const labels = this.ATTRIBUTES.map(a => this.ATTR_LABELS[a]);
        const data = this.ATTRIBUTES.map(attr => {
            const s = playerData.scores[attr];
            return (s && s.score !== null) ? s.score : null;
        });

        // Find how many valid axes
        const hasData = data.some(d => d !== null);
        if (!hasData) return null;

        return new Chart(canvas, {
            type: 'radar',
            data: {
                labels,
                datasets: [{
                    label: playerData.display_name,
                    data,
                    backgroundColor: hexToRgba(playerData.fav_color, 0.12),
                    borderColor: playerData.fav_color,
                    borderWidth: 2,
                    pointBackgroundColor: playerData.fav_color,
                    pointBorderColor: '#fff',
                    pointBorderWidth: 1.5,
                    pointRadius: 4,
                    pointHoverRadius: 6
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: true,
                scales: {
                    r: {
                        beginAtZero: true,
                        max: 100,
                        min: 0,
                        ticks: {
                            stepSize: 25,
                            color: theme.colors.textLight,
                            backdropColor: 'transparent',
                            font: { size: 8 }
                        },
                        grid: {
                            color: theme.colors.border
                        },
                        angleLines: {
                            color: theme.colors.border,
                            lineWidth: 1
                        },
                        pointLabels: {
                            color: theme.colors.text,
                            font: { size: 10, weight: '500' }
                        }
                    }
                },
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        backgroundColor: 'rgba(15, 23, 42, 0.92)',
                        titleColor: '#f8fafc',
                        bodyColor: '#e2e8f0',
                        borderColor: 'rgba(59, 130, 246, 0.2)',
                        borderWidth: 1,
                        padding: 10,
                        cornerRadius: 6,
                        callbacks: {
                            label: ctx => {
                                const attr = this.ATTRIBUTES[ctx.dataIndex];
                                const s = playerData.scores[attr];
                                if (!s || s.games < 2) {
                                    return `${ctx.label}: Not enough data`;
                                }
                                const diffStr = s.diff !== null
                                    ? ` (${s.diff >= 0 ? '+' : ''}${s.diff.toFixed(2)} vs overall)`
                                    : '';
                                return `${ctx.label}: Avg Rank ${s.avgRank.toFixed(2)}${diffStr} · ${s.games} games`;
                            }
                        }
                    }
                }
            }
        });
    },

    // ── Game Stats Table ───────────────────────────

    renderGameStats(data, players) {
        if (!this.elements.statsContainer) return;

        this.elements.statsContainer.innerHTML = '';

        // Build player lookup
        const playerMap = {};
        players.forEach(p => { playerMap[p.username] = p; });

        // Group data by game
        const byGame = {};
        data.forEach(r => {
            const game = r['game name'];
            if (!byGame[game]) byGame[game] = [];
            byGame[game].push(r);
        });

        const gameNames = Object.keys(byGame).sort();

        if (gameNames.length === 0) {
            this.elements.statsContainer.appendChild(
                createEmptyState('🎮', 'No game data available.')
            );
            return;
        }

        // Section title
        const title = document.createElement('h2');
        title.textContent = 'Game Overview';
        title.style.cssText = `
            font-size: var(--font-size-base);
            font-weight: var(--font-weight-semibold);
            margin-bottom: var(--spacing-md);
            color: var(--color-text);
        `;
        this.elements.statsContainer.appendChild(title);

        // Build table
        const table = document.createElement('table');
        table.className = 'game-stats-table';

        // THEAD
        const thead = document.createElement('thead');
        const headerRow = document.createElement('tr');
        const gameTh = document.createElement('th');
        gameTh.textContent = 'Game';
        gameTh.style.textAlign = 'left';
        headerRow.appendChild(gameTh);

        const playsTh = document.createElement('th');
        playsTh.textContent = 'Plays';
        headerRow.appendChild(playsTh);

        // Per-player avg rank columns
        players.forEach(p => {
            const th = document.createElement('th');
            th.textContent = p.display_name;
            th.style.color = p.fav_color;
            th.title = `Avg Rank for ${p.display_name}`;
            headerRow.appendChild(th);
        });

        const bestTh = document.createElement('th');
        bestTh.textContent = 'Best Player';
        headerRow.appendChild(bestTh);

        thead.appendChild(headerRow);
        table.appendChild(thead);

        // TBODY
        const tbody = document.createElement('tbody');

        gameNames.forEach(game => {
            const rows = byGame[game];
            const totalPlays = rows.length;
            const row = document.createElement('tr');

            // Game name
            const gameCell = document.createElement('td');
            gameCell.textContent = game;
            gameCell.style.fontWeight = '500';
            row.appendChild(gameCell);

            // Total plays
            const playsCell = document.createElement('td');
            playsCell.textContent = totalPlays;
            playsCell.style.textAlign = 'center';
            row.appendChild(playsCell);

            // Per-player avg rank
            const playerAvgRanks = [];
            players.forEach(p => {
                const pr = rows.filter(r => r.name === p.username);
                const avgR = pr.length > 0
                    ? pr.reduce((s, r) => s + parseInt(r.rank), 0) / pr.length
                    : null;
                playerAvgRanks.push({ username: p.username, avgRank: avgR, games: pr.length });

                const td = document.createElement('td');
                td.style.textAlign = 'center';
                if (avgR !== null) {
                    td.textContent = avgR.toFixed(2);
                    td.style.color = avgR <= 2 ? 'var(--color-success)' :
                        avgR >= 3 ? 'var(--color-danger)' :
                            'var(--color-text)';
                    td.style.fontWeight = avgR <= 2 ? '600' : '400';
                } else {
                    td.textContent = '—';
                    td.style.color = 'var(--color-text-muted)';
                }
                row.appendChild(td);
            });

            // Best player (lowest avg rank)
            const bestCell = document.createElement('td');
            bestCell.style.textAlign = 'center';
            const valid = playerAvgRanks.filter(x => x.avgRank !== null);
            if (valid.length > 0) {
                const best = valid.reduce((a, b) => a.avgRank < b.avgRank ? a : b);
                bestCell.textContent = playerMap[best.username]?.display_name || best.username;
                bestCell.style.color = playerMap[best.username]?.fav_color || 'var(--color-text)';
                bestCell.style.fontWeight = '600';
            } else {
                bestCell.textContent = '—';
                bestCell.style.color = 'var(--color-text-muted)';
            }
            row.appendChild(bestCell);

            tbody.appendChild(row);
        });

        table.appendChild(tbody);
        this.elements.statsContainer.appendChild(table);

        // Caption
        const caption = document.createElement('div');
        caption.style.cssText = `
            padding: var(--spacing-sm) var(--spacing-md);
            font-size: var(--font-size-xs);
            color: var(--color-text-muted);
            text-align: center;
            border-top: 1px solid var(--color-border-light);
        `;
        caption.textContent = 'Values show average rank per player per game · lower is better · green = ≤2.0, red = ≥3.0';
        this.elements.statsContainer.appendChild(caption);
    },

    showNoData() {
        if (this.elements.radarContainer) {
            this.elements.radarContainer.innerHTML = '';
            this.elements.radarContainer.appendChild(
                createEmptyState('📡', 'Select filters to see attribute-based performance.')
            );
        }
        if (this.elements.statsContainer) {
            this.elements.statsContainer.innerHTML = '';
            this.elements.statsContainer.appendChild(
                createEmptyState('🎮', 'Select filters to see game statistics.')
            );
        }
    }
};

window.attributesModule = attributesModule;
