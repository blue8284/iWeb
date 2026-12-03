const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../utils.js');

test('computeDatePresetRange handles TM, LM, 3M, All and Jan->Dec rollover', () => {
    const novRef = new Date(2026, 10, 25); // 2026-11-25
    const tm = utils.computeDatePresetRange('TM', novRef);
    assert.equal(tm.preset, 'TM');
    assert.equal(tm.dateFrom, '2026-11-01');
    assert.equal(tm.dateTo, '2026-11-25');
    assert.equal(tm.label, 'This Month');

    const lm = utils.computeDatePresetRange('LM', novRef);
    assert.equal(lm.preset, 'LM');
    assert.equal(lm.dateFrom, '2026-10-01');
    assert.equal(lm.dateTo, '2026-10-31');
    assert.equal(lm.label, 'Last Month');

    const threeM = utils.computeDatePresetRange('3M', novRef);
    assert.equal(threeM.preset, '3M');
    assert.equal(threeM.dateFrom, '2026-09-01');
    assert.equal(threeM.dateTo, '2026-11-25');
    assert.equal(threeM.label, 'Last 3 Months');

    const all = utils.computeDatePresetRange('all', novRef);
    assert.equal(all.preset, 'all');
    assert.equal(all.dateFrom, '');
    assert.equal(all.dateTo, '');
    assert.equal(all.label, 'All Time');

    // January -> December rollover for LM and 3M
    const janRef = new Date(2026, 0, 15); // 2026-01-15
    const janLm = utils.computeDatePresetRange('LM', janRef);
    assert.equal(janLm.dateFrom, '2025-12-01');
    assert.equal(janLm.dateTo, '2025-12-31');

    const jan3M = utils.computeDatePresetRange('3M', janRef);
    assert.equal(jan3M.dateFrom, '2025-11-01');
    assert.equal(jan3M.dateTo, '2026-01-15');
});

const dataModule = require('../data.js');

function makeRow({ tableId, game = 'Harmonies', dateTime, rank, name, score, isWin, isFallen }) {
    return {
        'table id': String(tableId),
        'game name': game,
        'end date time': dateTime,
        'end date': dateTime.slice(0, 10),
        rank: String(rank),
        name,
        display_name: name.toUpperCase(),
        fav_color: '#38bdf8',
        score: String(score),
        'is win': isWin ? '1' : '0',
        'not win': isWin ? '0' : '1',
        'is fallen': isFallen ? '1' : '0'
    };
}

test('enrichTableRows ignores solo games for last-place and detects 2P/3P/4P last places', () => {
    const raw = [
        // Solo game: BGA marks rank=1, is_win=1, is_fallen=1 -> must NOT be is_last_bool
        makeRow({ tableId: 100, game: 'Mini Rogue', dateTime: '2026-10-28 10:00', rank: 1, name: 'alice', score: 20, isWin: true, isFallen: true }),
        // 2-player game
        makeRow({ tableId: 101, game: 'Point Salad', dateTime: '2026-10-29 12:00', rank: 1, name: 'alice', score: 90, isWin: true, isFallen: false }),
        makeRow({ tableId: 101, game: 'Point Salad', dateTime: '2026-10-29 12:00', rank: 2, name: 'bob', score: 70, isWin: false, isFallen: true }),
        // 3-player game (bob is 2nd/middle, carol is 3rd/last)
        makeRow({ tableId: 102, game: 'YRO', dateTime: '2026-11-02 15:00', rank: 1, name: 'alice', score: 50, isWin: true, isFallen: false }),
        makeRow({ tableId: 102, game: 'YRO', dateTime: '2026-11-02 15:00', rank: 2, name: 'bob', score: 42, isWin: false, isFallen: false }),
        makeRow({ tableId: 102, game: 'YRO', dateTime: '2026-11-02 15:00', rank: 3, name: 'carol', score: 30, isWin: false, isFallen: true }),
    ];

    const enriched = dataModule.enrichTableRows(raw);
    const solo = enriched.find(r => r['table id'] === '100');
    assert.equal(solo.table_size, 1);
    assert.equal(solo.is_win_bool, true);
    assert.equal(solo.is_last_bool, false);

    const bob2p = enriched.find(r => r['table id'] === '101' && r.name === 'bob');
    assert.equal(bob2p.table_size, 2);
    assert.equal(bob2p.is_last_bool, true);

    const bob3p = enriched.find(r => r['table id'] === '102' && r.name === 'bob');
    assert.equal(bob3p.table_size, 3);
    assert.equal(bob3p.is_last_bool, false);

    const carol3p = enriched.find(r => r['table id'] === '102' && r.name === 'carol');
    assert.equal(carol3p.is_last_bool, true);
});

