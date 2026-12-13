import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { openingFeed, readOpeningMatch } from '../dist/core/opening-goal.mjs';
import { openingForecast } from '../dist/live/opening-goal.mjs';
import pregame from '../dist/data/psv-atletico-pregame.json' with { type: 'json' };

const historyDir = new URL('../.cache/opening-matchup/', import.meta.url);
const out = new URL('../output/', import.meta.url);
const main = 'uefa.champions';
const fixtureId = '401915366';
const start = '2026-12-09T20:00:00.000Z';
const earliest = '2025-07-01T00:00:00.000Z';
const hours = 3_600_000;
const currentSeason = 2026;
const participants = { '148': { name: 'PSV Eindhoven', domestic: 'ned.1' },
  '1068': { name: 'Atlético Madrid', domestic: 'esp.1' } };
const competitions = {
  [main]: { name: 'UEFA Champions League', id: '775', teams: Object.keys(participants), size: 36,
    officialUrl: 'https://www.uefa.com/uefachampionsleague/standings/' },
  'ned.1': { name: 'Eredivisie', id: '725', teams: ['148'], size: 18, officialUrl: 'https://eredivisie.nl/competitie/stand/' },
  'esp.1': { name: 'La Liga', id: '740', teams: ['1068'], size: 20, officialUrl: 'https://www.laliga.com/en-US/laliga-easports/standing' }
};
// These four ESPN records lacked an end-of-regulation marker. The fixture,
// final score, and credited goal minutes were checked against UEFA's reports.
const recovered = [
  ['720370', '2024-12-10T17:45Z', '9812', '364', [0, 1], '2042014'],
  ['720412', '2024-12-10T20:00Z', '131', '110', [1, 0], '2042008'],
  ['720410', '2024-12-10T20:00Z', '570', '2250', [2, 1], '2042010'],
  ['720321', '2024-12-11T17:45Z', '1068', '521', [3, 1], '2042017']
].map(([id, start, home, away, score, report]) => ({ id, start, home, away, score,
  url: `https://www.uefa.com/newsfiles/UCL/2025/${report}_FR.pdf` }));

async function fetchJson(url) {
  for (let i = 0; ; i++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw Error('HTTP ' + response.status + ' for ' + url);
      return { body: await response.json(), source: url, checkedAt: new Date().toISOString() };
    } catch (error) {
      if (i === 2) throw error;
      await new Promise(resolve => setTimeout(resolve, 500 * (i + 1)));
    }
  }
}

