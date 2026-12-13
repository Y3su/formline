import { mkdir, writeFile } from 'node:fs/promises';
import { createEngine, MODEL_VERSION } from '../dist/core/engine.mjs';
import { DAYS, avg, iso, ms, pairOutcome, poisson } from '../dist/core/math.mjs';
import { scoreTable, soccer } from '../dist/core/soccer.mjs';
import { championsResults, domesticSeason } from './soccer-results.mjs';

const competitions = [
  { id: 'EPL', label: 'Premier League', code: 'E0', zone: 'Europe/London', matches: 380 },
  { id: 'ph-soccer-3007689', label: 'Primeira Liga', code: 'P1', zone: 'Europe/Lisbon', matches: 306 },
  { id: 'ph-soccer-118587', label: 'UEFA Champions League' }
];
const protocol = {
  currentModel: MODEL_VERSION, domesticSeasons: ['2223', '2324', '2425', '2526'], championsFrom: '2024-08-01',
  testFrom: '2025-07-01', testUntil: '2026-07-01', checkpointsMinutes: [60, 15], releaseCheckpointMinutes: 60,
  resultDelayHours: 9, maxTeamAgeDays: 730, halfLifeDays: 240, priorGoals: 10, fitPasses: 12,
  bootstrapDraws: 5000, confidence: 0.95, maxRelativeRegression: 0.01
};
const measures = ['resultBrier', 'exactLogLoss', 'totalMAE'];
const modes = ['baseline', 'current', 'candidate'];
const outcomes = ['home', 'draw', 'away'];
const fixed = number => Number(number.toFixed(8));

function leagueRates(prior, day, neutral) {
  const recent = prior.filter(game => day - ms(game.start) <= 365 * DAYS && !game.neutral);
  const home = avg(recent.map(game => game.result.home), 1.45);
  const away = avg(recent.map(game => game.result.away), 1.20);
  const mean = (home + away) / 2;
  return neutral ? { home: mean, away: mean } : { home, away };
}

function currentProfiles(spec, previous, cutoff) {
  if (spec.id === 'EPL') return [];
  // Catalog matchups derive their goal prior from a recent scoreboard window.
  const firstMonth = new Date(cutoff);
  firstMonth.setUTCDate(1);
  firstMonth.setUTCHours(0, 0, 0, 0);
  firstMonth.setUTCMonth(firstMonth.getUTCMonth() - 2);
  const recent = previous.filter(match => ms(match.start) >= ms(firstMonth) && ms(match.start) + DAYS < cutoff);
  const base = avg(recent.map(match => (match.result.home + match.result.away) / 2), 1.45);
  return [{ id: spec.id, basedOn: 'EPL', label: spec.label, base }];
}

function opponentAdjusted(previous, event, at) {
  const rows = previous.filter(game => at - ms(game.start) <= protocol.maxTeamAgeDays * DAYS).flatMap(game => {
    const weight = 2 ** (-(at - ms(game.start)) / (DAYS * protocol.halfLifeDays));
    return ['home', 'away'].map((side, i) => ({ attack: game[side].id, defense: game[i ? 'home' : 'away'].id,
      side, neutral: game.neutral, goals: game.result[side], weight }));
  });
  const base = leagueRates(previous, at, false);
  const neutral = (base.home + base.away) / 2;
  const attack = new Map(), defense = new Map();
  const get = (map, key) => map.get(key) ?? 1;
  for (let pass = 0; pass < protocol.fitPasses; pass++) {
    for (const [name, target, opposing] of [['attack', attack, defense], ['defense', defense, attack]]) {
      const opponent = name === 'attack' ? 'defense' : 'attack';
      const totals = new Map();
      for (const row of rows) {
        const key = row[name];
        const totalsForTeam = totals.get(key) ?? [protocol.priorGoals, protocol.priorGoals];
        totalsForTeam[0] += row.weight * row.goals;
        totalsForTeam[1] += row.weight * (row.neutral ? neutral : base[row.side]) * get(opposing, row[opponent]);
        totals.set(key, totalsForTeam);
      }
      for (const [key, [actual, expected]] of totals) target.set(key, actual / expected);
    }
  }
  const venue = event.neutral ? { home: neutral, away: neutral } : base;
  return { home: venue.home * get(attack, event.home.id) * get(defense, event.away.id),
    away: venue.away * get(attack, event.away.id) * get(defense, event.home.id) };
}

function score(expected, truth) {
  const { probability, scores } = scoreTable(expected.home, expected.away);
  const observed = pairOutcome(truth.home, truth.away);
  const actualExact = poisson(expected.home, truth.home)[truth.home] * poisson(expected.away, truth.away)[truth.away];
  return { expected, probability, mostLikely: scores[0],
    resultBrier: outcomes.reduce((sum, key) => sum + (probability[key] - Number(key === observed)) ** 2, 0),
    exactLogLoss: -Math.log(actualExact), totalMAE: Math.abs(expected.home + expected.away - truth.home - truth.away) };
}

function calibration(rows, mode, outcome) {
  const bins = Array.from({ length: 10 }, () => []);
  for (const row of rows) bins[Math.min(9, Math.floor(row[mode].probability[outcome] * 10))].push(row);
  return bins.flatMap((group, i) => group.length ? [{ from: i / 10, to: (i + 1) / 10, n: group.length,
    forecast: fixed(avg(group.map(row => row[mode].probability[outcome]))),
    observed: fixed(avg(group.map(row => Number(row.observed === outcome)))) }] : []);
}