test('computePlayerStreaks tracks current across months, period bests, and skips absent tables', () => {
    const history = dataModule.enrichTableRows([
        // Oct 28 (LM): 2P -> alice wins, bob lasts (carol absent)
        makeRow({ tableId: 1, dateTime: '2026-10-28 19:00', rank: 1, name: 'alice', score: 100, isWin: true, isFallen: false }),
        makeRow({ tableId: 1, dateTime: '2026-10-28 19:00', rank: 2, name: 'bob', score: 80, isWin: false, isFallen: true }),

        // Oct 30 (LM): 3P -> alice wins (2nd win in row), carol 2nd, bob 3rd/last (2nd last in row)
        makeRow({ tableId: 2, dateTime: '2026-10-30 20:00', rank: 1, name: 'alice', score: 110, isWin: true, isFallen: false }),
        makeRow({ tableId: 2, dateTime: '2026-10-30 20:00', rank: 2, name: 'carol', score: 95, isWin: false, isFallen: false }),
        makeRow({ tableId: 2, dateTime: '2026-10-30 20:00', rank: 3, name: 'bob', score: 70, isWin: false, isFallen: true }),

        // Nov 02 (TM): 2P -> alice wins (3rd win in row across month boundary!), carol 2nd/last (bob absent -> bob stays 2 last!)
        makeRow({ tableId: 3, dateTime: '2026-11-02 18:00', rank: 1, name: 'alice', score: 99, isWin: true, isFallen: false }),
        makeRow({ tableId: 3, dateTime: '2026-11-02 18:00', rank: 2, name: 'carol', score: 88, isWin: false, isFallen: true }),

        // Nov 05 (TM): 3P -> carol wins (breaks notWin=2 & last=1), alice 2nd (breaks win=3), bob 3rd/last (3rd last in row!)
        makeRow({ tableId: 4, dateTime: '2026-11-05 21:00', rank: 1, name: 'carol', score: 120, isWin: true, isFallen: false }),
        makeRow({ tableId: 4, dateTime: '2026-11-05 21:00', rank: 2, name: 'alice', score: 105, isWin: false, isFallen: false }),
        makeRow({ tableId: 4, dateTime: '2026-11-05 21:00', rank: 3, name: 'bob', score: 65, isWin: false, isFallen: true }),
    ]);

    const tmRows = history.filter(r => r['end date'] >= '2026-11-01');
    const result = dataModule.computePlayerStreaks(history, tmRows);
    const byName = Object.fromEntries(result.players.map(p => [p.username, p]));

    // Alice: current win=0 (lost latest), all-time best win=3, TM period best win=1, current notWin=1
    assert.equal(byName.alice.current.win, 0);
    assert.equal(byName.alice.current.notWin, 1);
    assert.equal(byName.alice.current.last, 0);
    assert.equal(byName.alice.period.bestWin, 1);
    assert.equal(byName.alice.allTimeBest.win, 3);

    // Bob: absent on Nov 02, so Oct 28 + Oct 30 + Nov 05 = 3 consecutive last places & 3 notWin!
    assert.equal(byName.bob.current.notWin, 3);
    assert.equal(byName.bob.current.last, 3);
    assert.equal(byName.bob.period.bestLast, 1);
    assert.equal(byName.bob.period.games, 1);

    // Carol: won latest on Nov 05 -> current win=1, notWin=0, last=0; TM bestLast=1
    assert.equal(byName.carol.current.win, 1);
    assert.equal(byName.carol.current.notWin, 0);
    assert.equal(byName.carol.current.last, 0);
    assert.equal(byName.carol.period.bestLast, 1);
    assert.equal(byName.carol.recentForm.map(f => f.code).join(','), 'M,L,W');

    // Summary table mix for TM (table 3 is 2P, table 4 is 3P)
    assert.equal(result.summary.totalTables, 2);
    assert.equal(result.summary.sizeMix.p2, 1);
    assert.equal(result.summary.sizeMix.p3, 1);
    assert.equal(result.summary.sizeMix.p4, 0);
});

