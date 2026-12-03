// ============================================
// Arena Module - Bento Command Grid & Streaks
// ============================================

const arenaModule = {
    elements: {
        quickControls: null,
        statsContainer: null,
        chartCanvas: null,
        hallOfFame: null,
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
        this.elements.hallOfFame = document.getElementById('arenaHallOfFame');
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
        if (this.elements.hallOfFame) {
            this.elements.hallOfFame.innerHTML = '';
        }

        // Remove stale empty state on chart container before re-rendering
        const chartParent = this.elements.chartCanvas?.parentElement;
        if (chartParent) {
            chartParent.querySelectorAll('.empty-state').forEach(el => el.remove());
        }

        if (periodData.length === 0) {
            if (allHistoryRows.length > 0) {
                this.renderBentoHighlightRow(streakModel, filters, { emptyPeriod: true });
                this.renderAllTimeHallOfFame(streakModel);
            }
            this.showNoData(filters);
            return;
        }

        this.renderBentoHighlightRow(streakModel, filters, { emptyPeriod: false });
        this.renderPlayerBentoGrid(streakModel, periodData);
        this.renderChart(periodData);
        this.renderAllTimeHallOfFame(streakModel);

        requestAnimationFrame(() => {
            animateStaggered('#arenaStats .bento-panel, #arenaStats .player-bento-card, #arenaHallOfFame .hof-card', 'animate-fade-in-up', 0.06);
        });
    },

    formatShortDate(dateStr) {
        if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return '';
        const [y, m, d] = dateStr.split('-');
        return `${d}/${m}/${y.slice(2)}`;
    },

    formatDateSpan(startDate, endDate) {
        const s = this.formatShortDate(startDate);
        const e = this.formatShortDate(endDate);
        if (!s && !e) return '';
        if (s === e || !s) return e || s;
        if (!e) return s;
        return `${s} – ${e}`;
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
                <span class="bento-kicker">ALL-TIME RECORDS &amp; LIVE FORM</span>
                <h3 class="bento-heading">Kỷ lục mọi thời đại &amp; Phong độ hiện tại</h3>
            </div>
            <span class="bento-meta-note">Tính riêng từng game · Xuyên lịch sử · Bàn 2–4P</span>
        `;
        spotlightPanel.appendChild(header);

        const spotGrid = document.createElement('div');
        spotGrid.className = 'spotlight-grid';

        const meta = filtersModule.getPresetMeta ? filtersModule.getPresetMeta() : { preset: 'TM', label: 'Period' };
        const periodShortLabel = meta.preset && meta.preset !== 'custom' ? meta.preset : meta.label;

        const spotDefs = [
            {
                key: 'win',
                tone: 'win',
                title: 'Thắng liên tiếp',
                tooltip: 'Chuỗi thắng hạng #1 liên tiếp trong cùng một game',
                emptyText: 'Chưa có kỷ lục thắng',
                recordData: streakModel.allTime?.spotlight?.win || null,
                liveData: streakModel.spotlight.win
            },
            {
                key: 'notWin',
                tone: 'notwin',
                title: 'Không thắng',
                tooltip: 'Chuỗi không về nhất (hạng ≥ 2) liên tiếp trong cùng một game',
                emptyText: 'Chưa có chuỗi',
                recordData: streakModel.allTime?.spotlight?.notWin || null,
                liveData: streakModel.spotlight.notWin
            },
            {
                key: 'last',
                tone: 'last',
                title: 'Về chót',
                tooltip: 'Chuỗi về hạng cuối liên tiếp (bàn 2–4 người, loại trừ solo)',
                emptyText: 'Chưa có chuỗi chót',
                recordData: streakModel.allTime?.spotlight?.last || null,
                liveData: streakModel.spotlight.last
            }
        ];

        spotDefs.forEach(def => {
            const card = document.createElement('div');
            card.className = `spotlight-card tone-${def.tone}`;
            card.title = def.tooltip;

            const top = document.createElement('div');
            top.className = 'spotlight-top';
            top.innerHTML = `
                <span class="spotlight-icon-box">${this.getStreakSvg(def.key)}</span>
                <span class="spotlight-label">${def.title}</span>
            `;
            card.appendChild(top);

            const rec = def.recordData;
            const live = def.liveData;

            if (!rec || rec.value === 0) {
                const emptyBody = document.createElement('div');
                emptyBody.className = 'spotlight-empty';
                emptyBody.textContent = def.emptyText;
                card.appendChild(emptyBody);
            } else {
                const metricRow = document.createElement('div');
                metricRow.className = 'spotlight-metric-row';

                const valEl = document.createElement('span');
                valEl.className = 'spotlight-value';
                valEl.textContent = `${rec.value}`;

                const unitEl = document.createElement('span');
                unitEl.className = 'spotlight-unit';
                unitEl.textContent = 'ván';

                metricRow.appendChild(valEl);
                metricRow.appendChild(unitEl);
                card.appendChild(metricRow);

                const subTag = document.createElement('div');
                subTag.className = 'spotlight-subtag';
                const spanText = this.formatDateSpan(rec.startDate, rec.endDate);
                if (rec.isOngoing) {
                    subTag.textContent = '🏆 Kỷ lục · 🔥 Đang nối dài';
                } else if (spanText) {
                    subTag.textContent = `🏆 Kỷ lục · ${spanText}`;
                } else {
                    subTag.textContent = '🏆 Kỷ lục mọi thời đại';
                }
                card.appendChild(subTag);

                if (rec.game) {
                    const gameTag = document.createElement('div');
                    gameTag.className = 'spotlight-game-tag';
                    gameTag.textContent = `🎲 ${rec.game}`;
                    gameTag.title = rec.game;
                    card.appendChild(gameTag);
                }

                const holder = document.createElement('button');
                holder.type = 'button';
                holder.className = 'spotlight-player-pill';
                const holderDot = document.createElement('span');
                holderDot.className = 'chip-dot';
                holderDot.style.background = rec.leader.fav_color;
                const holderName = document.createElement('span');
                holderName.className = 'holder-name';
                holderName.textContent = rec.leader.display_name;
                holder.appendChild(holderDot);
                holder.appendChild(holderName);
                holder.addEventListener('click', () => {
                    if (window.playerProfileModule) {
                        window.playerProfileModule.open(rec.leader.username);
                    }
                });
                card.appendChild(holder);

                if (rec.ties && rec.ties.length > 0) {
                    const tiesEl = document.createElement('div');
                    tiesEl.className = 'spotlight-ties';
                    const firstTie = rec.ties[0];
                    const extra = rec.ties.length > 1 ? ` (+${rec.ties.length - 1})` : '';
                    tiesEl.textContent = `Đồng kỷ lục: ${firstTie.display_name} · ${firstTie.game}${extra}`;
                    tiesEl.title = rec.ties.map(t => `${t.display_name} (${t.game})`).join(', ');
                    card.appendChild(tiesEl);
                }

                const footer = document.createElement('div');
                footer.className = 'spotlight-footer spotlight-footer-stack';

                const curLine = document.createElement('div');
                curLine.className = 'spotlight-foot-line';
                if (live && live.mode === 'current' && live.value > 0) {
                    const curGamePart = live.game ? ` · ${live.game}` : '';
                    curLine.innerHTML = `<span class="foot-tag">Đang chạy</span> <strong>${live.leader.display_name}</strong>${curGamePart} (${live.value})`;
                    curLine.title = `Đang chạy: ${live.leader.display_name}${curGamePart} (${live.value} ván)`;
                } else {
                    curLine.innerHTML = `<span class="foot-tag">Đang chạy</span> Chưa có (0)`;
                }

                const periodLine = document.createElement('div');
                periodLine.className = 'spotlight-foot-line';
                if (live && live.recordValue > 0 && live.recordHolder) {
                    const recGamePart = live.recordGame ? ` · ${live.recordGame}` : '';
                    periodLine.innerHTML = `<span class="foot-tag">Đỉnh ${periodShortLabel}</span> <strong>${live.recordHolder.display_name}</strong>${recGamePart} (${live.recordValue})`;
                    periodLine.title = `Đỉnh ${periodShortLabel}: ${live.recordHolder.display_name}${recGamePart} (${live.recordValue} ván)`;
                } else {
                    periodLine.innerHTML = `<span class="foot-tag">Đỉnh ${periodShortLabel}</span> Chưa ghi nhận`;
                }

                footer.appendChild(curLine);
                footer.appendChild(periodLine);
                card.appendChild(footer);
            }

            spotGrid.appendChild(card);
        });

        spotlightPanel.appendChild(spotGrid);
        row.appendChild(spotlightPanel);

        // Right Cell: Monthly / Period Pulse (1fr)
        const pulsePanel = document.createElement('section');
        pulsePanel.className = 'bento-panel bento-pulse';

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
            <h3>🏆 Bảng xếp hạng &amp; Phong độ thành viên</h3>
            <span class="section-sub-note">Số lớn: Đang chạy đến ván gần nhất · Dưới: Đỉnh kỳ &amp; Kỷ lục cá nhân (theo từng game)</span>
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
                    tooltip: 'Chuỗi thắng hạng #1 liên tiếp',
                    cur: player.current.win,
                    curGame: player.current.winGame,
                    curTies: player.current.winTies || [],
                    periodBest: player.period.bestWin,
                    periodGame: player.period.bestWinGame,
                    allBest: player.allTimeBest.win,
                    allGame: player.allTimeBest.winGame,
                    allStart: player.allTimeBest.winStart,
                    allEnd: player.allTimeBest.winEnd,
                    allOngoing: player.allTimeBest.winOngoing,
                    activeClass: player.current.win >= 2 ? 'is-hot' : (player.current.win === 1 ? 'is-warm' : '')
                },
                {
                    label: 'K.Thắng',
                    tooltip: 'Chuỗi không thắng (hạng ≥ 2 liên tiếp)',
                    cur: player.current.notWin,
                    curGame: player.current.notWinGame,
                    curTies: player.current.notWinTies || [],
                    periodBest: player.period.bestNotWin,
                    periodGame: player.period.bestNotWinGame,
                    allBest: player.allTimeBest.notWin,
                    allGame: player.allTimeBest.notWinGame,
                    allStart: player.allTimeBest.notWinStart,
                    allEnd: player.allTimeBest.notWinEnd,
                    allOngoing: player.allTimeBest.notWinOngoing,
                    activeClass: player.current.notWin >= 3 ? 'is-cold' : ''
                },
                {
                    label: 'Về chót',
                    tooltip: 'Chuỗi về hạng cuối liên tiếp (bàn 2–4P)',
                    cur: player.current.last,
                    curGame: player.current.lastGame,
                    curTies: player.current.lastTies || [],
                    periodBest: player.period.bestLast,
                    periodGame: player.period.bestLastGame,
                    allBest: player.allTimeBest.last,
                    allGame: player.allTimeBest.lastGame,
                    allStart: player.allTimeBest.lastStart,
                    allEnd: player.allTimeBest.lastEnd,
                    allOngoing: player.allTimeBest.lastOngoing,
                    activeClass: player.current.last >= 2 ? 'is-danger' : (player.current.last === 1 ? 'is-warn' : '')
                }
            ];

            streakCells.forEach(cell => {
                const cellEl = document.createElement('div');
                cellEl.className = `streak-pill ${cell.activeClass}`.trim();
                cellEl.title = cell.tooltip;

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

                const periodEl = document.createElement('span');
                periodEl.className = 'streak-pill-best';
                periodEl.textContent = `Kỳ: ${cell.periodBest}`;
                periodEl.title = cell.periodBest > 0 && cell.periodGame
                    ? `Đỉnh trong kỳ: ${cell.periodBest} ván (${cell.periodGame})`
                    : `Đỉnh trong kỳ: ${cell.periodBest}`;

                const allEl = document.createElement('span');
                allEl.className = 'streak-pill-record';
                if (cell.allBest > 0 && cell.allGame) {
                    allEl.textContent = `KL: ${cell.allBest} · ${cell.allGame}`;
                    const spanStr = this.formatDateSpan(cell.allStart, cell.allEnd);
                    allEl.title = `Kỷ lục cá nhân: ${cell.allBest} ván (${cell.allGame})${spanStr ? ` · ${spanStr}` : ''}${cell.allOngoing ? ' · Đang nối dài' : ''}`;
                } else {
                    allEl.textContent = `KL: ${cell.allBest}`;
                }

                cellEl.appendChild(labelEl);
                cellEl.appendChild(curEl);
                cellEl.appendChild(gameEl);
                cellEl.appendChild(periodEl);
                cellEl.appendChild(allEl);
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

    // ── Bottom Section: All-Time Records Hall of Fame ────────

    renderAllTimeHallOfFame(streakModel) {
        const container = this.elements.hallOfFame;
        if (!container || !streakModel?.allTime?.leaderboards) return;

        container.innerHTML = '';

        const header = document.createElement('div');
        header.className = 'arena-section-head hof-section-head';
        header.innerHTML = `
            <h3>🏛️ Bảng Vàng Vinh Danh Kỷ Lục (All-Time Hall of Fame)</h3>
            <span class="section-sub-note">Top 10 chuỗi dài nhất mọi thời đại · Tính riêng từng game · Toàn lịch sử</span>
        `;
        container.appendChild(header);

        const boards = [
            {
                key: 'win',
                tone: 'win',
                title: 'Top 10 Chuỗi Thắng dài nhất',
                subtitle: 'Chuỗi hạng #1 liên tiếp',
                entries: streakModel.allTime.leaderboards.win || []
            },
            {
                key: 'notWin',
                tone: 'notwin',
                title: 'Top 10 Chuỗi Không thắng dài nhất',
                subtitle: 'Chuỗi hạng ≥ 2 liên tiếp',
                entries: streakModel.allTime.leaderboards.notWin || []
            },
            {
                key: 'last',
                tone: 'last',
                title: 'Top 10 Chuỗi Về chót dài nhất',
                subtitle: 'Chuỗi hạng cuối (bàn 2–4P)',
                entries: streakModel.allTime.leaderboards.last || []
            }
        ];

        const grid = document.createElement('div');
        grid.className = 'hof-grid';

        boards.forEach(board => {
            const card = document.createElement('section');
            card.className = `hof-card tone-${board.tone}`;

            const cardHead = document.createElement('div');
            cardHead.className = 'hof-card-head';
            cardHead.innerHTML = `
                <div class="hof-card-title-row">
                    <span class="spotlight-icon-box">${this.getStreakSvg(board.key)}</span>
                    <div>
                        <h4 class="hof-card-title">${board.title}</h4>
                        <span class="hof-card-sub">${board.subtitle}</span>
                    </div>
                </div>
            `;
            card.appendChild(cardHead);

            if (board.entries.length === 0) {
                const empty = document.createElement('div');
                empty.className = 'hof-empty';
                empty.textContent = 'Chưa có dữ liệu kỷ lục.';
                card.appendChild(empty);
            } else {
                const list = document.createElement('div');
                list.className = 'hof-list';

                const topVal = board.entries[0].value;
                board.entries.forEach((item, idx) => {
                    const row = document.createElement('div');
                    const isLeader = item.value === topVal;
                    row.className = `hof-row${isLeader ? ' is-record-leader' : ''}`;

                    const rankEl = document.createElement('span');
                    rankEl.className = 'hof-rank';
                    rankEl.textContent = isLeader ? '👑' : `#${idx + 1}`;

                    const info = document.createElement('div');
                    info.className = 'hof-player-info';

                    const nameRow = document.createElement('button');
                    nameRow.type = 'button';
                    nameRow.className = 'hof-player-btn';
                    const dot = document.createElement('span');
                    dot.className = 'chip-dot';
                    dot.style.background = item.fav_color;
                    const nameTxt = document.createElement('span');
                    nameTxt.className = 'hof-player-name';
                    nameTxt.textContent = item.display_name;
                    nameRow.appendChild(dot);
                    nameRow.appendChild(nameTxt);
                    if (item.isOngoing) {
                        const liveBadge = document.createElement('span');
                        liveBadge.className = 'hof-live-badge';
                        liveBadge.textContent = 'Đang chạy';
                        nameRow.appendChild(liveBadge);
                    }
                    nameRow.addEventListener('click', () => {
                        if (window.playerProfileModule) {
                            window.playerProfileModule.open(item.username);
                        }
                    });

                    const metaEl = document.createElement('div');
                    metaEl.className = 'hof-meta';
                    const spanStr = this.formatDateSpan(item.startDate, item.endDate);
                    metaEl.textContent = `${item.game}${spanStr ? ` · ${spanStr}` : ''}`;
                    metaEl.title = metaEl.textContent;

                    info.appendChild(nameRow);
                    info.appendChild(metaEl);

                    const valBox = document.createElement('div');
                    valBox.className = 'hof-val-box';
                    valBox.innerHTML = `<span class="hof-val">${item.value}</span><span class="hof-unit">bàn</span>`;

                    row.appendChild(rankEl);
                    row.appendChild(info);
                    row.appendChild(valBox);
                    list.appendChild(row);
                });

                card.appendChild(list);
            }

            grid.appendChild(card);
        });

        container.appendChild(grid);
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
