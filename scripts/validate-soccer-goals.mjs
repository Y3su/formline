import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { parseCSV } from '../dist/core/csv.mjs';
import { createEngine } from '../dist/core/engine.mjs';
import { avg, DAYS, HOURS, iso, ms, poisson, slug, sum } from '../dist/core/math.mjs';
import { admissibleRho, calibratedGoalRates, lowScoreFactor, soccer } from '../dist/core/soccer.mjs';

const leagues = [
  { id: 'EPL', label: 'Premier League', code: 'E0', zone: 'Europe/London', matches: 380 },
  { id: 'ph-soccer-3007689', label: 'Primeira Liga', code: 'P1', zone: 'Europe/Lisbon', matches: 306 }
];
const seasons = ['2122', '2223', '2324', '2425', '2526'];
const protocol = {
  fitFrom: '2022-07-01', testFrom: '2024-07-01', testUntil: '2026-07-01',
  effectiveFrom: '2026-08-01', cutoffMinutes: 60, resultDelayHours: 9,
  minMatches: 300, trials: 5000, confidence: 0.95,
  margins: { exactLogLoss: 0.025, totalMAE: 0.035, overBrier: 0.0075 }
};
const modes = ['current', 'baseline', 'candidate'];
const fixed = (x, places = 6) => Number(x.toFixed(places));
const cache = new URL('../.cache/', import.meta.url);
const out = new URL('../output/', import.meta.url);
const publish = process.argv.includes('--publish-report');
await Promise.all([mkdir(cache, { recursive: true }), mkdir(out, { recursive: true })]);

