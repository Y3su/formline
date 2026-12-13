import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { openingCompetitions, openingFeed, readOpeningMatch } from '../dist/core/opening-goal.mjs';

const directory = new URL('../.cache/opening-goals/', import.meta.url);
await mkdir(directory, { recursive: true });
const firstMonth = '2024-08';
const requested = process.argv[2] ?? new Date().toISOString();
if (!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)?$/.test(requested) ||
    !Number.isFinite(Date.parse(requested))) throw Error('Use a YYYY-MM-DD or UTC ISO cutoff.');
const through = new Date(requested).toISOString();
if (Date.parse(through) > Date.now()) throw Error('The audit cutoff must be in the past.');
const months = [];
for (const month = new Date(firstMonth + '-01'); month < new Date(through); month.setUTCMonth(month.getUTCMonth() + 1))
  months.push(month.toISOString().slice(0, 7));

async function espn(path) {
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(openingFeed + path, { signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw Error('ESPN HTTP ' + r.status);
      return await r.json();
    } catch (error) {
      if (attempt === 2) throw error;
      await new Promise(resolve => setTimeout(resolve, 600 * (attempt + 1)));
    }
  }
}

async function pool(items, count, action) {
  let next = 0;
  await Promise.all(Array.from({ length: count }, async () => {
    while (next < items.length) await action(items[next++]);
  }));
}

const competitions = Object.fromEntries(Object.keys(openingCompetitions).map(id => [id, {
  boards: [], fixtures: new Map(), matches: [], missing: { summary: 0, unverifiable: 0 }
}]));
await pool(Object.keys(competitions).flatMap(id => months.map(month => [id, month])), 6, async ([id, month]) => {
  const row = competitions[id];
  const path = id + '/scoreboard?dates=' + month.replace('-', '') + '&limit=1000';
  try {
    const board = await espn(path);
    const league = board.leagues?.find(league => league.slug === id);
    if (!league || !Array.isArray(board.events) || board.events.length >= 1000) throw Error('Incomplete or mismatched scoreboard');
    row.boards.push({ month, url: openingFeed + path, ok: true, events: board.events.length });
    for (const event of board.events) for (const c of event.competitions ?? []) {
      if (!c.status?.type?.completed || !String(c.uid).includes('~l:' + league.id + '~') ||
          !(Date.parse(c.date) < Date.parse(through))) continue;
      const home = c.competitors?.find(t => t.homeAway === 'home');
      const away = c.competitors?.find(t => t.homeAway === 'away');
      if (!home?.id || !away?.id || [home, away].some(t => !/^\d+$/.test(String(t.score)))) continue;
      row.fixtures.set(String(c.id), { id: String(c.id), start: c.date, home: String(home.id), away: String(away.id),
        score: [Number(home.score), Number(away.score)], neutral: Boolean(c.neutralSite) });
    }
  } catch (error) {
    row.boards.push({ month, url: openingFeed + path, ok: false, error: error.message });
  }
});

await pool(Object.entries(competitions).flatMap(([id, row]) => [...row.fixtures.values()].map(fixture => [id, fixture])),
  8, async ([id, fixture]) => {
    const row = competitions[id], target = new URL(id + '-' + fixture.id + '.json', directory);
    try {
      let match;
      try {
        match = JSON.parse(await readFile(target, 'utf8'));
        if (JSON.stringify(match?.score) !== JSON.stringify(fixture.score) || match?.start !== fixture.start) throw Error('Refresh');
      } catch {
        match = readOpeningMatch(await espn(id + '/summary?event=' + fixture.id), fixture);
        if (match) await writeFile(target, JSON.stringify(match));
      }
      if (match) row.matches.push(match);
      else row.missing.unverifiable++;
    } catch { row.missing.summary++; }
  });

for (const [id, row] of Object.entries(competitions)) {
  row.scheduled = row.fixtures.size;
  delete row.fixtures;
  row.boards.sort((a, b) => a.month.localeCompare(b.month));
  row.matches.sort((a, b) => Date.parse(a.start) - Date.parse(b.start) || a.id.localeCompare(b.id));
  console.log(id, row.scheduled, 'completed fixtures,', row.matches.length, 'usable goal records', row.missing);
}
await writeFile(new URL('audit.json', directory), JSON.stringify({ through, collectedAt: new Date().toISOString(), competitions }));
