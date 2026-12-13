import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createEngine, revisionTimes } from '../dist/core/engine.mjs';
import { addBundle, bundleFromCSV, combine, emptyBundle, validQuote } from '../dist/core/import.mjs';
import { encodeCSV, parseCSV } from '../dist/core/csv.mjs';
import { actualOutcome, actualSettlement, compare, mainMarket, marketModel } from '../dist/core/markets.mjs';
import { tennisDistribution } from '../dist/core/tennis.mjs';
import { iso, ms, sum } from '../dist/core/math.mjs';
import { backtest } from '../dist/core/backtest.mjs';

const release = JSON.parse(await readFile(new URL('../dist/data/replay.json', import.meta.url), 'utf8'));
const engine = createEngine(release);
const get = id => release.events.find(row => row.id === id);
const close = (value, expected, eps = 1e-8) => assert.ok(Math.abs(value - expected) < eps, value + ' ≠ ' + expected);

test('real replay for each sport is forecast, settled and timestamped', () => {
  const ids = ['nba-401705070', 'tennis-140450', 'nfl-2024_10_CIN_BAL', 'wc-3869685'];
  const results = [[118, 97], [2, 3], [35, 34], [2, 2]];
  ids.forEach((id, i) => {
    const event = get(id);
    assert.deepEqual([event.result.home, event.result.away], results[i]);
    const offers = release.odds.filter(row => row.eventId === id).map(row => validQuote(row, event));
    const revisions = revisionTimes(event, engine.changes.get(id) ?? [], Date.now(), offers);
    assert.equal(revisions[0].label, 'Original forecast');
    const forecast = engine.forecast(event, revisions.at(-1).at);
    close(sum(Object.values(forecast.probability)), 1, 1e-6);
    assert.ok(revisions.every(row => ms(row.at) < ms(event.start)));
    assert.ok(offers.length > 0);
    for (const quote of offers) {
      const corrected = compare(event, engine.forecast(event, quote.at), quote);
      close(sum(corrected.rows.map(row => row.noVig)), 1);
      close(sum(corrected.rows.map(row => row.model.conditional)), 1);
    }
  });
  assert.equal(get('tennis-140450').result.totalGames, 47);
  const argentina = get('wc-3869685');
  assert.equal(actualOutcome(argentina, mainMarket(argentina)), 'draw');
  assert.equal(actualOutcome(argentina, { market: 'qualify', rule: 'qualify' }), 'home');
  assert.deepEqual(argentina.result.penalties, [4, 2]);
  assert.deepEqual(argentina.result.extraTime, [3, 3]);
});

test('questionable NBA starter changes team odds and minute allocation', () => {
  const event = get('nba-401705069');
  const scenarios = engine.scenarios(event, '2025-01-07T15:00:00Z');
  const jalen = scenarios.find(row => row.status.player === 'Jalen Green');
  assert.ok(jalen.plays.probability.away > jalen.sits.probability.away);
  assert.ok(jalen.gain.some(row => row.minutes > 0));
  for (const game of [jalen.plays, jalen.sits]) {
    assert.ok(sum(game.players.home.map(row => row.minutes)) <= 240.0001);
    assert.ok(sum(game.players.away.map(row => row.minutes)) <= 240.0001);
  }
  const dal = get('nba-401705070');
  const updated = engine.forecast(dal, '2025-01-07T22:45:00Z');
  assert.ok(!updated.players.away.some(row => row.name === "D'Angelo Russell" && row.minutes > 0));
  assert.ok(updated.players.home.some(row => row.name === 'Kyrie Irving' && row.minutes === 0));
});

test('tennis scoring engine preserves probability and format on symmetric and skewed matches', () => {
  for (const [home, away, format, breaker] of [[0.63, 0.63, 3, 7], [0.63, 0.63, 5, 10], [0.71, 0.57, 5, 10]]) {
    const forecast = tennisDistribution(home, away, format, breaker);
    close(sum(Object.values(forecast.games)), 1);
    close(sum(forecast.scores.map(row => row.p)), 1);
    assert.ok(forecast.scores.every(row => Math.max(row.home, row.away) === (format + 1) / 2));
    if (home === away) close(forecast.probability.home, 0.5);
    else assert.ok(forecast.probability.home > 0.5);
  }
});

