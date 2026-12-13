import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { openingCompetitions, openingFeed, openingInputs, openingLineups, openingProbability, addOpeningResult } from '../dist/core/opening-goal.mjs';

const audit = JSON.parse(await readFile('.cache/opening-goals/audit.json', 'utf8'));
const archives = process.argv[2] ? JSON.parse(await readFile(process.argv[2], 'utf8')) : [];
const testFrom = '2025-08-01';
const warmup = 100;
const sixHours = 6 * 3600000;
const mean = rows => rows.length ? rows.reduce((a, b) => a + b, 0) / rows.length : null;
const brier = (p, y) => (p - y) ** 2;
const snapshots = [];

function fit(rows, count, prior) {
  const weights = Array(count).fill(0);
  if (!rows.length) return weights;
  for (let step = 0; step < 250; step++) {
    const errors = rows.map(row => openingProbability(row.cohort, prior, row.inputs, weights) - row.y);
    for (let i = 0; i < count; i++) {
      const gradient = mean(rows.map((row, j) => errors[j] * row.inputs.values[i]));
      weights[i] -= 0.5 * (gradient + 0.035 * weights[i]);
    }
  }
  return weights;
}

function metric(rows, field) {
  const eligible = rows.filter(row => Number.isFinite(row[field]));
  const bins = Object.entries(Object.groupBy(eligible, row => Math.min(9, Math.floor(row[field] * 10))))
    .map(([bin, events]) => ({ from: Number(bin) / 10, to: (Number(bin) + 1) / 10, n: events.length,
      forecast: mean(events.map(row => row[field])), observed: mean(events.map(row => row.y)) }));
  return { n: eligible.length, early: eligible.filter(row => row.y).length,
    brier: mean(eligible.map(row => brier(row[field], row.y))), bins };
}

function paired(rows, model, benchmark) {
  const eligible = rows.filter(row => Number.isFinite(row[model]) && Number.isFinite(row[benchmark]));
  const weeks = Object.values(Object.groupBy(eligible, row => Math.floor((Date.parse(row.start) + 3 * 86400000) / 604800000)))
    .map(group => ({ n: group.length, delta: group.reduce((a, row) => a + brier(row[model], row.y) - brier(row[benchmark], row.y), 0) }));
  if (weeks.length < 2) return { n: eligible.length, delta: null, low: null, high: null, improves: false };
  let seed = 47791;
  const values = Array.from({ length: 3000 }, () => {
    let difference = 0, n = 0;
    for (const _ of weeks) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const sample = weeks[Math.floor(seed / 2 ** 32 * weeks.length)];
      difference += sample.delta;
      n += sample.n;
    }
    return difference / n;
  }).sort((a, b) => a - b);
  return { n: eligible.length, delta: weeks.reduce((a, w) => a + w.delta, 0) / eligible.length,
    low: values[75], high: values[2925],
    improves: eligible.length >= 100 && eligible.filter(row => row.y).length >= 10 && weeks.length >= 12 && values[2925] < 0 };
}