test('computePlayerStreaks tracks streaks independently per (player, game) and exposes game names', () => {
    const history = dataModule.enrichTableRows([
        // Alice wins Harmonies #1
        makeRow({ tableId: 201, game: 'Harmonies', dateTime: '2026-11-01 18:00', rank: 1, name: 'alice', score: 100, isWin: true, isFallen: false }),
        makeRow({ tableId: 201, game: 'Harmonies', dateTime: '2026-11-01 18:00', rank: 2, name: 'bob', score: 80, isWin: false, isFallen: true }),

        // Alice plays YRO and finishes last -> must NOT break her Harmonies win streak!
        makeRow({ tableId: 202, game: 'YRO', dateTime: '2026-11-02 18:00', rank: 1, name: 'bob', score: 50, isWin: true, isFallen: false }),
        makeRow({ tableId: 202, game: 'YRO', dateTime: '2026-11-02 18:00', rank: 2, name: 'alice', score: 30, isWin: false, isFallen: true }),

        // Alice wins Harmonies #2 -> Harmonies win streak is now 2!
        makeRow({ tableId: 203, game: 'Harmonies', dateTime: '2026-11-03 18:00', rank: 1, name: 'alice', score: 110, isWin: true, isFallen: false }),
        makeRow({ tableId: 203, game: 'Harmonies', dateTime: '2026-11-03 18:00', rank: 2, name: 'bob', score: 75, isWin: false, isFallen: true }),
    ]);

    const result = dataModule.computePlayerStreaks(history, history);
    const byName = Object.fromEntries(result.players.map(p => [p.username, p]));

    // Alice: 2 consecutive wins in Harmonies (despite losing YRO in between), and 1 last in YRO
    assert.equal(byName.alice.current.win, 2);
    assert.equal(byName.alice.current.winGame, 'Harmonies');
    assert.equal(byName.alice.current.last, 1);
    assert.equal(byName.alice.current.lastGame, 'YRO');

    // Bob: 2 consecutive notWin & last in Harmonies (despite winning YRO in between)
    assert.equal(byName.bob.current.notWin, 2);
    assert.equal(byName.bob.current.notWinGame, 'Harmonies');
    assert.equal(byName.bob.current.last, 2);
    assert.equal(byName.bob.current.lastGame, 'Harmonies');

    // Spotlight reports both player and game
    assert.equal(result.spotlight.win.leader.username, 'alice');
    assert.equal(result.spotlight.win.game, 'Harmonies');
    assert.equal(result.spotlight.win.value, 2);
    assert.equal(result.spotlight.last.leader.username, 'bob');
    assert.equal(result.spotlight.last.game, 'Harmonies');
    assert.equal(result.spotlight.last.value, 2);
});

test('computePlayerStreaks exposes allTime spotlight, date spans, isOngoing, and leaderboards', () => {
    const history = dataModule.enrichTableRows([
        // Alice wins 3 Harmonies in Oct, then loses 1 Harmonies in Nov -> all-time win = 3 (not ongoing)
        makeRow({ tableId: 301, game: 'Harmonies', dateTime: '2026-10-01 18:00', rank: 1, name: 'alice', score: 100, isWin: true, isFallen: false }),
        makeRow({ tableId: 301, game: 'Harmonies', dateTime: '2026-10-01 18:00', rank: 2, name: 'bob', score: 80, isWin: false, isFallen: true }),

        makeRow({ tableId: 302, game: 'Harmonies', dateTime: '2026-10-05 18:00', rank: 1, name: 'alice', score: 102, isWin: true, isFallen: false }),
        makeRow({ tableId: 302, game: 'Harmonies', dateTime: '2026-10-05 18:00', rank: 2, name: 'bob', score: 78, isWin: false, isFallen: true }),

        makeRow({ tableId: 303, game: 'Harmonies', dateTime: '2026-10-10 18:00', rank: 1, name: 'alice', score: 105, isWin: true, isFallen: false }),
        makeRow({ tableId: 303, game: 'Harmonies', dateTime: '2026-10-10 18:00', rank: 2, name: 'bob', score: 75, isWin: false, isFallen: true }),

        // Nov: Bob wins Harmonies -> breaks Alice win=3 & breaks Bob's 3-game last/notWin streak!
        makeRow({ tableId: 304, game: 'Harmonies', dateTime: '2026-11-12 19:00', rank: 1, name: 'bob', score: 110, isWin: true, isFallen: false }),
        makeRow({ tableId: 304, game: 'Harmonies', dateTime: '2026-11-12 19:00', rank: 2, name: 'alice', score: 90, isWin: false, isFallen: true }),

        // Nov: Carol loses 2 in YRO -> ongoing all-time notWin=2 & last=2
        makeRow({ tableId: 305, game: 'YRO', dateTime: '2026-11-14 20:00', rank: 1, name: 'bob', score: 60, isWin: true, isFallen: false }),
        makeRow({ tableId: 305, game: 'YRO', dateTime: '2026-11-14 20:00', rank: 2, name: 'carol', score: 40, isWin: false, isFallen: true }),

        makeRow({ tableId: 306, game: 'YRO', dateTime: '2026-11-15 20:00', rank: 1, name: 'bob', score: 62, isWin: true, isFallen: false }),
        makeRow({ tableId: 306, game: 'YRO', dateTime: '2026-11-15 20:00', rank: 2, name: 'carol', score: 42, isWin: false, isFallen: true }),
    ]);

    const tmRows = history.filter(r => r['end date'] >= '2026-11-01');
    const result = dataModule.computePlayerStreaks(history, tmRows);

    // All-time win record spotlight: Alice 3 (Oct 01 -> Oct 10, no longer ongoing)
    assert.equal(result.allTime.spotlight.win.leader.username, 'alice');
    assert.equal(result.allTime.spotlight.win.value, 3);
    assert.equal(result.allTime.spotlight.win.game, 'Harmonies');
    assert.equal(result.allTime.spotlight.win.startDate, '2026-10-01');
    assert.equal(result.allTime.spotlight.win.endDate, '2026-10-10');
    assert.equal(result.allTime.spotlight.win.isOngoing, false);

    // All-time last record spotlight: Bob 3 (Oct 01 -> Oct 10)
    assert.equal(result.allTime.spotlight.last.leader.username, 'bob');
    assert.equal(result.allTime.spotlight.last.value, 3);
    assert.equal(result.allTime.spotlight.last.isOngoing, false);

    // Leaderboard includes Alice (Harmonies: 3) and Bob (YRO: 2, ongoing)
    const winBoard = result.allTime.leaderboards.win;
    assert.equal(winBoard[0].username, 'alice');
    assert.equal(winBoard[0].value, 3);
    assert.equal(winBoard[1].username, 'bob');
    assert.equal(winBoard[1].value, 2);
    assert.equal(winBoard[1].game, 'YRO');
    assert.equal(winBoard[1].isOngoing, true);

    const lastBoard = result.allTime.leaderboards.last;
    assert.equal(lastBoard[0].username, 'bob');
    assert.equal(lastBoard[0].value, 3);
    const carolLast = lastBoard.find(x => x.username === 'carol');
    assert.equal(carolLast.value, 2);
    assert.equal(carolLast.isOngoing, true);
    assert.equal(carolLast.startDate, '2026-11-14');
    assert.equal(carolLast.endDate, '2026-11-15');
});