test('dated forecast is invariant to result payloads and updates that were later unavailable', () => {
  const target = get('nba-401705070');
  const cutoff = '2025-01-07T19:00:00Z';
  const before = engine.forecast(target, cutoff);
  const later = {
    ...release,
    events: release.events.map(event => event.id === target.id || ms(event.result?.availableAt) > ms(cutoff) ?
      { ...event, result: { ...event.result, home: 200, away: 20 } } : event),
    updates: release.updates.map(row => ms(row.at) > ms(cutoff) ? { ...row, status: 'in', impact: 30 } : row)
  };
  assert.deepEqual(createEngine(later).forecast(later.events.find(row => row.id === target.id), cutoff), before);
  assert.throws(() => engine.forecast(target, target.start), /before kickoff/);
});

test('deciding outcomes normalize correctly with ties, pushes and tennis retirement', () => {
  const nba = get('nba-401705070');
  const forecast = engine.forecast(nba, '2025-01-07T22:45:00Z');
  const total = marketModel(nba, forecast, { market: 'total', line: 215, rule: 'incl_ot' });
  assert.ok(total.push > 0);
  for (const row of total.prices) close(row.fair, (1 - total.push) / row.probability);
  assert.equal(actualOutcome(nba, { market: 'total', line: 215, rule: 'incl_ot' }), 'push');
  const tennis = { ...get('tennis-140450'), result: { void: true, completedSets: 1, officialWinner: 'home' } };
  const quote = { market: 'h2h', rule: 'tennis_retire_refund' };
  assert.equal(actualSettlement(tennis, quote, 'home'), 'won');
  assert.equal(actualSettlement(tennis, quote, 'away'), 'void');
});

test('CSV groups whole snapshots and validates provenance, activation and replay chronology', () => {
  const headers = ['kind','event_id','at','bookmaker','market','rule','option','decimal','source'];
  const base = {
    kind: 'odds', event_id: 'wc-3869685', at: '2022-12-18T21:50:00+08:00',
    bookmaker: '1xBet', market: 'h2h', rule: '90_min', decimal: 3.4, source: 'Example, quoted "source"'
  };
  const rows = ['home','draw','away'].map(option => ({ ...base, option }));
  const encoded = encodeCSV(headers, rows);
  assert.equal(parseCSV(encoded)[0].source, base.source);
  const imported = bundleFromCSV(encoded);
  const workspace = addBundle(release, emptyBundle(), imported);
  assert.equal(workspace.odds.length, 1);
  assert.equal(workspace.odds[0].at, '2022-12-18T13:50:00.000Z');
  assert.equal(addBundle(release, workspace, imported).odds.length, 1);
  assert.throws(() => addBundle(release, workspace,
    bundleFromCSV(encodeCSV(headers, rows.filter(row => row.option !== 'draw')))), /all outcomes/);
  assert.throws(() => addBundle(release, workspace,
    bundleFromCSV(encodeCSV(headers, rows.map(row => ({ ...row, at: '2022-12-18T23:59:00+08:00' }))))), /pregame/);
});

test('a league extension and imported result are available through the standard engine', () => {
  const start = '2026-01-01T08:00:00Z';
  const event = { id: 'pba-fixture', sport: 'basketball', league: 'PBA', start,
    home: { name: 'Home team' }, away: { name: 'Away team' }, source: { name: 'fixture test' } };
  const addition = {
    leagues: [{ id: 'PBA', label: 'PBA test', sport: 'basketball', basedOn: 'NBA', base: 101 }],
    events: [event],
    results: [{ eventId: event.id, result: { home: 105, away: 100, availableAt: '2026-01-01T11:00:00Z',
      source: { name: 'result test' } } }]
  };
  const combined = combine(release, addBundle(release, emptyBundle(), addition));
  const model = createEngine(combined);
  const row = combined.events.find(row => row.id === event.id);
  assert.equal(row.result.home, 105);
  close(model.forecast(row, '2026-01-01T06:00:00Z').total, 202);
});

test('walk-forward report counts held-out events and complete quoted markets', () => {
  const report = backtest(release);
  assert.equal(report.events, sum(report.leagues.map(row => row.n)));
  assert.ok(report.events > 2000);
  assert.equal(new Set(release.events.map(row => row.id)).size, release.events.length);
  assert.equal(report.matched, 10);
  assert.deepEqual(new Set(report.leagues.map(row => row.sport)), new Set(['basketball','tennis','nfl','soccer']));
  for (const row of report.leagues) {
    assert.ok(row.markets.find(market => market.key === 'winner').full.n > 30);
    assert.ok(row.matched.every(market => market.model.small && market.book.small));
  }
});
