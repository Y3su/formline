import { readFile, writeFile } from 'node:fs/promises';
import { openingFeed, readOpeningMatch } from '../dist/core/opening-goal.mjs';

const audit = JSON.parse(await readFile(new URL('../.cache/opening-goals/audit.json', import.meta.url), 'utf8'));
const pilot = JSON.parse(await readFile(new URL('../output/psv-atletico-opening-audit.json', import.meta.url), 'utf8'));
const training = process.argv.includes('--training');
const from = training ? '2024-08-01' : '2025-07-01';
const hours = 3_600_000;
const saved = JSON.parse(await readFile(new URL('../dist/data/opening-history.json', import.meta.url), 'utf8')
  .catch(error=>error.code==='ENOENT'?'{}':Promise.reject(error)));
const existingRows = new Map(Object.entries(saved.competitions??{}).flatMap(([slug,record])=>
  record.rows.filter(row=>row[5]!==null).map(row=>[slug+':'+row[0],row])));
const corroborated = new Map(pilot.recoveredChampionsLeague.filter(row=>row.verified).map(row=>[row.id,row]));

async function json(url) {
  for (let i = 0; ; i++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw Error(url + ' returned ' + response.status);
      return await response.json();
    } catch (error) {
      if (i === 2) throw error;
      await new Promise(resolve => setTimeout(resolve, 600 * (i + 1)));
    }
  }
}

async function pool(input, action) {
  let next = 0;
  const output = [];
  await Promise.all(Array.from({ length: 5 }, async () => {
    while (next < input.length) { const i = next++; output[i] = await action(input[i]); }
  }));
  return output;
}

const boards = await pool(Object.entries(audit.competitions).flatMap(([slug, data]) =>
  data.boards.filter(row => row.month >= from.slice(0, 7)).map(row => ({ slug, ...row }))), async ({ slug, url }) => {
  const board = await json(url);
  const league = board.leagues?.find(l => l.slug === slug);
  if (!league || !Array.isArray(board.events) || board.events.length >= 1000) throw Error('Invalid scoreboard: ' + url);
  return board.events.flatMap(event => (event.competitions ?? []).flatMap(c => {
    if (!c.status?.type?.completed || !String(c.uid).includes('~l:' + league.id + '~') ||
        !Number.isFinite(Date.parse(c.date)) || Date.parse(c.date) + 6 * hours > Date.parse(audit.through)) return [];
    const [home, away] = ['home', 'away'].map(side => c.competitors?.find(team => team.homeAway === side));
    if ([home, away].some(team => !team?.id || !team.team?.displayName || !/^\d+$/.test(String(team.score)))) return [];
    return [{ slug, season: Number(event.season?.year ?? league.season?.year), fixture: { id: String(c.id), start: c.date,
      home: String(home.id), away: String(away.id), score: [Number(home.score), Number(away.score)] },
    names: [home.team.displayName, away.team.displayName] }];
  }));
});

const previous = new Map(Object.entries(audit.competitions).flatMap(([slug, data]) => data.matches.map(row => [slug + ':' + row.id, row])));
const fixtures = new Map(boards.flat().map(row => [row.slug + ':' + row.fixture.id, row]));
const checked = await pool([...fixtures.values()], async row => {
  const { slug, fixture } = row;
  const ready=existingRows.get(slug+':'+fixture.id);
  if (ready && Date.parse(ready[2])===Date.parse(fixture.start) && ready[3]===fixture.home && ready[4]===fixture.away) {
    const existing=previous.get(slug+':'+fixture.id);
    if (existing && existing.score.every((value,i)=>value===fixture.score[i]) && Number(ready[5].length>0)===existing.early) {
      return { ...row, goals: ready[5].map(([teamId,seconds])=>({teamId,seconds})) };
    }
  }
  const existing = previous.get(slug + ':' + fixture.id);
  if (existing?.early === 0 && Date.parse(existing.start) === Date.parse(fixture.start) &&
    existing.home === fixture.home && existing.away === fixture.away && existing.score.every((value, i) => value === fixture.score[i])) {
    return { ...row, goals: [] };
  }
  try {
    const body = await json(openingFeed + slug + '/summary?event=' + fixture.id);
    return { ...row, goals: readOpeningMatch(body, fixture, slug==='uefa.champions'?corroborated.get(fixture.id):null)?.openingGoals ?? null };
  } catch { return { ...row, goals: null }; }
});

const history = { checkedAt: new Date().toISOString(), competitions: {}, names: {} };
for (const { slug, season, fixture, names, goals } of checked) {
  const competition = history.competitions[slug] ??= { through: audit.through, rows: [] };
  const { id, start, home, away } = fixture;
  history.names[home] = names[0];
  history.names[away] = names[1];
  competition.rows.push([id, season, start, home, away, goals?.map(goal => [goal.teamId, goal.seconds]) ?? null]);
}
for (const team of pilot.teams) for (const { slug, seasons } of team.byCompetition) {
  if (slug !== team.domestic) continue;
  const competition = history.competitions[slug] ??= { through: pilot.cutoff, teams: [], rows: [] };
  competition.teams.push(team.id);
  for (const season of seasons) for (const row of season.entries) {
    // The dated pilot contains the opponent name even where a domestic club archive has not been seeded.
    const opponent = 'match-' + row.id;
    history.names[team.id] = team.name;
    history.names[opponent] = row.opponent;
    const goals = row.scored?.map(seconds => [team.id, seconds]).concat(row.conceded.map(seconds => [opponent, seconds])) ?? null;
    const [home, away] = row.venue === 'Home' ? [team.id, opponent] : [opponent, team.id];
    competition.rows.push([row.id, season.season, row.start, home, away, goals]);
  }
}
for (const [slug, competition] of Object.entries(history.competitions)) {
  competition.rows.sort((a, b) => Date.parse(b[2]) - Date.parse(a[2]));
  console.log(slug, competition.rows.length, 'fixtures,', competition.rows.filter(row => row[5] === null).length, 'clock gaps');
}
await writeFile(new URL(training?'../.cache/opening-team-history.json':'../dist/data/opening-history.json', import.meta.url), JSON.stringify(history) + '\n');
