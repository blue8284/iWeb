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
