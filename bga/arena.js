// ============================================
// Arena Module - Bento Command Grid & Streaks
// ============================================

const arenaModule = {
    elements: {
        quickControls: null,
        statsContainer: null,
        chartCanvas: null,
        chart: null
    },

    async init() {
        this.cacheElements();
        chartDefaults();
        await this.render();
        return this;
    },

    cacheElements() {
        this.elements.quickControls = document.getElementById('arenaQuickControls');
        this.elements.statsContainer = document.getElementById('arenaStats');
        this.elements.chartCanvas = document.getElementById('arenaChart');
    },

    async render() {
        const filters = filtersModule.getFilters();
        this.renderQuickControls(filters);

        const periodData = dataModule.getFilteredData(filters);
        const streakPeriodRows = dataModule.getFilteredData({ ...filters, winsOnly: false });
        const allHistoryRows = dataModule.getFilteredData({
            ...filters,
            dateFrom: '',
            dateTo: '',
            winsOnly: false
        });

        const streakModel = dataModule.computePlayerStreaks(
            allHistoryRows,
            streakPeriodRows,
            dataModule.getUniquePlayers()
        );

        if (this.elements.statsContainer) {
            this.elements.statsContainer.innerHTML = '';
        }

        // Remove stale empty state on chart container before re-rendering
        const chartParent = this.elements.chartCanvas?.parentElement;
        if (chartParent) {
            chartParent.querySelectorAll('.empty-state').forEach(el => el.remove());
        }

        if (periodData.length === 0) {
            if (allHistoryRows.length > 0) {
                this.renderBentoHighlightRow(streakModel, filters, { emptyPeriod: true });
            }
            this.showNoData(filters);
            return;
        }

        this.renderBentoHighlightRow(streakModel, filters, { emptyPeriod: false });
        this.renderPlayerBentoGrid(streakModel, periodData);
        this.renderChart(periodData);

        requestAnimationFrame(() => {
            animateStaggered('#arenaStats .bento-panel, #arenaStats .player-bento-card', 'animate-fade-in-up', 0.06);
        });
    },

    // ── Quick Date Preset Bar ─────────────────────────────────

    renderQuickControls(filters) {
        const container = this.elements.quickControls;
        if (!container) return;

        const meta = filtersModule.getPresetMeta ? filtersModule.getPresetMeta() : {
            preset: filters.datePreset || 'TM',
            label: 'This Month',
            rangeText: ''
        };

        const presets = [
            { id: 'TM', label: 'TM', hint: 'This Month' },
            { id: 'LM', label: 'LM', hint: 'Last Month' },
            { id: '3M', label: '3M', hint: 'Last 3 Months' },
            { id: 'all', label: 'All', hint: 'All Time' }
        ];

        container.innerHTML = '';

        const leftGroup = document.createElement('div');
        leftGroup.className = 'quick-preset-group';

        const caption = document.createElement('span');
        caption.className = 'quick-bar-label';
        caption.textContent = 'Kỳ dữ liệu';
        leftGroup.appendChild(caption);

        const pillsWrap = document.createElement('div');
        pillsWrap.className = 'quick-preset-pills';

        presets.forEach(p => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'quick-preset-pill' + (meta.preset === p.id ? ' active' : '');
            btn.dataset.range = p.id;
            btn.title = p.hint;
            btn.innerHTML = `<span class="pill-code">${p.label}</span><span class="pill-hint">${p.hint}</span>`;
            btn.addEventListener('click', () => {
                if (filtersModule.setDatePreset) {
                    filtersModule.setDatePreset(p.id);
                }
            });
            pillsWrap.appendChild(btn);
        });

        leftGroup.appendChild(pillsWrap);
        container.appendChild(leftGroup);

        const rightGroup = document.createElement('div');
        rightGroup.className = 'quick-range-badge';
        const rangeDot = document.createElement('span');
        rangeDot.className = 'range-dot';
        rangeDot.setAttribute('aria-hidden', 'true');
        const rangeTextEl = document.createElement('span');
        rangeTextEl.className = 'range-text';
        rangeTextEl.textContent = meta.rangeText || meta.label;
        rightGroup.appendChild(rangeDot);
        rightGroup.appendChild(rangeTextEl);
        container.appendChild(rightGroup);
    },

    // ── SVG Icons (Baoyu-style themed inline SVGs) ────────────

    getStreakSvg(type) {
        if (type === 'win') {
            return `
                <svg class="bento-svg" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M12 3C13.8 6.4 17 8.4 17 12.6C17 16.1 14.8 19 12 19C9.2 19 7 16.4 7 13.2C7 10.6 8.3 8.8 9.6 7.4C9.8 9.4 11 10.2 11.4 10.2C11 7.6 11.5 5 12 3Z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>
                    <path d="M9 21H15" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>
                </svg>
            `;
        }
        if (type === 'notWin') {
            return `
                <svg class="bento-svg" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M7 4H17M7 20H17M8.5 4C8.5 8.2 12 10 12 12C12 14 8.5 15.8 8.5 20M15.5 4C15.5 8.2 12 10 12 12C12 14 15.5 15.8 15.5 20" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>
                    <path d="M9.5 17.5H14.5L12 14.5L9.5 17.5Z" fill="currentColor" fill-opacity="0.22"/>
                </svg>
            `;
        }
        return `
            <svg class="bento-svg" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="12" cy="6" r="2.2" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.75"/>
                <path d="M12 8.2V19.5M8.5 11.5H15.5M6.5 14.5C6.5 17.5 9 19.5 12 19.5C15 19.5 17.5 17.5 17.5 14.5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
        `;
    },

    // ── Bento Row 1: Streak Spotlight + Period Pulse ──────────

    renderBentoHighlightRow(streakModel, filters, { emptyPeriod = false } = {}) {
        if (!this.elements.statsContainer) return;

        const row = document.createElement('div');
        row.className = 'arena-bento-row';

        // Left Cell: Streak Spotlight (2fr)
        const spotlightPanel = document.createElement('section');
        spotlightPanel.className = 'bento-panel bento-spotlight';

        const header = document.createElement('div');
        header.className = 'bento-panel-header';
        header.innerHTML = `
            <div class="bento-title-group">
                <span class="bento-kicker">STREAK RADAR</span>
                <h3 class="bento-heading">Chuỗi phong độ theo game</h3>
            </div>
            <span class="bento-meta-note">Tính riêng từng game · Xuyên lịch sử · 2–4 người</span>
        `;
        spotlightPanel.appendChild(header);

        const spotGrid = document.createElement('div');
        spotGrid.className = 'spotlight-grid';

        const spotDefs = [
            {
                key: 'win',
                tone: 'win',
                title: 'Chuỗi thắng',
                activeTag: 'Đang thắng liên tiếp',
                recordTag: 'Kỷ lục thắng trong kỳ',
                emptyText: 'Chưa có chuỗi thắng',
                data: streakModel.spotlight.win
            },
            {
                key: 'notWin',
                tone: 'notwin',
                title: 'Chuỗi không nhất',
                activeTag: 'Đang khát thắng',
                recordTag: 'Dài nhất trong kỳ',
                emptyText: 'Chưa có chuỗi',
                data: streakModel.spotlight.notWin
            },
            {
                key: 'last',
                tone: 'last',
                title: 'Chuỗi chót',
                activeTag: 'Đang đội sổ liên tiếp',
                recordTag: 'Kỷ lục chót trong kỳ',
                emptyText: 'Chưa có chuỗi chót',
                data: streakModel.spotlight.last
            }
        ];

        spotDefs.forEach(def => {
            const card = document.createElement('div');
            card.className = `spotlight-card tone-${def.tone}`;

            const top = document.createElement('div');
            top.className = 'spotlight-top';
            top.innerHTML = `
                <span class="spotlight-icon-box">${this.getStreakSvg(def.key)}</span>
                <span class="spotlight-label">${def.title}</span>
            `;
            card.appendChild(top);

            if (!def.data || def.data.value === 0) {
                const emptyBody = document.createElement('div');
                emptyBody.className = 'spotlight-empty';
                emptyBody.textContent = def.emptyText;
                card.appendChild(emptyBody);
            } else {
                const item = def.data;
                const modeLabel = item.mode === 'current' ? def.activeTag : def.recordTag;

                const metricRow = document.createElement('div');
                metricRow.className = 'spotlight-metric-row';

                const valEl = document.createElement('span');
                valEl.className = 'spotlight-value';
                valEl.textContent = `${item.value}`;

                const unitEl = document.createElement('span');
                unitEl.className = 'spotlight-unit';
                unitEl.textContent = 'ván';

                metricRow.appendChild(valEl);
                metricRow.appendChild(unitEl);
                card.appendChild(metricRow);

                const subTag = document.createElement('div');
                subTag.className = 'spotlight-subtag';
                subTag.textContent = modeLabel;
                card.appendChild(subTag);

                if (item.game) {
                    const gameTag = document.createElement('div');
                    gameTag.className = 'spotlight-game-tag';
                    gameTag.textContent = `🎲 ${item.game}`;
                    gameTag.title = item.game;
                    card.appendChild(gameTag);
                }

                const holder = document.createElement('button');
                holder.type = 'button';
                holder.className = 'spotlight-player-pill';
                const holderDot = document.createElement('span');
                holderDot.className = 'chip-dot';
                holderDot.style.background = item.leader.fav_color;
                const holderName = document.createElement('span');
                holderName.className = 'holder-name';
                holderName.textContent = item.leader.display_name;
                holder.appendChild(holderDot);
                holder.appendChild(holderName);
                holder.addEventListener('click', () => {
                    if (window.playerProfileModule) {
                        window.playerProfileModule.open(item.leader.username);
                    }
                });
                card.appendChild(holder);

                if (item.ties && item.ties.length > 0) {
                    const tiesEl = document.createElement('div');
                    tiesEl.className = 'spotlight-ties';
                    const firstTie = item.ties[0];
                    const extra = item.ties.length > 1 ? ` (+${item.ties.length - 1})` : '';
                    tiesEl.textContent = `Đồng hạng: ${firstTie.display_name} · ${firstTie.game}${extra}`;
                    tiesEl.title = item.ties.map(t => `${t.display_name} (${t.game})`).join(', ');
                    card.appendChild(tiesEl);
                }

                const footer = document.createElement('div');
                footer.className = 'spotlight-footer';
                if (item.recordValue > 0 && item.recordHolder) {
                    const recGamePart = item.recordGame ? ` · ${item.recordGame}` : '';
                    footer.textContent = `Kỷ lục kỳ: ${item.recordHolder.display_name}${recGamePart} (${item.recordValue})`;
                    footer.title = footer.textContent;
                } else {
                    footer.textContent = `Chưa ghi nhận trong kỳ`;
                }
                card.appendChild(footer);
            }

            spotGrid.appendChild(card);
        });

        spotlightPanel.appendChild(spotGrid);
        row.appendChild(spotlightPanel);

        // Right Cell: Monthly / Period Pulse (1fr)
        const pulsePanel = document.createElement('section');
        pulsePanel.className = 'bento-panel bento-pulse';

        const meta = filtersModule.getPresetMeta ? filtersModule.getPresetMeta() : { label: 'Period' };
        const pulseHeader = document.createElement('div');
        pulseHeader.className = 'bento-panel-header';
        pulseHeader.innerHTML = `
            <div class="bento-title-group">
                <span class="bento-kicker">PERIOD PULSE</span>
                <h3 class="bento-heading">${meta.label}</h3>
            </div>
        `;
        pulsePanel.appendChild(pulseHeader);

        if (emptyPeriod) {
            const emptyBox = document.createElement('div');
            emptyBox.className = 'pulse-empty';
            emptyBox.innerHTML = `
                <p>Chưa có ván nào trong <strong>${meta.label}</strong>.</p>
                <div class="pulse-empty-actions">
                    <button type="button" class="btn-mini-accent" data-switch="LM">Xem LM (Tháng trước)</button>
                    <button type="button" class="btn-mini-ghost" data-switch="all">Xem All</button>
                </div>
            `;
            emptyBox.querySelectorAll('button[data-switch]').forEach(btn => {
                btn.addEventListener('click', () => {
                    if (filtersModule.setDatePreset) {
                        filtersModule.setDatePreset(btn.dataset.switch);
                    }
                });
            });
            pulsePanel.appendChild(emptyBox);
        } else {
            const activePlayers = streakModel.players
                .filter(p => p.period.games > 0)
                .sort((a, b) => (b.period.winRate - a.period.winRate) || (b.period.wins - a.period.wins));
            const mvp = activePlayers[0];

            if (mvp) {
                const mvpBox = document.createElement('div');
                mvpBox.className = 'pulse-mvp-box';

                const mvpTop = document.createElement('div');
                mvpTop.className = 'pulse-mvp-top';
                mvpTop.innerHTML = `<span class="pulse-mvp-tag">👑 Dẫn đầu kỳ</span><span class="pulse-mvp-rate">${mvp.period.winRate.toFixed(1)}%</span>`;

                const mvpNameRow = document.createElement('div');
                mvpNameRow.className = 'pulse-mvp-name-row';
                const mvpDot = document.createElement('span');
                mvpDot.className = 'chip-dot';
                mvpDot.style.background = mvp.fav_color;
                const mvpName = document.createElement('span');
                mvpName.className = 'pulse-mvp-name';
                mvpName.textContent = mvp.display_name;
                mvpName.addEventListener('click', () => {
                    if (window.playerProfileModule) window.playerProfileModule.open(mvp.username);
                });
                const mvpRec = document.createElement('span');
                mvpRec.className = 'pulse-mvp-record';
                mvpRec.textContent = `${mvp.period.wins}W / ${mvp.period.games}G`;

                mvpNameRow.appendChild(mvpDot);
                mvpNameRow.appendChild(mvpName);
                mvpNameRow.appendChild(mvpRec);
                mvpBox.appendChild(mvpTop);
                mvpBox.appendChild(mvpNameRow);
                pulsePanel.appendChild(mvpBox);
            }

            // Table size mix bar (2P / 3P / 4P)
            const mix = streakModel.summary.sizeMix;
            const totalTables = streakModel.summary.totalTables;
            const mixBox = document.createElement('div');
            mixBox.className = 'pulse-mix-box';

            const mixHead = document.createElement('div');
            mixHead.className = 'pulse-mix-head';
            mixHead.innerHTML = `<span>Cơ cấu bàn đấu</span><span class="mono-num">${totalTables} bàn</span>`;
            mixBox.appendChild(mixHead);

            const segments = [
                { key: 'p4', label: '4P', count: mix.p4, cls: 'seg-4p' },
                { key: 'p3', label: '3P', count: mix.p3, cls: 'seg-3p' },
                { key: 'p2', label: '2P', count: mix.p2, cls: 'seg-2p' },
                { key: 'other', label: 'Khác', count: mix.other + mix.solo, cls: 'seg-other' }
            ].filter(s => s.count > 0);

            const bar = document.createElement('div');
            bar.className = 'pulse-mix-bar';
            segments.forEach(s => {
                const seg = document.createElement('div');
                seg.className = `pulse-mix-seg ${s.cls}`;
                seg.style.width = `${(s.count / Math.max(totalTables, 1)) * 100}%`;
                seg.title = `${s.label}: ${s.count} bàn`;
                bar.appendChild(seg);
            });
            mixBox.appendChild(bar);

            const legend = document.createElement('div');
            legend.className = 'pulse-mix-legend';
            segments.forEach(s => {
                const item = document.createElement('span');
                item.className = 'pulse-mix-item';
                item.innerHTML = `<i class="mix-dot ${s.cls}"></i>${s.label}: <strong>${s.count}</strong>`;
                legend.appendChild(item);
            });
            mixBox.appendChild(legend);
            pulsePanel.appendChild(mixBox);
        }

        row.appendChild(pulsePanel);
        this.elements.statsContainer.appendChild(row);
    },

    // ── Bento Row 2: Player Standings & Streak Trio Cards ─────

    renderPlayerBentoGrid(streakModel, periodData) {
        if (!this.elements.statsContainer) return;

        // Respect winsOnly display counts if user toggled winsOnly, while streaks remain truthful
        const activeUsernames = new Set(periodData.map(r => r.name));
        const players = streakModel.players
            .filter(p => p.period.games > 0 && activeUsernames.has(p.username))
            .sort((a, b) =>
                (b.period.winRate - a.period.winRate) ||
                (b.period.wins - a.period.wins) ||
                (b.period.games - a.period.games)
            );

        if (players.length === 0) return;

        const sectionHeader = document.createElement('div');
        sectionHeader.className = 'arena-section-head';
        sectionHeader.innerHTML = `
            <h3>🏆 Bảng xếp hạng &amp; Chuỗi từng thành viên</h3>
            <span class="section-sub-note">Hiển thị chuỗi dài nhất theo từng game (hiện tại xuyên tháng · kỷ lục trong kỳ)</span>
        `;
        this.elements.statsContainer.appendChild(sectionHeader);

        const grid = document.createElement('div');
        grid.className = 'player-bento-grid';

        players.forEach((player, index) => {
            const card = document.createElement('article');
            card.className = 'player-bento-card' + (index === 0 ? ' is-top-player' : '');
            card.style.setProperty('--stat-accent', player.fav_color || 'var(--color-primary)');

            // Card Top: Avatar Initial + Clickable Name + Rank Pill
            const cardTop = document.createElement('div');
            cardTop.className = 'pcard-top';

            const identity = document.createElement('div');
            identity.className = 'pcard-identity';

            const avatar = document.createElement('span');
            avatar.className = 'pcard-avatar';
            avatar.textContent = (player.display_name || '?').charAt(0).toUpperCase();
            avatar.style.borderColor = player.fav_color;
            avatar.style.color = player.fav_color;

            const nameBtn = document.createElement('button');
            nameBtn.type = 'button';
            nameBtn.className = 'pcard-name player-name-link';
            nameBtn.textContent = player.display_name;
            nameBtn.addEventListener('click', () => {
                if (window.playerProfileModule) {
                    window.playerProfileModule.open(player.username);
                }
            });

            identity.appendChild(avatar);
            identity.appendChild(nameBtn);

            const rankBadge = document.createElement('span');
            rankBadge.className = 'pcard-rank' + (index === 0 ? ' is-first' : '');
            rankBadge.textContent = index === 0 ? '#1 👑' : `#${index + 1}`;

            cardTop.appendChild(identity);
            cardTop.appendChild(rankBadge);
            card.appendChild(cardTop);

            // KPI Row: Win Rate + W/G + Lasts
            const kpiRow = document.createElement('div');
            kpiRow.className = 'pcard-kpi-row';
            const kpiMain = document.createElement('div');
            kpiMain.className = 'pcard-kpi-main';
            const winRateEl = document.createElement('span');
            winRateEl.className = 'pcard-winrate';
            winRateEl.style.color = player.fav_color;
            winRateEl.textContent = `${player.period.winRate.toFixed(1)}%`;
            const kpiLabel = document.createElement('span');
            kpiLabel.className = 'pcard-kpi-label';
            kpiLabel.textContent = 'Win Rate';
            kpiMain.appendChild(winRateEl);
            kpiMain.appendChild(kpiLabel);

            const kpiMeta = document.createElement('div');
            kpiMeta.className = 'pcard-kpi-meta';
            kpiMeta.innerHTML = `
                <span class="pcard-meta-pill">${player.period.wins}W / ${player.period.games}G</span>
                <span class="pcard-meta-pill is-muted">💀 ${player.period.lasts} chót</span>
            `;
            kpiRow.appendChild(kpiMain);
            kpiRow.appendChild(kpiMeta);
            card.appendChild(kpiRow);

            // 3-Streak Trio: Win | Not-Win | Last-Place
            const trio = document.createElement('div');
            trio.className = 'streak-trio';

            const streakCells = [
                {
                    label: 'Thắng',
                    cur: player.current.win,
                    curGame: player.current.winGame,
                    curTies: player.current.winTies || [],
                    best: player.period.bestWin,
                    bestGame: player.period.bestWinGame,
                    activeClass: player.current.win >= 2 ? 'is-hot' : (player.current.win === 1 ? 'is-warm' : '')
                },
                {
                    label: 'K.Nhất',
                    cur: player.current.notWin,
                    curGame: player.current.notWinGame,
                    curTies: player.current.notWinTies || [],
                    best: player.period.bestNotWin,
                    bestGame: player.period.bestNotWinGame,
                    activeClass: player.current.notWin >= 3 ? 'is-cold' : ''
                },
                {
                    label: 'Chót',
                    cur: player.current.last,
                    curGame: player.current.lastGame,
                    curTies: player.current.lastTies || [],
                    best: player.period.bestLast,
                    bestGame: player.period.bestLastGame,
                    activeClass: player.current.last >= 2 ? 'is-danger' : (player.current.last === 1 ? 'is-warn' : '')
                }
            ];

            streakCells.forEach(cell => {
                const cellEl = document.createElement('div');
                cellEl.className = `streak-pill ${cell.activeClass}`.trim();

                const labelEl = document.createElement('span');
                labelEl.className = 'streak-pill-label';
                labelEl.textContent = cell.label;

                const curEl = document.createElement('span');
                curEl.className = 'streak-pill-cur';
                curEl.textContent = String(cell.cur);

                const gameEl = document.createElement('span');
                gameEl.className = 'streak-pill-game';
                if (cell.cur > 0 && cell.curGame) {
                    const extraTies = cell.curTies.length > 1 ? ` +${cell.curTies.length - 1}` : '';
                    gameEl.textContent = `${cell.curGame}${extraTies}`;
                    gameEl.title = cell.curTies.length > 1 ? cell.curTies.join(', ') : cell.curGame;
                } else {
                    gameEl.textContent = '—';
                }

                const bestEl = document.createElement('span');
                bestEl.className = 'streak-pill-best';
                if (cell.best > 0 && cell.bestGame) {
                    bestEl.textContent = `Max ${cell.best} · ${cell.bestGame}`;
                    bestEl.title = `Kỷ lục trong kỳ: ${cell.best} ván (${cell.bestGame})`;
                } else {
                    bestEl.textContent = `Max: ${cell.best}`;
                }

                cellEl.appendChild(labelEl);
                cellEl.appendChild(curEl);
                cellEl.appendChild(gameEl);
                cellEl.appendChild(bestEl);
                trio.appendChild(cellEl);
            });
            card.appendChild(trio);

            // Recent 5 Form Strip
            const formWrap = document.createElement('div');
            formWrap.className = 'form-strip';

            const formLabel = document.createElement('span');
            formLabel.className = 'form-strip-label';
            formLabel.textContent = '5 ván gần nhất';
            formWrap.appendChild(formLabel);

            const dotsWrap = document.createElement('div');
            dotsWrap.className = 'form-dots';
            player.recentForm.forEach((entry, i) => {
                const dot = document.createElement('span');
                const isLatest = i === player.recentForm.length - 1;
                const cls = entry.code === 'W' ? 'is-win' : (entry.code === 'L' ? 'is-last' : 'is-mid');
                dot.className = `form-dot ${cls}${isLatest ? ' is-latest' : ''}`;
                dot.textContent = entry.code === 'W' ? 'W' : (entry.code === 'L' ? 'L' : '•');
                const sizeText = entry.tableSize ? `#${entry.rank || '?'}/${entry.tableSize}` : '';
                dot.title = `${entry.game} · ${entry.date} ${sizeText}`.trim();
                dotsWrap.appendChild(dot);
            });
            formWrap.appendChild(dotsWrap);
            card.appendChild(formWrap);

            grid.appendChild(card);
        });

        this.elements.statsContainer.appendChild(grid);
    },

    // ── Daily Wins Trend Chart ────────────────────────────────

    renderChart(data) {
        if (!this.elements.chartCanvas) return;

        const chartData = this.prepareChartData(data);

        if (this.elements.chart) {
            this.elements.chart.destroy();
        }

        this.elements.chart = new Chart(this.elements.chartCanvas, {
            type: 'line',
            data: {
                labels: chartData.labels,
                datasets: chartData.datasets
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: 'top',
                        labels: {
                            usePointStyle: true,
                            padding: 16,
                            font: { weight: '500', size: 11 }
                        }
                    },
                    tooltip: {
                        backgroundColor: 'rgba(15, 23, 42, 0.92)',
                        titleColor: '#f8fafc',
                        bodyColor: '#e2e8f0',
                        borderColor: 'rgba(59, 130, 246, 0.2)',
                        borderWidth: 1,
                        padding: 10,
                        cornerRadius: 6,
                        callbacks: {
                            label: context => `${context.dataset.label}: ${context.parsed.y} win(s)`
                        }
                    }
                },
                scales: {
                    y: {
                        beginAtZero: true,
                        precision: 0,
                        title: {
                            display: true,
                            text: 'Wins per Day',
                            color: theme.colors.text,
                            font: { weight: '500', size: 11 }
                        },
                        ticks: {
                            color: theme.colors.textLight,
                            stepSize: 1,
                            font: { size: 10 }
                        },
                        grid: {
                            color: theme.colors.border,
                            drawBorder: false
                        }
                    },
                    x: {
                        ticks: {
                            color: theme.colors.textLight,
                            maxRotation: 35,
                            minRotation: 35,
                            font: { size: 10 }
                        },
                        grid: { display: false }
                    }
                },
                elements: {
                    line: { tension: 0.35, borderWidth: 2.5 },
                    point: {
                        radius: 3,
                        hoverRadius: 6,
                        hitRadius: 10,
                        borderWidth: 2,
                        hoverBorderWidth: 2
                    }
                },
                animation: {
                    duration: 1000,
                    easing: 'easeOutQuart'
                }
            }
        });
    },

    prepareChartData(data) {
        const byDate = {};
        data.forEach(row => {
            const date = row['end date'];
            if (!byDate[date]) byDate[date] = {};
            const username = row.name;
            if (!byDate[date][username]) {
                byDate[date][username] = {
                    count: 0,
                    display_name: row.display_name,
                    fav_color: row.fav_color
                };
            }
            if (row['is win'] === '1') {
                byDate[date][username].count++;
            }
        });

        const dates = Object.keys(byDate).sort();

        const playerMap = new Map();
        data.forEach(r => {
            if (!playerMap.has(r.name)) {
                playerMap.set(r.name, {
                    username: r.name,
                    display_name: r.display_name,
                    fav_color: r.fav_color
                });
            }
        });
        const players = Array.from(playerMap.values()).sort((a, b) =>
            a.display_name.localeCompare(b.display_name)
        );

        const datasets = players.map(player => {
            const vals = dates.map(d => byDate[d][player.username]?.count || 0);
            const color = player.fav_color;
            return {
                label: player.display_name,
                data: vals,
                borderColor: color,
                backgroundColor: function(ctx) {
                    const chart = ctx.chart;
                    const { ctx: c, chartArea } = chart;
                    if (!chartArea) return hexToRgba(color, 0.15);
                    return createLineGradient(c, chartArea, color, 0.2, 0.01);
                },
                fill: true,
                tension: 0.35,
                borderWidth: 2.5,
                pointBackgroundColor: color,
                pointBorderColor: color,
                pointHoverBackgroundColor: color,
                pointHoverBorderColor: '#fff',
                pointRadius: 3,
                pointHoverRadius: 6,
                pointHitRadius: 10,
                pointBorderWidth: 2
            };
        });

        return { labels: dates, datasets };
    },

    showNoData(filters) {
        if (this.elements.statsContainer) {
            const emptyCard = createEmptyState('🎲', 'Không có ván nào khớp bộ lọc hiện tại.');
            const meta = filtersModule.getPresetMeta ? filtersModule.getPresetMeta() : null;
            if (meta && meta.preset === 'TM') {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'btn-mini-accent';
                btn.textContent = 'Chuyển sang tháng trước (LM)';
                btn.addEventListener('click', () => filtersModule.setDatePreset?.('LM'));
                emptyCard.appendChild(btn);
            }
            this.elements.statsContainer.appendChild(emptyCard);
        }

        if (this.elements.chart) {
            this.elements.chart.destroy();
            this.elements.chart = null;
        }

        const chartParent = this.elements.chartCanvas?.parentElement;
        if (chartParent && !chartParent.querySelector('.empty-state')) {
            chartParent.appendChild(createEmptyState('📊', 'Chọn LM hoặc All để xem biểu đồ theo ngày.'));
        }
    }
};

window.arenaModule = arenaModule;