function pairedInterval(rows, metric, reference) {
  const weeks = new Map();
  for (const row of rows) {
    const week = Math.floor((ms(row.start) + 3 * DAYS) / (7 * DAYS));
    const group = weeks.get(week) ?? { candidate: 0, reference: 0 };
    group.candidate += row.candidate[metric];
    group.reference += row[reference][metric];
    weeks.set(week, group);
  }
  let seed = 32841;
  const groups = [...weeks.values()];
  const draws = Array.from({ length: protocol.bootstrapDraws }, () => {
    let candidate = 0, baseline = 0;
    for (let i = 0; i < groups.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const sample = groups[Math.floor(seed * groups.length / 4294967296)];
      candidate += sample.candidate;
      baseline += sample.reference;
    }
    return candidate / baseline - 1;
  }).sort((a, b) => a - b);
  const tail = (1 - protocol.confidence) / 2;
  return { relativeChange: fixed(avg(rows.map(row => row.candidate[metric])) / avg(rows.map(row => row[reference][metric])) - 1),
    low: fixed(draws[Math.floor(draws.length * tail)]), high: fixed(draws[Math.floor(draws.length * (1 - tail))]) };
}

const sets = await Promise.all(competitions.map(async spec => {
  if (!spec.code) return championsResults(spec, protocol.championsFrom, protocol.testUntil, protocol.resultDelayHours);
  const seasons = await Promise.all(protocol.domesticSeasons.map(season => domesticSeason(spec, season, protocol.resultDelayHours)));
  return { events: seasons.flatMap(season => season.events), evidence: seasons.map(season => season.evidence),
    exclusions: [], adjustments: [] };
}));

const rowsByCompetition = sets.map(({ events }, i) => {
  const spec = competitions[i];
  const due = events.toSorted((a, b) => ms(a.start) - ms(b.start) || a.id.localeCompare(b.id));
  return due.filter(event => ms(event.start) >= ms(protocol.testFrom)).flatMap(({ result, ...event }) => {
    const actual = { home: result.home, away: result.away };
    return protocol.checkpointsMinutes.map(minutes => {
      const cutoff = ms(event.start) - minutes * 60_000;
      const previous = due.filter(match => ms(match.result.availableAt) <= cutoff);
      const recent = new Set(['home', 'away'].flatMap(side => previous.filter(match =>
        match.home.id === event[side].id || match.away.id === event[side].id).slice(-5)));
      const engine = createEngine({ events: [event, ...recent], leagues: currentProfiles(spec, previous, cutoff) });
      return { league: spec.id, id: event.id, start: event.start, at: iso(cutoff), minutes,
        home: event.home.name, away: event.away.name, observed: pairOutcome(actual.home, actual.away), actual,
        resultSource: result.source.url, baseline: score(leagueRates(previous, cutoff, event.neutral), actual),
        current: score(soccer(engine.context(event, iso(cutoff)), 'full', null).expected, actual),
        candidate: score(opponentAdjusted(previous, event, cutoff), actual) };
    });
  });
});

const leagues = sets.map(({ events, evidence, exclusions, adjustments }, i) => {
  const { id, label } = competitions[i];
  const rows = rowsByCompetition[i].filter(row => row.minutes === protocol.releaseCheckpointMinutes);
  const metrics = Object.fromEntries(modes.map(mode => [mode,
    Object.fromEntries(measures.map(metric => [metric, fixed(avg(rows.map(row => row[mode][metric])))]))]));
  const comparisons = Object.fromEntries(['baseline', 'current'].map(reference => [reference,
    Object.fromEntries(measures.map(metric => [metric, pairedInterval(rows, metric, reference)]))]));
  const results = Object.values(comparisons.current);
  const passesReplayGate = !exclusions.length && results.some(value => value.high < 0) &&
    results.every(value => value.high <= protocol.maxRelativeRegression);
  return { id, label, historyN: events.length - rows.length, n: rows.length, from: rows[0].start, to: rows.at(-1).start,
    evidence, exclusions, adjustments, coverage: { historicalTeamResults: rows.length, timestampedLineups: 0, verifiedPhilippineMarkets: 0,
      shotXg: 0, crossLeagueOpponentHistory: 0 }, metrics, comparisons, passesReplayGate,
    calibration: Object.fromEntries(modes.map(mode => [mode,
      Object.fromEntries(outcomes.map(outcome => [outcome, calibration(rows, mode, outcome)]))])) };
});

const out = new URL('../output/', import.meta.url);
await mkdir(out, { recursive: true });
const report = { protocol, predictionType: 'Reconstructed pregame team forecasts', leagues,
  coverageNote: 'Archived results only. This replay does not include verified pregame lineups, xG, Philippine quotes or cross-league inputs. Current Formline is reconstructed from up to five same-competition results per team and the recent scoring prior used by the catalog; live sources can differ.' };
await Promise.all([
  writeFile(new URL('soccer-team-benchmark.json', out), JSON.stringify(report, null, 2) + '\n'),
  writeFile(new URL('soccer-team-predictions.jsonl', out), rowsByCompetition.flat().map(row => JSON.stringify(row)).join('\n') + '\n')
]);
for (const league of leagues) console.log(JSON.stringify({ league: league.label, n: league.n, history: league.historyN,
  metrics: league.metrics, vsCurrent: league.comparisons.current, passesReplayGate: league.passesReplayGate,
  exclusions: league.exclusions.length, extraTimeOrShootout: league.adjustments.length }));