test('allTime.leaderboards returns top 10 individual streaks including repeat player+game runs', () => {
    const raw = [];
    let tableId = 500;
    const addMatch = (game, dayOffset, winner, loser) => {
        const day = String(1 + dayOffset).padStart(2, '0');
        const dateTime = `2026-10-${day} 19:00`;
        tableId++;
        raw.push(makeRow({ tableId, game, dateTime, rank: 1, name: winner, score: 100, isWin: true, isFallen: false }));
        raw.push(makeRow({ tableId, game, dateTime, rank: 2, name: loser, score: 60, isWin: false, isFallen: true }));
    };

    // Alice has TWO separate win streaks in Harmonies: 4 wins, then 1 loss, then 3 wins (ongoing)
    let d = 0;
    for (let i = 0; i < 4; i++) addMatch('Harmonies', d++, 'alice', 'bob');
    addMatch('Harmonies', d++, 'bob', 'alice'); // breaks Alice's 4-win streak
    for (let i = 0; i < 3; i++) addMatch('Harmonies', d++, 'alice', 'bob');

    // Add 9 more 1-win / 2-win streaks across other games so total win runs > 10
    const extraGames = ['YRO', 'Castle Combo', 'Faraway', 'Splendor', '7 Wonders', 'Wingspan', 'Pixies', 'Lure', 'Fromage'];
    extraGames.forEach((game, idx) => {
        const len = idx === 0 ? 2 : 1;
        for (let i = 0; i < len; i++) addMatch(game, d++, 'carol', 'dave');
    });

    const history = dataModule.enrichTableRows(raw);
    const result = dataModule.computePlayerStreaks(history, history);
    const winBoard = result.allTime.leaderboards.win;

    assert.equal(winBoard.length, 10);
    // #1: Alice Harmonies 4 (ended), #2: Alice Harmonies 3 (ongoing), #3: Carol YRO 2 (ongoing)
    assert.equal(winBoard[0].username, 'alice');
    assert.equal(winBoard[0].game, 'Harmonies');
    assert.equal(winBoard[0].value, 4);
    assert.equal(winBoard[0].isOngoing, false);

    assert.equal(winBoard[1].username, 'alice');
    assert.equal(winBoard[1].game, 'Harmonies');
    assert.equal(winBoard[1].value, 3);
    assert.equal(winBoard[1].isOngoing, true);

    assert.equal(winBoard[2].username, 'carol');
    assert.equal(winBoard[2].game, 'YRO');
    assert.equal(winBoard[2].value, 2);

    // Every entry in notWin/last boards is also capped at <= 10
    assert.ok(result.allTime.leaderboards.notWin.length <= 10);
    assert.ok(result.allTime.leaderboards.last.length <= 10);
});