async function seasonResults(spec, season) {
  const url = 'https://www.football-data.co.uk/mmz4281/' + season + '/' + spec.code + '.csv';
  const path = new URL('soccer-' + spec.code + '-' + season + '.csv', cache);
  let csv = await readFile(path, 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  const downloaded = csv === undefined;
  if (downloaded) {
    const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error(url + ' returned ' + response.status);
    csv = await response.text();
  }
  const zone = new Intl.DateTimeFormat('en', { timeZone: spec.zone, timeZoneName: 'longOffset' });
  const source = { name: 'Football-Data.co.uk', url };
  const team = name => ({ id: slug(name), name });
  const events = parseCSV(csv).filter(row => row.Div === spec.code && /^\d+$/.test(row.FTHG) && /^\d+$/.test(row.FTAG)).map(row => {
    if (!/^\d{2}\/\d{2}\/\d{4}$/.test(row.Date) || !/^\d{2}:\d{2}$/.test(row.Time) || !row.HomeTeam || !row.AwayTeam) {
      throw new Error('Missing fixture date, kickoff time or team in ' + url);
    }
    const date = row.Date.split('/').reverse().join('-');
    const local = ms(date + 'T' + row.Time + ':00Z');
    const offset = zone.formatToParts(local).find(part => part.type === 'timeZoneName').value;
    const hours = Number(offset.match(/GMT([+-]\d+):00/)?.[1] ?? 0);
    const start = iso(local - hours * HOURS);
    const home = team(row.HomeTeam), away = team(row.AwayTeam);
    const id = spec.code + '-' + date + '-' + home.id + '-' + away.id;
    return { id, providerId: id, sport: 'soccer', league: spec.id, start, home, away, source,
      result: { home: +row.FTHG, away: +row.FTAG, availableAt: iso(ms(start) + protocol.resultDelayHours * HOURS), source } };
  });
  const pairs = new Set(events.map(event => event.home.id + '|' + event.away.id));
  if (events.length !== spec.matches || pairs.size !== spec.matches) {
    throw new Error('Expected ' + spec.matches + ' distinct completed fixtures in ' + url + ', found ' + events.length);
  }
  if (downloaded) await writeFile(path, csv);
  return { events, evidence: { season, url, n: events.length, sha256: createHash('sha256').update(csv).digest('hex') } };
}

function reconstruct(spec, events) {
  const profile = spec.id === 'EPL' ? [] : [{ id: spec.id, basedOn: 'EPL', label: spec.label }];
  const ordered = events.toSorted((a, b) => ms(a.start) - ms(b.start));
  return ordered.filter(event => event.start >= protocol.fitFrom && event.start < protocol.testUntil).map(event => {
    const cutoff = ms(event.start) - protocol.cutoffMinutes * 60000;
    const previous = ordered.filter(match => ms(match.result.availableAt) <= cutoff);
    const recent = [event.home.id, event.away.id].flatMap(id =>
      previous.filter(match => match.home.id === id || match.away.id === id).slice(-5));
    const { result, ...fixture } = event;
    const engine = createEngine({ events: [...new Set(recent), fixture], leagues: profile });
    const at = iso(cutoff);
    const current = soccer(engine.context(fixture, at), 'full', null).expected;
    const lastYear = previous.filter(match => ms(match.start) >= cutoff - 365 * DAYS);
    if (!lastYear.length) throw new Error('Missing league baseline history for ' + event.id);
    const baseline = Object.fromEntries(['home', 'away'].map(side => [side, avg(lastYear.map(match => match.result[side]))]));
    return { eventId: event.id, start: event.start, at, actual: { home: result.home, away: result.away },
      source: event.source.url, current, baseline };
  });
}

function evaluate(actual, expected, rho = 0) {
  const { home, away } = expected;
  const h = poisson(home, Math.max(2, actual.home));
  const a = poisson(away, Math.max(2, actual.away));
  const adjustedRho = admissibleRho(rho, home, away);
  const probability = (i, j) => h[i] * a[j] * lowScoreFactor(i, j, home, away, adjustedRho);
  const over = 1 - (probability(0, 0) + probability(0, 1) + probability(1, 0) +
    probability(1, 1) + probability(2, 0) + probability(0, 2));
  const observedTotal = actual.home + actual.away;
  const expectedTotal = home + away;
  return {
    exactLogLoss: -Math.log(probability(actual.home, actual.away)),
    totalMAE: Math.abs(expectedTotal - observedTotal),
    totalBias: expectedTotal - observedTotal,
    overBrier: (over - Number(observedTotal >= 3)) ** 2,
    oneOne: probability(1, 1), over, expectedTotal, expected, rho: adjustedRho
  };
}

function fit(training) {
  const scale = Object.fromEntries(['home', 'away'].map(side => [side,
    fixed(sum(training.map(row => row.actual[side])) / sum(training.map(row => row.current[side])))]));
  const base = { scale, effectiveFrom: protocol.effectiveFrom };
  let best = { rho: 0, loss: Infinity };
  for (let step = -20; step <= 20; step++) {
    const rho = step / 100;
    const loss = avg(training.map(row => evaluate(row.actual, calibratedGoalRates(row.current, base), rho).exactLogLoss));
    if (loss < best.loss) best = { rho, loss };
  }
  return { ...base, rho: best.rho };
}

function calibrationBins(rows, mode, key, truth) {
  const bins = new Map();
  for (const row of rows) {
    const p = row[mode][key];
    const bin = Math.min(9, Math.floor(p * 10));
    const group = bins.get(bin) ?? { n: 0, forecast: 0, observed: 0 };
    group.n++;
    group.forecast += p;
    group.observed += Number(truth(row.actual));
    bins.set(bin, group);
  }
  return [...bins].sort(([a], [b]) => a - b).map(([bin, group]) => ({
    from: bin / 10, to: (bin + 1) / 10, n: group.n,
    forecast: fixed(group.forecast / group.n), observed: fixed(group.observed / group.n)
  }));
}

function pairedIntervals(rows, metric, reference) {
  const weekly = new Map();
  for (const row of rows) {
    const week = Math.floor((ms(row.start) + 3 * DAYS) / (7 * DAYS));
    const group = weekly.get(week) ?? { delta: 0, n: 0 };
    group.delta += row.candidate[metric] - row[reference][metric];
    group.n++;
    weekly.set(week, group);
  }
  const groups = [...weekly.values()];
  let seed = 32841;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const draws = Array.from({ length: protocol.trials }, () => {
    let delta = 0, n = 0;
    for (let i = 0; i < groups.length; i++) {
      const group = groups[Math.floor(random() * groups.length)];
      delta += group.delta;
      n += group.n;
    }
    return delta / n;
  }).sort((a, b) => a - b);
  const tail = (1 - protocol.confidence) / 2;
  return {
    delta: fixed(avg(rows.map(row => row.candidate[metric] - row[reference][metric]))),
    low: fixed(draws[Math.floor(draws.length * tail)], 9),
    high: fixed(draws[Math.floor(draws.length * (1 - tail))], 9)
  };
}

const results = await Promise.all(leagues.map(async spec => {
  const seasonsData = await Promise.all(seasons.map(season => seasonResults(spec, season)));
  const reconstructed = reconstruct(spec, seasonsData.flatMap(season => season.events));
  const training = reconstructed.filter(row => row.start < protocol.testFrom);
  const calibration = fit(training);
  const rows = reconstructed.filter(row => row.start >= protocol.testFrom).map(row => ({
    ...row,
    current: evaluate(row.actual, row.current),
    baseline: evaluate(row.actual, row.baseline),
    candidate: evaluate(row.actual, calibratedGoalRates(row.current, calibration), calibration.rho)
  }));
  const metricNames = Object.keys(protocol.margins);
  const metrics = Object.fromEntries(modes.map(mode => [mode, {
    ...Object.fromEntries([...metricNames, 'totalBias'].map(key => [key, fixed(avg(rows.map(row => row[mode][key])))])),
    calibration: {
      oneOne: calibrationBins(rows, mode, 'oneOne', actual => actual.home === 1 && actual.away === 1),
      over: calibrationBins(rows, mode, 'over', actual => actual.home + actual.away >= 3)
    }
  }]));
  const comparison = Object.fromEntries(['current', 'baseline'].map(reference => [reference,
    Object.fromEntries(metricNames.map(metric => [metric, pairedIntervals(rows, metric, reference)]))]));
  const exact = comparison.current.exactLogLoss.high;
  const total = comparison.current.totalMAE.high;
  const qualifies = rows.length >= protocol.minMatches &&
    ((exact < 0 && total <= protocol.margins.totalMAE) || (total < 0 && exact <= protocol.margins.exactLogLoss)) &&
    comparison.current.overBrier.high <= protocol.margins.overBrier;
  return { id: spec.id, label: spec.label, n: rows.length, trainN: training.length,
    from: rows[0].start.slice(0, 10), to: rows.at(-1).start.slice(0, 10),
    sources: seasonsData.map(season => season.evidence), metrics, comparison, calibration, qualifies, rows };
}));

const report = { protocol, leagues: results.map(({ rows, ...summary }) => summary) };
const calibrations = Object.fromEntries(results.filter(league => league.qualifies).map(league => [league.id, league.calibration]));
const write = (path, data) => writeFile(path, JSON.stringify(data, null, 2) + '\n');
await Promise.all([
  write(new URL('soccer-goals-validation.json', out), report),
  writeFile(new URL('soccer-goals-predictions.jsonl', out), results.flatMap(league => league.rows.map(row =>
    JSON.stringify({ league: league.id, ...row }))).join('\n') + '\n')
]);
if (publish) {
  await write(new URL('../dist/data/soccer-goals-validation.json', import.meta.url), report);
  await write(new URL('../dist/data/soccer-calibrations.json', import.meta.url), calibrations);
}
for (const league of report.leagues) console.log(JSON.stringify({
  league: league.label, n: league.n, qualifies: league.qualifies, calibration: league.calibration, comparison: league.comparison.current
}));
