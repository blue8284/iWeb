// Data module - handles Google Sheets data loading and filtering
const dataModule = {
    // Configuration
    config: {
        sheetID: '2PACX-1vQR473_3wvzUJNDAtu6S7jZGf-L8dbCxNB4xSoCOJlQMOQSf2feN2Zh91rH7tU06fcgdz0GHDpPUlWX',
        gids: {
            fact_play: 611151317,
            dim_user: 666894404,
            dim_game: 1726316824,
            agg_player_game: 1326005344
        },
        useLocalData: false
    },

    // Raw data storage
    rawData: [],
    dimUsers: [],
    dimGames: [],
    aggPlayerGame: [],
    
    // Initialize data module
    async init() {
        await this.loadData();
        return this;
    },
    
    // Fetch a single sheet by GID
    async fetchSheet(gid) {
        const url = `https://docs.google.com/spreadsheets/d/e/${this.config.sheetID}/pub?gid=${gid}&single=true&output=csv`;
        console.log(`Fetching sheet ${gid}...`);
        
        // Try direct fetch first
        try {
            const response = await fetch(url);
            if (response.ok) {
                const csvText = await response.text();
                const parsed = this.parseCSV(csvText);
                console.log(`✓ Fetched sheet ${gid}: ${parsed.length} rows`);
                return parsed;
            }
            console.warn(`Direct fetch failed for sheet ${gid}: ${response.status}, trying CORS proxy...`);
        } catch (error) {
            console.warn(`Direct fetch error for sheet ${gid}:`, error.message);
        }
        
        // Fallback: use CORS proxy
        const proxyUrl = `https://corsproxy.io/?${encodeURIComponent(url)}`;
        console.log(`Trying CORS proxy for sheet ${gid}...`);
        const response = await fetch(proxyUrl);
        if (!response.ok) {
            console.error(`CORS proxy also failed for sheet ${gid}: ${response.status} ${response.statusText}`);
            throw new Error(`Failed to fetch sheet ${gid}: ${response.status}`);
        }
        const csvText = await response.text();
        const parsed = this.parseCSV(csvText);
        console.log(`✓ Fetched sheet ${gid} via CORS proxy: ${parsed.length} rows`);
        return parsed;
    },
    
    // Load data from Google Sheets or mock data
    async loadData() {
        if (!this.config.useLocalData) {
            try {
                console.log('Loading data from Google Sheets...');
                
                // Fetch all 4 sheets in parallel
                const [factData, dimUsers, dimGames, aggData] = await Promise.all([
                    this.fetchSheet(this.config.gids.fact_play),
                    this.fetchSheet(this.config.gids.dim_user),
                    this.fetchSheet(this.config.gids.dim_game),
                    this.fetchSheet(this.config.gids.agg_player_game)
                ]);
                
                this.dimUsers = dimUsers;
                this.dimGames = dimGames;
                this.aggPlayerGame = aggData;
                
                console.log('✓ Loaded sheets:', {
                    fact_play: factData.length,
                    dim_user: dimUsers.length,
                    dim_game: dimGames.length,
                    agg_player_game: aggData.length
                });
                
                // Build joined model
                this.rawData = this.buildJoinedModel(factData);
                console.log('✓ Built joined model:', this.rawData.length, 'records');
                return;
            } catch (error) {
                console.error('Failed to load from Google Sheets:', error);
                console.error('Error details:', error.message, error.stack);
            }
        }
        
        // Fall back to mock data
        console.log('Using mock data...');
        this.rawData = this.generateMockData();
        console.log('✓ Generated', this.rawData.length, 'mock records');
    },
    
    // Build joined model: fact rows + dim_user + dim_game data
    buildJoinedModel(factData) {
        // Index dim_user by username
        const userMap = {};
        this.dimUsers.forEach(user => {
            userMap[user.username] = user;
        });
        
        // Index dim_game by game_display and compute is_active_15
        const gameMap = {};
        const now = new Date();
        const fifteenDaysAgo = new Date(now);
        fifteenDaysAgo.setDate(fifteenDaysAgo.getDate() - 15);
        
        this.dimGames.forEach(game => {
            const gameDisplay = game.game_display;
            gameMap[gameDisplay] = {
                ...game,
                game_aliases: game.game_alias ? game.game_alias.split('|').map(a => a.trim()) : [],
                is_active_15: false // Will be computed below
            };
        });
        
        // Normalize all end date values (handle Excel serial dates mixed with ISO strings)
        factData.forEach(row => {
            const raw = row['end date'];
            if (raw) {
                row['end date'] = this.normalizeDate(raw);
            }
        });
        
        // Compute is_active_15: check if any fact row for this game is within last 15 days
        factData.forEach(row => {
            const gameName = row['game name'];
            const endDate = this.parseDate(row['end date']);
            if (gameMap[gameName] && endDate >= fifteenDaysAgo) {
                gameMap[gameName].is_active_15 = true;
            }
        });
        
        // Join fact rows with dimensions
        const joined = factData.map(row => {
            const username = row.name;
            const gameName = row['game name'];
            
            const user = userMap[username] || {};
            const game = gameMap[gameName] || {};
            
            return {
                ...row,
                display_name: user.display_name || username,
                fav_color: user.fav_color || '#666666',
                login_spell: user.login_spell || '',
                game_aliases: game.game_aliases || [],
                is_active_15: game.is_active_15 || false,
                avg_duration: game.avg_duration || '',
                complexity: game.complexity || '',
                strategy: game.strategy || '',
                luck: game.luck || '',
                interaction: game.interaction || '',
                objective: game.objective || ''
            };
        });

        return this.enrichTableRows(joined);
    },
    
    // Parse CSV text into array of objects
    parseCSV(csvText) {
        const lines = csvText.trim().split('\n').map(line => line.replace(/\r/g, ''));
        if (lines.length < 2) return [];
        
        const headers = lines[0].split(',').map(h => h.trim().replace(/"/g, ''));
        return lines.slice(1).map(line => {
            const values = this.parseCSVLine(line);
            const obj = {};
            headers.forEach((header, index) => {
                obj[header] = values[index] !== undefined ? values[index].trim().replace(/"/g, '') : '';
            });
            return obj;
        });
    },
    
    // Parse a single CSV line (handles quoted fields)
    parseCSVLine(line) {
        const result = [];
        let current = '';
        let inQuotes = false;
        
        for (let i = 0; i < line.length; i++) {
            const char = line[i];
            if (char === '"') {
                inQuotes = !inQuotes;
            } else if (char === ',' && !inQuotes) {
                result.push(current);
                current = '';
            } else {
                current += char;
            }
        }
        result.push(current);
        return result;
    },
    
    // Generate mock data for testing
    generateMockData() {
        const games = ['Harmonies', 'Wingspan', 'Terraforming Mars', 'Gloomhaven', 'Scythe', 'Codenames'];
        const players = [
            { username: 'tuanhuytruong13', display_name: 'Tuấn Huy', fav_color: '#38bdf8' },
            { username: 'hoaiphan0109', display_name: 'Hoài Phan', fav_color: '#f472b6' },
            { username: 'blue8284', display_name: 'Xuân Đài', fav_color: '#4ade80' },
            { username: 'vannguyen123', display_name: 'Thuỳ Vân', fav_color: '#c084fc' }
        ];
        
        const data = [];
        
        // Generate games over the last 30 days
        for (let i = 0; i < 60; i++) {
            const game = games[Math.floor(Math.random() * games.length)];
            const duration = Math.floor(Math.random() * 180) + 30; // 30-210 minutes
            const daysAgo = Math.floor(Math.random() * 30);
            const date = new Date();
            date.setDate(date.getDate() - daysAgo);
            
            const gameId = 700000000 + i;
            
            // Variable 2, 3, or 4 players per game
            const seatCount = [2, 3, 4, 4][i % 4];
            const shuffledPlayers = [...players].sort(() => Math.random() - 0.5).slice(0, seatCount);
            const scores = [100, 85, 70, 55].slice(0, seatCount).map(s => s + Math.floor(Math.random() * 20));
            
            shuffledPlayers.forEach((player, index) => {
                const rank = index + 1;
                const isWin = rank === 1;
                const isLast = index === shuffledPlayers.length - 1;
                
                data.push({
                    'table id': gameId,
                    'game name': game,
                    'end date time': date.toISOString().slice(0, 16).replace('T', ' '),
                    'duration (minutes)': duration,
                    'rank': rank,
                    'name': player.username,
                    'display_name': player.display_name,
                    'fav_color': player.fav_color,
                    'game_aliases': [],
                    'is_active_15': true,
                    'score': scores[index],
                    'is_crv': Math.random() > 0.7 ? '1' : '0',
                    'end date': date.toISOString().slice(0, 10),
                    'duration hour': (duration / 60).toFixed(1),
                    'start datetime': new Date(date.getTime() - duration * 60000).toISOString().slice(0, 16).replace('T', ' '),
                    'is fallen': isLast ? '1' : '0',
                    'is win': isWin ? '1' : '0',
                    'not win': isWin ? '0' : '1',
                    'is playing': 'TRUE'
                });
            });
        }
        
        return this.enrichTableRows(data);
    },
    
    // Get filtered data based on current filters
    getFilteredData(filters = {}) {
        return this.rawData.filter(record => {
            // Game filter
            if (filters.games && filters.games.length > 0) {
                if (!filters.games.includes(record['game name'])) return false;
            }
            
            // Player filter
            if (filters.players && filters.players.length > 0) {
                if (!filters.players.includes(record.name)) return false;
            }
            
            // Date range filter
            if (filters.dateFrom) {
                const recordDate = new Date(record['end date']);
                const fromDate = new Date(filters.dateFrom);
                if (recordDate < fromDate) return false;
            }
            if (filters.dateTo) {
                const recordDate = new Date(record['end date']);
                const toDate = new Date(filters.dateTo);
                toDate.setDate(toDate.getDate() + 1); // Include entire day
                if (recordDate >= toDate) return false;
            }
            
            // Wins only filter
            if (filters.winsOnly) {
                if (record['is win'] !== '1') return false;
            }
            
            // Show retired games toggle — skip only when no specific game is selected
            if (!filters.showRetiredGames && !record.is_active_15
                && (!filters.games || filters.games.length === 0)) {
                return false;
            }
            
            return true;
        });
    },
    
    // Get unique values for filter dropdowns
    getUniqueGames() {
        const games = [...new Set(this.rawData.map(r => r['game name']))];
        return games.filter(g => g).sort();
    },
    
    // Get games with activity status
    getGamesWithActivity() {
        const gameMap = new Map();
        this.rawData.forEach(r => {
            if (r['game name'] && !gameMap.has(r['game name'])) {
                gameMap.set(r['game name'], {
                    name: r['game name'],
                    is_active_15: r.is_active_15,
                    aliases: r.game_aliases
                });
            }
        });
        return Array.from(gameMap.values()).sort((a, b) => 
            a.name.localeCompare(b.name)
        );
    },
    
    getUniquePlayers() {
        // Return objects with both username and display_name
        const playerMap = new Map();
        this.rawData.forEach(r => {
            if (r.name && !playerMap.has(r.name)) {
                playerMap.set(r.name, {
                    username: r.name,
                    display_name: r.display_name,
                    fav_color: r.fav_color,
                    login_spell: r.login_spell || ''
                });
            }
        });
        return Array.from(playerMap.values()).sort((a, b) => 
            a.display_name.localeCompare(b.display_name)
        );
    },
    
    // Get date range of data
    getDateRange() {
        const dates = this.rawData.map(r => this.parseDate(r['end date']));
        return {
            min: new Date(Math.min(...dates)),
            max: new Date(Math.max(...dates))
        };
    },
    
    // Normalize a date value that may be ISO string ("2026-06-08") or Excel serial ("46012")
    normalizeDate(value) {
        if (!value || value === '') return '';
        // Excel serial dates are numbers >= 40000 (Excel dates after ~2009)
        const num = Number(value);
        if (!Number.isNaN(num) && num >= 40000 && Number.isInteger(num)) {
            return this.excelSerialToDateStr(num);
        }
        // Already an ISO or human-readable date string
        return value;
    },
    
    // Convert Excel serial day number to YYYY-MM-DD string
    excelSerialToDateStr(serial) {
        // Excel epoch: Jan 0, 1900 = serial 0, but due to the leap year bug,
        // Dec 30, 1899 is the correct JS epoch.
        const epoch = new Date(1899, 11, 30);
        const date = new Date(epoch.getTime() + serial * 86400000);
        const y = date.getFullYear();
        const m = String(date.getMonth() + 1).padStart(2, '0');
        const d = String(date.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    },
    
    // Parse a date string into a Date object, handling our normalized format
    parseDate(value) {
        if (!value || value === '') return new Date(0);
        // Already normalized to YYYY-MM-DD
        return new Date(value + 'T00:00:00');
    },

    // Parse full match timestamp for chronological streak sorting
    parsePlayTimestamp(row) {
        const dt = String(row['end date time'] || '').trim();
        if (dt) {
            const normalized = dt.includes('T') ? dt : dt.replace(' ', 'T');
            const withSeconds = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(normalized)
                ? `${normalized}:00`
                : normalized;
            const parsed = new Date(withSeconds).getTime();
            if (!Number.isNaN(parsed)) return parsed;
        }
        return this.parseDate(row['end date']).getTime();
    },

    // Enrich rows with table_size, is_win_bool, is_last_bool, and chronological sort keys
    enrichTableRows(rows) {
        const tables = new Map();
        rows.forEach((row, index) => {
            const rawTableId = String(row['table id'] || '').trim();
            const key = rawTableId || `__row_${index}`;
            if (!tables.has(key)) tables.set(key, []);
            tables.get(key).push(row);
        });

        const metaByRow = new WeakMap();
        tables.forEach(tableRows => {
            const tableSize = tableRows.length;
            const numericRanks = tableRows
                .map(r => Number(r.rank))
                .filter(n => Number.isFinite(n) && n > 0);
            const maxRank = numericRanks.length === tableSize
                ? Math.max(...numericRanks)
                : null;

            tableRows.forEach(row => {
                const isWin = row['is win'] === '1';
                const rankNum = Number(row.rank);
                const isFallen = row['is fallen'] === '1';
                const isRankLast = maxRank !== null && Number.isFinite(rankNum) && rankNum === maxRank;
                // Solo games (tableSize < 2) must never count as last-place finishes
                const isLast = tableSize >= 2 && !isWin && (isFallen || isRankLast);

                metaByRow.set(row, {
                    table_size: tableSize,
                    is_win_bool: isWin,
                    is_last_bool: isLast,
                    sort_key: this.parsePlayTimestamp(row),
                    table_id_num: Number(row['table id']) || 0
                });
            });
        });

        return rows.map(row => {
            const meta = metaByRow.get(row) || {};
            return { ...row, ...meta };
        });
    },

    // Compute chronological per-(player, game) streaks (current from allHistoryRows, records from periodRows)
    computePlayerStreaks(allHistoryRows = [], periodRows = [], playerCatalog = []) {
        const sortChrono = (list) => [...list].sort((a, b) =>
            (a.sort_key - b.sort_key) || (a.table_id_num - b.table_id_num)
        );

        const groupByGame = (rows) => {
            const byGame = new Map();
            rows.forEach(r => {
                const game = r['game name'] || 'Unknown';
                if (!byGame.has(game)) byGame.set(game, []);
                byGame.get(game).push(r);
            });
            return byGame;
        };

        const scanRows = (sortedRows) => {
            let curWin = 0;
            let curNotWin = 0;
            let curLast = 0;
            let winStart = '';
            let winEnd = '';
            let winEndSortKey = 0;
            let notWinStart = '';
            let notWinEnd = '';
            let notWinEndSortKey = 0;
            let lastStart = '';
            let lastEnd = '';
            let lastEndSortKey = 0;

            let bestWin = 0;
            let bestNotWin = 0;
            let bestLast = 0;
            let bestWinSpan = { value: 0, startDate: '', endDate: '', isOngoing: false };
            let bestNotWinSpan = { value: 0, startDate: '', endDate: '', isOngoing: false };
            let bestLastSpan = { value: 0, startDate: '', endDate: '', isOngoing: false };

            const winRuns = [];
            const notWinRuns = [];
            const lastRuns = [];
            const flushRun = (runs, value, startDate, endDate, endSortKey, isOngoing) => {
                if (value > 0) {
                    runs.push({ value, startDate, endDate, isOngoing, endSortKey });
                }
            };

            let wins = 0;
            let lasts = 0;
            let totalScore = 0;
            let lastPlayedSortKey = 0;
            let lastPlayedDate = '';

            sortedRows.forEach(r => {
                const isWin = r.is_win_bool !== undefined ? Boolean(r.is_win_bool) : r['is win'] === '1';
                const isLast = r.is_last_bool !== undefined
                    ? Boolean(r.is_last_bool)
                    : ((r.table_size || 0) >= 2 && !isWin && r['is fallen'] === '1');
                const rowDate = r['end date'] || '';
                const rowSortKey = r.sort_key || 0;

                if (isWin) {
                    wins++;
                    flushRun(notWinRuns, curNotWin, notWinStart, notWinEnd, notWinEndSortKey, false);
                    flushRun(lastRuns, curLast, lastStart, lastEnd, lastEndSortKey, false);
                    if (curWin === 0) winStart = rowDate;
                    curWin++;
                    winEnd = rowDate;
                    winEndSortKey = rowSortKey;
                    curNotWin = 0;
                    curLast = 0;
                    notWinStart = '';
                    notWinEnd = '';
                    notWinEndSortKey = 0;
                    lastStart = '';
                    lastEnd = '';
                    lastEndSortKey = 0;
                } else {
                    flushRun(winRuns, curWin, winStart, winEnd, winEndSortKey, false);
                    curWin = 0;
                    winStart = '';
                    winEnd = '';
                    winEndSortKey = 0;
                    if (curNotWin === 0) notWinStart = rowDate;
                    curNotWin++;
                    notWinEnd = rowDate;
                    notWinEndSortKey = rowSortKey;
                    if (isLast) {
                        lasts++;
                        if (curLast === 0) lastStart = rowDate;
                        curLast++;
                        lastEnd = rowDate;
                        lastEndSortKey = rowSortKey;
                    } else {
                        flushRun(lastRuns, curLast, lastStart, lastEnd, lastEndSortKey, false);
                        curLast = 0;
                        lastStart = '';
                        lastEnd = '';
                        lastEndSortKey = 0;
                    }
                }

                if (curWin >= bestWin && curWin > 0) {
                    bestWin = curWin;
                    bestWinSpan = { value: curWin, startDate: winStart, endDate: rowDate, isOngoing: false };
                }
                if (curNotWin >= bestNotWin && curNotWin > 0) {
                    bestNotWin = curNotWin;
                    bestNotWinSpan = { value: curNotWin, startDate: notWinStart, endDate: rowDate, isOngoing: false };
                }
                if (curLast >= bestLast && curLast > 0) {
                    bestLast = curLast;
                    bestLastSpan = { value: curLast, startDate: lastStart, endDate: rowDate, isOngoing: false };
                }

                totalScore += Number(r.score) || 0;
                if (rowSortKey >= lastPlayedSortKey) {
                    lastPlayedSortKey = rowSortKey;
                    if (rowDate) lastPlayedDate = rowDate;
                }
            });

            if (bestWin > 0 && curWin === bestWin) bestWinSpan.isOngoing = true;
            if (bestNotWin > 0 && curNotWin === bestNotWin) bestNotWinSpan.isOngoing = true;
            if (bestLast > 0 && curLast === bestLast) bestLastSpan.isOngoing = true;

            flushRun(winRuns, curWin, winStart, winEnd, winEndSortKey, true);
            flushRun(notWinRuns, curNotWin, notWinStart, notWinEnd, notWinEndSortKey, true);
            flushRun(lastRuns, curLast, lastStart, lastEnd, lastEndSortKey, true);

            const games = sortedRows.length;
            return {
                games,
                wins,
                lasts,
                winRate: games > 0 ? (wins / games) * 100 : 0,
                avgScore: games > 0 ? totalScore / games : 0,
                curWin,
                curNotWin,
                curLast,
                bestWin,
                bestNotWin,
                bestLast,
                bestWinSpan,
                bestNotWinSpan,
                bestLastSpan,
                winRuns,
                notWinRuns,
                lastRuns,
                lastPlayedSortKey,
                lastPlayedDate
            };
        };

        const playerInfo = new Map();
        const ensurePlayer = (row) => {
            if (!row || !row.name) return;
            if (!playerInfo.has(row.name)) {
                playerInfo.set(row.name, {
                    username: row.name,
                    display_name: row.display_name || row.name,
                    fav_color: row.fav_color || '#666666'
                });
            }
        };

        playerCatalog.forEach(p => {
            if (p && p.username) {
                playerInfo.set(p.username, {
                    username: p.username,
                    display_name: p.display_name || p.username,
                    fav_color: p.fav_color || '#666666'
                });
            }
        });

        const historyByPlayer = new Map();
        allHistoryRows.forEach(r => {
            if (!r.name) return;
            ensurePlayer(r);
            if (!historyByPlayer.has(r.name)) historyByPlayer.set(r.name, []);
            historyByPlayer.get(r.name).push(r);
        });

        const periodByPlayer = new Map();
        periodRows.forEach(r => {
            if (!r.name) return;
            ensurePlayer(r);
            if (!periodByPlayer.has(r.name)) periodByPlayer.set(r.name, []);
            periodByPlayer.get(r.name).push(r);
        });

        const allGameEntries = [];

        const players = Array.from(playerInfo.values()).map(info => {
            const histSorted = sortChrono(historyByPlayer.get(info.username) || []);
            const periodSorted = sortChrono(periodByPlayer.get(info.username) || []);
            const periodTotals = scanRows(periodSorted);

            const histByGame = groupByGame(histSorted);
            const periodByGame = groupByGame(periodSorted);
            const gameNames = new Set([...histByGame.keys(), ...periodByGame.keys()]);

            const perGame = [];
            gameNames.forEach(game => {
                const hScan = scanRows(histByGame.get(game) || []);
                const pScan = scanRows(periodByGame.get(game) || []);
                const entry = {
                    username: info.username,
                    display_name: info.display_name,
                    fav_color: info.fav_color,
                    game,
                    curWin: hScan.curWin,
                    curNotWin: hScan.curNotWin,
                    curLast: hScan.curLast,
                    allTimeBestWin: hScan.bestWin,
                    allTimeBestNotWin: hScan.bestNotWin,
                    allTimeBestLast: hScan.bestLast,
                    allTimeBestWinSpan: hScan.bestWinSpan,
                    allTimeBestNotWinSpan: hScan.bestNotWinSpan,
                    allTimeBestLastSpan: hScan.bestLastSpan,
                    winRuns: hScan.winRuns,
                    notWinRuns: hScan.notWinRuns,
                    lastRuns: hScan.lastRuns,
                    periodBestWin: pScan.bestWin,
                    periodBestNotWin: pScan.bestNotWin,
                    periodBestLast: pScan.bestLast,
                    periodGames: pScan.games,
                    lastPlayedSortKey: hScan.lastPlayedSortKey,
                    lastPlayedDate: hScan.lastPlayedDate
                };
                perGame.push(entry);
                allGameEntries.push(entry);
            });

            const pickPlayerPeak = (primaryKey, tieBreakKey, spanKey = null) => {
                if (perGame.length === 0) {
                    return { value: 0, game: '', ties: [], startDate: '', endDate: '', isOngoing: false };
                }
                const sorted = [...perGame].sort((a, b) =>
                    (b[primaryKey] - a[primaryKey]) ||
                    (b[tieBreakKey] - a[tieBreakKey]) ||
                    (b.lastPlayedSortKey - a.lastPlayedSortKey) ||
                    a.game.localeCompare(b.game)
                );
                const top = sorted[0];
                const val = top[primaryKey];
                const span = spanKey && top[spanKey] ? top[spanKey] : {};
                return {
                    value: val,
                    game: val > 0 ? top.game : '',
                    ties: val > 0 ? sorted.filter(e => e[primaryKey] === val).map(e => e.game) : [],
                    startDate: val > 0 ? (span.startDate || '') : '',
                    endDate: val > 0 ? (span.endDate || '') : '',
                    isOngoing: val > 0 ? Boolean(span.isOngoing) : false
                };
            };

            const curWinPeak = pickPlayerPeak('curWin', 'periodBestWin');
            const curNotWinPeak = pickPlayerPeak('curNotWin', 'periodBestNotWin');
            const curLastPeak = pickPlayerPeak('curLast', 'periodBestLast');

            const allBestWinPeak = pickPlayerPeak('allTimeBestWin', 'curWin', 'allTimeBestWinSpan');
            const allBestNotWinPeak = pickPlayerPeak('allTimeBestNotWin', 'curNotWin', 'allTimeBestNotWinSpan');
            const allBestLastPeak = pickPlayerPeak('allTimeBestLast', 'curLast', 'allTimeBestLastSpan');

            const periodWinPeak = pickPlayerPeak('periodBestWin', 'curWin');
            const periodNotWinPeak = pickPlayerPeak('periodBestNotWin', 'curNotWin');
            const periodLastPeak = pickPlayerPeak('periodBestLast', 'curLast');

            const recentForm = histSorted.slice(-5).map(r => {
                const isWin = r.is_win_bool !== undefined ? Boolean(r.is_win_bool) : r['is win'] === '1';
                const isLast = Boolean(r.is_last_bool);
                return {
                    code: isWin ? 'W' : (isLast ? 'L' : 'M'),
                    game: r['game name'] || '',
                    date: r['end date'] || '',
                    rank: r.rank || '',
                    tableSize: r.table_size || 0,
                    score: r.score || ''
                };
            });

            return {
                username: info.username,
                display_name: info.display_name,
                fav_color: info.fav_color,
                current: {
                    win: curWinPeak.value,
                    winGame: curWinPeak.game,
                    winTies: curWinPeak.ties,
                    notWin: curNotWinPeak.value,
                    notWinGame: curNotWinPeak.game,
                    notWinTies: curNotWinPeak.ties,
                    last: curLastPeak.value,
                    lastGame: curLastPeak.game,
                    lastTies: curLastPeak.ties
                },
                allTimeBest: {
                    win: allBestWinPeak.value,
                    winGame: allBestWinPeak.game,
                    winTies: allBestWinPeak.ties,
                    winStart: allBestWinPeak.startDate,
                    winEnd: allBestWinPeak.endDate,
                    winOngoing: allBestWinPeak.isOngoing,
                    notWin: allBestNotWinPeak.value,
                    notWinGame: allBestNotWinPeak.game,
                    notWinTies: allBestNotWinPeak.ties,
                    notWinStart: allBestNotWinPeak.startDate,
                    notWinEnd: allBestNotWinPeak.endDate,
                    notWinOngoing: allBestNotWinPeak.isOngoing,
                    last: allBestLastPeak.value,
                    lastGame: allBestLastPeak.game,
                    lastTies: allBestLastPeak.ties,
                    lastStart: allBestLastPeak.startDate,
                    lastEnd: allBestLastPeak.endDate,
                    lastOngoing: allBestLastPeak.isOngoing
                },
                period: {
                    games: periodTotals.games,
                    wins: periodTotals.wins,
                    lasts: periodTotals.lasts,
                    winRate: periodTotals.winRate,
                    avgScore: periodTotals.avgScore,
                    bestWin: periodWinPeak.value,
                    bestWinGame: periodWinPeak.game,
                    bestNotWin: periodNotWinPeak.value,
                    bestNotWinGame: periodNotWinPeak.game,
                    bestLast: periodLastPeak.value,
                    bestLastGame: periodLastPeak.game
                },
                perGame,
                recentForm
            };
        });

        // Pick spotlight leader per streak metric across all (player, game) pairs
        const pickSpotlight = (curKey, bestKey) => {
            const active = allGameEntries.filter(e => e[curKey] > 0 || e[bestKey] > 0);
            if (active.length === 0) return null;

            const byCurrent = [...active].sort((a, b) =>
                (b[curKey] - a[curKey]) ||
                (b[bestKey] - a[bestKey]) ||
                (b.periodGames - a.periodGames) ||
                (b.lastPlayedSortKey - a.lastPlayedSortKey)
            );
            const byRecord = [...active].sort((a, b) =>
                (b[bestKey] - a[bestKey]) ||
                (b[curKey] - a[curKey]) ||
                (b.periodGames - a.periodGames) ||
                (b.lastPlayedSortKey - a.lastPlayedSortKey)
            );

            const showingCurrent = byCurrent[0][curKey] > 0;
            const ordered = showingCurrent ? byCurrent : byRecord;
            const top = ordered[0];
            const val = showingCurrent ? top[curKey] : top[bestKey];
            const recTop = byRecord[0];

            const ties = ordered
                .slice(1)
                .filter(e => (showingCurrent ? e[curKey] : e[bestKey]) === val)
                .map(e => ({
                    username: e.username,
                    display_name: e.display_name,
                    fav_color: e.fav_color,
                    game: e.game
                }));

            return {
                mode: showingCurrent ? 'current' : 'record',
                value: val,
                game: top.game,
                leader: {
                    username: top.username,
                    display_name: top.display_name,
                    fav_color: top.fav_color
                },
                ties,
                recordHolder: recTop[bestKey] > 0 ? {
                    username: recTop.username,
                    display_name: recTop.display_name,
                    fav_color: recTop.fav_color
                } : null,
                recordGame: recTop[bestKey] > 0 ? recTop.game : '',
                recordValue: recTop[bestKey]
            };
        };

        // Pick all-time record holder per streak metric across all (player, game) pairs
        const pickAllTimeSpotlight = (allKey, curKey, spanKey) => {
            const active = allGameEntries.filter(e => e[allKey] > 0);
            if (active.length === 0) return null;

            const ordered = [...active].sort((a, b) =>
                (b[allKey] - a[allKey]) ||
                (b[curKey] - a[curKey]) ||
                (b.lastPlayedSortKey - a.lastPlayedSortKey) ||
                a.game.localeCompare(b.game)
            );
            const top = ordered[0];
            const val = top[allKey];
            const topSpan = top[spanKey] || {};
            const ties = ordered
                .slice(1)
                .filter(e => e[allKey] === val)
                .map(e => {
                    const s = e[spanKey] || {};
                    return {
                        username: e.username,
                        display_name: e.display_name,
                        fav_color: e.fav_color,
                        game: e.game,
                        startDate: s.startDate || '',
                        endDate: s.endDate || '',
                        isOngoing: Boolean(s.isOngoing)
                    };
                });

            return {
                value: val,
                game: top.game,
                startDate: topSpan.startDate || '',
                endDate: topSpan.endDate || '',
                isOngoing: Boolean(topSpan.isOngoing),
                leader: {
                    username: top.username,
                    display_name: top.display_name,
                    fav_color: top.fav_color
                },
                ties
            };
        };

        // Build Top 10 all-time individual streak leaderboard across all (player, game) histories
        const buildAllTimeLeaderboard = (metricKey, limit = 10) => {
            const runsKey = `${metricKey}Runs`;
            const entries = [];
            allGameEntries.forEach(entry => {
                const runs = entry[runsKey] || [];
                runs.forEach(run => {
                    if (run.value > 0) {
                        entries.push({
                            username: entry.username,
                            display_name: entry.display_name,
                            fav_color: entry.fav_color,
                            game: entry.game,
                            value: run.value,
                            startDate: run.startDate,
                            endDate: run.endDate,
                            isOngoing: Boolean(run.isOngoing),
                            endSortKey: run.endSortKey || 0
                        });
                    }
                });
            });

            return entries
                .sort((a, b) =>
                    (b.value - a.value) ||
                    (Number(b.isOngoing) - Number(a.isOngoing)) ||
                    (b.endSortKey - a.endSortKey) ||
                    a.display_name.localeCompare(b.display_name) ||
                    a.game.localeCompare(b.game)
                )
                .slice(0, limit);
        };

        // Table size distribution for periodRows
        const tables = new Map();
        periodRows.forEach((r, idx) => {
            const tid = String(r['table id'] || `__row_${idx}`);
            if (!tables.has(tid)) tables.set(tid, r.table_size || 1);
        });
        const sizeMix = { p2: 0, p3: 0, p4: 0, other: 0, solo: 0 };
        tables.forEach(size => {
            if (size === 1) sizeMix.solo++;
            else if (size === 2) sizeMix.p2++;
            else if (size === 3) sizeMix.p3++;
            else if (size === 4) sizeMix.p4++;
            else sizeMix.other++;
        });

        return {
            players,
            spotlight: {
                win: pickSpotlight('curWin', 'periodBestWin'),
                notWin: pickSpotlight('curNotWin', 'periodBestNotWin'),
                last: pickSpotlight('curLast', 'periodBestLast')
            },
            allTime: {
                spotlight: {
                    win: pickAllTimeSpotlight('allTimeBestWin', 'curWin', 'allTimeBestWinSpan'),
                    notWin: pickAllTimeSpotlight('allTimeBestNotWin', 'curNotWin', 'allTimeBestNotWinSpan'),
                    last: pickAllTimeSpotlight('allTimeBestLast', 'curLast', 'allTimeBestLastSpan')
                },
                leaderboards: {
                    win: buildAllTimeLeaderboard('win'),
                    notWin: buildAllTimeLeaderboard('notWin'),
                    last: buildAllTimeLeaderboard('last')
                }
            },
            summary: {
                totalTables: tables.size,
                totalWins: periodRows.filter(r => r.is_win_bool || r['is win'] === '1').length,
                sizeMix
            }
        };
    },
    
    // Get dimension tables (for advanced use)
    getDimensions() {
        return {
            users: this.dimUsers,
            games: this.dimGames,
            aggPlayerGame: this.aggPlayerGame
        };
    }
};

// Export for use in other modules
if (typeof window !== 'undefined') {
    window.dataModule = dataModule;
}
if (typeof module !== 'undefined' && module.exports) {
    module.exports = dataModule;
}