const profiles = {};
for (const [id, auditRow] of Object.entries(audit.competitions)) {
  const matches = auditRow.matches;
  const state = { matches: 0, early: 0, teams: {} };
  const prior = 0.13;
  const rows = [], training = [], provisional = [], confirmed = [];
  let pending = 0, weights;
  const byMatch = Map.groupBy(archives, entry => String(entry.event?.providerId));
  for (const event of matches) {
    const at = new Date(Date.parse(event.start) - 90 * 60000).toISOString();
    while (pending < matches.length && Date.parse(matches[pending].start) <= Date.parse(at) - sixHours)
      addOpeningResult(state, matches[pending++]);
    if (state.matches < warmup) continue;
    const inputs = openingInputs(state, event, at);
    const cohort = { matches: state.matches, early: state.early };
    const row = { id: event.id, start: event.start, at, y: event.early, inputs, cohort,
      source: openingFeed + id + '/summary?event=' + event.id };
    if (event.start < testFrom) { if (inputs) training.push(row); continue; }
    weights ??= { form: fit(training, 7, prior), expected: fit(training, 8, prior) };
    row.average = state.early / state.matches;
    row.form = inputs ? openingProbability(cohort, prior, inputs, weights.form) : null;
    row.expected = inputs ? openingProbability(cohort, prior, inputs, weights.expected) : null;
    rows.push(row);
    if (inputs) provisional.push(row);
    snapshots.push({ competition: id, stage: 'provisional', ...row });
    const observations = (byMatch.get(event.id) ?? []).filter(item =>
      Date.parse(item.event.start) === Date.parse(event.start) && String(item.event.home.id) === event.home &&
      String(item.event.away.id) === event.away && Date.parse(item.checkedAt) > Date.parse(at) &&
      Date.parse(item.checkedAt) < Date.parse(event.start)).sort((a, b) => a.checkedAt.localeCompare(b.checkedAt));
    for (const observation of observations) {
      const sheets = openingLineups(observation.updates ?? [], observation.checkedAt);
      if (!inputs || sheets.some(sheet => !sheet)) continue;
      const revised = openingInputs(state, event, at, sheets.map(sheet => sheet.names));
      const update = { ...row, at: observation.checkedAt, confirmed: openingProbability(cohort, prior, revised, weights.expected),
        sheets: sheets.map(({ at, source }) => ({ at, source })) };
      confirmed.push(update);
      snapshots.push({ competition: id, stage: 'confirmed', ...update });
      break;
    }
  }
  while (pending < matches.length && Date.parse(matches[pending].start) <= Date.parse(audit.through) - sixHours)
    addOpeningResult(state, matches[pending++]);
  const form = paired(provisional, 'form', 'average');
  const expected = paired(provisional, 'expected', 'average');
  const playerEffect = paired(provisional, 'expected', 'form');
  const lineupEffect = paired(confirmed, 'confirmed', 'expected');
  const confirmedAverage = paired(confirmed, 'confirmed', 'average');
  const selected = expected.improves && playerEffect.improves ? 'expected' : form.improves ? 'form' : 'average';
  const confirmedCoefficients = lineupEffect.improves && confirmedAverage.improves ? weights.expected : null;
  const releaseState = selected === 'average' && !confirmedCoefficients ? { matches: state.matches, early: state.early } : state;
  profiles[id] = { name: openingCompetitions[id], asOf: audit.through, state: releaseState, prior, selected,
    coefficients: selected === 'average' ? null : weights[selected],
    confirmedCoefficients,
    audit: { scheduled: auditRow.scheduled, usable: matches.length, early: matches.filter(row => row.early).length,
      shots: matches.filter(row => row.shots !== null).length, priorXis: matches.filter(row => row.starters.every(x => x.length === 11)).length,
      missing: auditRow.missing, failedBoards: auditRow.boards.filter(row => !row.ok).map(row => row.month),
      from: matches[0]?.start, to: matches.at(-1)?.start },
    metrics: { average: metric(rows, 'average'), comparableAverage: metric(provisional, 'average'),
      form: metric(provisional, 'form'), expected: metric(provisional, 'expected'),
      confirmedAverage: metric(confirmed, 'average'), confirmedExpected: metric(confirmed, 'expected'), confirmed: metric(confirmed, 'confirmed') },
    comparison: { form, expected, playerEffect, lineupEffect, confirmedAverage } };
  console.log(id, selected, JSON.stringify({ audit: profiles[id].audit, average: profiles[id].metrics.average,
    form, expected, playerEffect, confirmed: confirmed.length }));
}
await mkdir('output', { recursive: true });
await writeFile('output/opening-goal-predictions.jsonl', snapshots.map(row => JSON.stringify(row)).join('\n') + '\n');
await writeFile('dist/data/opening-goals.json', JSON.stringify({ collectedAt: audit.collectedAt, through: audit.through, testFrom, profiles }) + '\n');