async function cached(name, url) {
  const file = new URL(name + '.json', historyDir);
  try {
    const existing = JSON.parse(await readFile(file, 'utf8'));
    if (existing.source === url) return existing;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const entry = await fetchJson(url);
  await writeFile(file, JSON.stringify(entry));
  return entry;
}

async function pool(items, limit, fn) {
  let next = 0;
  const values = [];
  await Promise.all(Array.from({ length: Math.min(items.length, limit) }, async () => {
    while (next < items.length) {
      const index = next++;
      values[index] = await fn(items[index]);
    }
  }));
  return values;
}

function competitors(competition) {
  return ['home', 'away'].map(side => competition.competitors?.find(row => row.homeAway === side));
}

function checkStandings(snapshot, slug) {
  const spec = competitions[slug];
  const { checkedAt, source, rows, season, stage } = snapshot ?? {};
  const url = `https://site.api.espn.com/apis/v2/sports/soccer/${slug}/standings?season=${currentSeason}`;
  if (source !== url || snapshot.officialSource !== spec.officialUrl || !String(season).startsWith(currentSeason + '-') || rows?.length !== spec.size ||
    !(Date.parse(checkedAt) < Date.parse(start)) || (slug === main && stage !== 'League Phase')) {
    throw Error('Wrong standings date, season or group for ' + slug);
  }
  for (const row of rows) {
    if (!row.id || !row.team || ![row.rank, row.played, row.points, row.goalDifference].every(Number.isInteger) ||
        row.played < 0 || row.rank < 1 || row.rank > spec.size) throw Error('Invalid standings row in ' + slug);
  }
  if (new Set(rows.map(row => row.id)).size !== rows.length || new Set(rows.map(row => row.rank)).size !== rows.length ||
      spec.teams.some(id => !rows.some(row => row.id === id))) throw Error('Duplicate or missing standings teams in ' + slug);
}

await Promise.all([mkdir(historyDir, { recursive: true }), mkdir(out, { recursive: true })]);
const fixtureSource = openingFeed + main + '/summary?event=' + fixtureId;
const { fixture, standings } = pregame;
if (fixture.id !== fixtureId || Date.parse(fixture.start) !== Date.parse(start) || fixture.source !== fixtureSource ||
    fixture.home !== '148' || fixture.away !== '1068' || fixture.status !== 'STATUS_SCHEDULED' ||
    !(Date.parse(fixture.observedAt) < Date.parse(start))) {
  throw Error('A verified pregame PSV–Atlético fixture snapshot is required.');
}
for (const slug of Object.keys(competitions)) checkStandings(standings[slug], slug);
const cutoff = Object.values(standings).map(row => row.checkedAt).sort().at(-1);

const months = [];
for (const month = new Date(earliest); month < new Date(cutoff); month.setUTCMonth(month.getUTCMonth() + 1)) {
  months.push(month.toISOString().slice(0, 7));
}
const boards = await pool(Object.keys(competitions).flatMap(slug => months.map(month => [slug, month])), 4, async ([slug, month]) => {
  const source = openingFeed + slug + '/scoreboard?dates=' + month.replace('-', '') + '&limit=1000';
  const spec = competitions[slug];
  const { body, checkedAt } = await cached('board-' + slug + '-' + month, source);
  const identity = body.leagues?.find(row => row.slug === slug && String(row.id) === spec.id);
  if (!identity || !Array.isArray(body.events) || body.events.length >= 1000) throw Error('Invalid or incomplete board: ' + source);
  const rows = body.events.flatMap(event => (event.competitions ?? []).flatMap(c => {
    const kick = Date.parse(c.date);
    if (!c.status?.type?.completed || !Number.isFinite(kick) || kick < Date.parse(earliest) || kick + 6 * hours > Date.parse(cutoff)) return [];
    const [home, away] = competitors(c);
    if (![home, away].some(team => spec.teams.includes(String(team?.id)))) return [];
    if (!String(c.uid).includes('~l:' + spec.id + '~') || !c.id || !home?.team?.displayName || !away?.team?.displayName ||
        [home, away].some(team => !team.id || !/^\d+$/.test(String(team.score)))) throw Error('Unverifiable completed event on ' + source);
    const season = Number(event.season?.year ?? identity.season?.year);
    if (![2025, currentSeason].includes(season)) throw Error('Unexpected season for ' + c.id);
    return [{ slug, fixture: { id: String(c.id), start: c.date, home: String(home.id), away: String(away.id),
      score: [Number(home.score), Number(away.score)] }, season, homeName: home.team.displayName, awayName: away.team.displayName }];
  }));
  return { slug, month, source, checkedAt, rows };
});

const matches = new Map();
for (const board of boards) for (const row of board.rows) {
  const key = row.slug + ':' + row.fixture.id;
  const previous = matches.get(key);
  if (previous && JSON.stringify(previous) !== JSON.stringify(row)) throw Error('Conflicting scoreboard rows for ' + key);
  matches.set(key, row);
}
const records = await pool([...matches.values()], 4, async row => {
  const { slug, fixture: past } = row;
  const source = openingFeed + slug + '/summary?event=' + past.id;
  try {
    const snapshot = await cached('match-' + slug + '-' + past.id, source);
    const parsed = readOpeningMatch(snapshot.body, past);
    return { ...row, source, checkedAt: snapshot.checkedAt, firstGoal: parsed?.first ?? null, goals: parsed?.openingGoals ?? null,
      ...(parsed ? {} : { gap: 'Goal clock or match summary could not be verified.' }) };
  } catch (error) {
    return { ...row, source, goals: null, gap: error.message };
  }
});

const tableCheck = await pool(recovered, 2, async evidence => {
  const source = openingFeed + main + '/summary?event=' + evidence.id;
  const snapshot = await cached('match-' + main + '-' + evidence.id, source);
  const match = readOpeningMatch(snapshot.body, evidence, evidence);
  return { ...evidence, source, checkedAt: snapshot.checkedAt, verified: Boolean(match), goals: match?.openingGoals ?? null };
});

const teams = Object.entries(participants).map(([id, team]) => ({ id, ...team,
  byCompetition: [main, team.domestic].map(slug => ({ slug, league: competitions[slug].name,
    standing: standings[slug].rows.find(row => row.id === id), seasons: [currentSeason, currentSeason - 1].map(season => {
      const entries = records.filter(row => row.slug === slug && row.season === season && [row.fixture.home, row.fixture.away].includes(id))
        .sort((a, b) => Date.parse(b.fixture.start) - Date.parse(a.fixture.start))
        .map(({ fixture: game, homeName, awayName, firstGoal, goals, source, checkedAt, gap }) => {
          const atHome = game.home === id;
          return { id: game.id, start: game.start, venue: atHome ? 'Home' : 'Away', opponent: atHome ? awayName : homeName, source, checkedAt, firstGoal,
            scored: goals?.filter(goal => goal.teamId === id).map(goal => goal.seconds) ?? null,
            conceded: goals?.filter(goal => goal.teamId !== id).map(goal => goal.seconds) ?? null, ...(gap ? { gap } : {}) };
        });
      const verified = entries.filter(entry => entry.scored !== null);
      return { season, scheduled: entries.length, verified: verified.length, missing: entries.length - verified.length,
        scored: verified.reduce((n, row) => n + row.scored.length, 0), conceded: verified.reduce((n, row) => n + row.conceded.length, 0),
        scoredIn: verified.filter(row => row.scored.length).length, concededIn: verified.filter(row => row.conceded.length).length, entries };
    }) })) }));

for (const team of teams) for (const league of team.byCompetition) {
  if (league.seasons[0].scheduled !== league.standing.played) {
    throw Error(`Current fixture count disagrees with standings for ${team.name} in ${league.league}`);
  }
}
const forecast = openingForecast({ league: 'ph-soccer-118587', sport: 'soccer', start, home: { id: '148' }, away: { id: '1068' } }, cutoff);
const report = { fixture, cutoff, forecast,
  clock: 'Elapsed match time strictly before 05:00', commentary: 'Historical match timelines were collected for replay. Published lineup evidence is not part of this audit.',
  standings, teams, recoveredChampionsLeague: tableCheck, sources: boards.map(({ rows, ...meta }) => ({ ...meta, matches: rows.length })) };
await writeFile(new URL('psv-atletico-opening-audit.json', out), JSON.stringify(report, null, 2) + '\n');
for (const team of teams) for (const league of team.byCompetition) console.log(JSON.stringify({
  team: team.name, league: league.league, standing: league.standing,
  seasons: league.seasons.map(({ entries, ...counts }) => counts) }));
console.log(JSON.stringify({ cutoff, recovered: tableCheck.map(row => [row.id, row.verified, row.goals]),
  forecast: forecast && { kind: forecast.kind, yes: forecast.yes, sample: forecast.sample } }));
