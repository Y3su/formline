import { readFile, writeFile } from 'node:fs/promises';
import { PROFILES } from '../dist/core/profiles.mjs';
import { DAYS, iso, ms, slug } from '../dist/core/math.mjs';
import { emptyBundle } from '../dist/core/import.mjs';
import { basketballBoxes, nflBoxes } from './espn-box.mjs';

const args = process.argv.slice(2);
const arg = flag => args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined;
const endpoints = { NBA: 'basketball/nba', NFL: 'football/nfl', ATP: 'tennis/atp', WTA: 'tennis/wta', EPL: 'soccer/eng.1' };
const league = arg('--league');
if (!Object.hasOwn(endpoints, league)) throw new Error('Use --league NBA, NFL, ATP, WTA or EPL.');
const { sport } = PROFILES[league];
const first = arg('--date') ?? iso(Date.now()).slice(0,10);
const days = Number(arg('--days') ?? '3');
if (!/^\d{4}-\d{2}-\d{2}$/.test(first) || !Number.isFinite(ms(first)) || !Number.isInteger(days) || days < 1 || days > 14) {
  throw new Error('Use --date YYYY-MM-DD and --days from 1 to 14.');
}
const tour = sport === 'tennis';
const surface = arg('--surface');
const bestOf = Number(arg('--best-of'));
if (tour && (!['Hard','Grass','Clay','Carpet'].includes(surface) || ![3,5].includes(bestOf) || !arg('--tournament'))) {
  throw new Error('For tennis specify --tournament (exact ESPN tournament name), --surface and --best-of.');
}
const source = { name: 'ESPN scoreboard', url: 'https://www.espn.com/' + (tour ? 'tennis/scoreboard' : league === 'EPL' ? 'soccer/scoreboard' : league.toLowerCase() + '/scoreboard') };
const catalog = emptyBundle();
const cutoff = Date.now();
const found = new Set();
const completed = args.includes('--completed');
const boxes = args.includes('--boxes');
const teamQuery = slug(arg('--team') ?? '');
if (boxes && (!completed || !teamQuery || !['NBA','NFL'].includes(league))) {
  throw new Error('Use --boxes with --completed --team for NBA or NFL.');
}
const existing = arg('--existing');
const file = existing ? JSON.parse(await readFile(existing, 'utf8')) : null;
const known = new Map((file?.catalog?.events ?? file?.events ?? []).map(event => [event.id, event]));
const alreadyResult = new Set((file?.catalog?.results ?? file?.results ?? []).map(item => item.eventId));
for (let i = 0; i < days; i++) {
  const date = iso(ms(first) + i * DAYS).slice(0, 10);
  const uri = 'https://site.api.espn.com/apis/site/v2/sports/' + endpoints[league] + '/scoreboard?dates=' + date.replaceAll('-', '');
  const response = await fetch(uri, { signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error('Scoreboard for ' + date + ' returned HTTP ' + response.status + '. Import a sourced file for this date instead.');
  const payload = await response.json();
  const rows = tour ? payload.events.filter(row => slug(row.name) === slug(arg('--tournament'))).flatMap(event =>
    event.groupings.flatMap(group => group.competitions.map(row => ({ ...row, tournament: event.name })))) :
    payload.events.map(event => ({ ...event.competitions[0], id: event.id, date: event.date, status: event.status }));
  for (const row of rows) {
    if (!row.date || !Array.isArray(row.competitors) || row.competitors.length !== 2 || found.has(row.id)) continue;
    const final = row.status?.type?.completed && ms(row.date) < cutoff && row.status.type.name === 'STATUS_FINAL';
    if (completed ? !final : ms(row.date) <= cutoff || row.status?.type?.state !== 'pre') continue;
    if (tour && (!row.timeValid || row.type?.slug !== (league === 'ATP' ? 'mens-singles' : 'womens-singles'))) continue;
    const home = row.competitors.find(side => side.homeAway === 'home');
    const away = row.competitors.find(side => side.homeAway === 'away');
    if (!home || !away) continue;
    const participant = side => {
      const p = tour ? side.athlete : side.team;
      const name = p.displayName;
      const code = p.abbreviation ?? name.split(' ').map(word => word[0]).join('').toUpperCase();
      const aliases = { LAR: 'LA', WSH: 'WAS' };
      return { name, id: [ 'NBA', 'NFL' ].includes(league) ? (league === 'NFL' ? aliases[code] ?? code : code) : slug(name), abbr: code };
    };
    if (teamQuery && ![home, away].some(side => {
      const p = participant(side);
      return slug(p.name).includes(teamQuery) || slug(p.abbr) === teamQuery;
    })) continue;
    const event = {
      id: 'schedule-' + league.toLowerCase() + '-' + row.id, sport, league, start: iso(row.date), knownAt: iso(cutoff),
      source, home: participant(home), away: participant(away), neutral: tour || Boolean(row.neutralSite),
      venue: row.venue?.fullName ?? row.tournament,
      ...(tour ? { surface, bestOf, decidingBreaker: Number(arg('--deciding-tiebreak') ?? 7), stage: row.round?.displayName } : {}),
      ...(league === 'NFL' ? { indoor: args.includes('--indoor'), phase: args.includes('--playoffs') ? 'postseason' : 'regular' } : {})
    };
    if (completed) {
      const sets = tour ? home.linescores?.map((set, index) => [Number(set.value), Number(away.linescores?.[index]?.value)]) : null;
      if (tour && (!sets?.length || sets.flat().some(n => !Number.isFinite(n)))) continue;
      const homeScore = tour ? sets.filter(set => set[0] > set[1]).length : Number(home.score);
      const awayScore = tour ? sets.filter(set => set[1] > set[0]).length : Number(away.score);
      if (!Number.isInteger(homeScore) || !Number.isInteger(awayScore) ||
          (tour && Math.max(homeScore, awayScore) !== (bestOf + 1) / 2)) continue;
      const result = {
        home: homeScore, away: awayScore, source, availableAt: iso(cutoff), ...(sets ? {
          sets, totalGames: sets.flat().reduce((total, value) => total + value, 0)
        } : {})
      };
      if (boxes) {
        const boxUrl = uri.split('/scoreboard')[0] + '/summary?event=' + row.id;
        const summary = await fetch(boxUrl, { signal: AbortSignal.timeout(12000) });
        if (!summary.ok) throw new Error('Box score for ESPN event ' + row.id + ' returned HTTP ' + summary.status + '.');
        const game = await summary.json();
        result.teams = league === 'NBA' ? basketballBoxes(game, [home, away], row.status.period) : nflBoxes(game, [home, away]);
        result.source = { name: 'ESPN box score', url: 'https://www.espn.com/' + league.toLowerCase() + '/game/_/gameId/' + row.id };
      }
      if (known.has(event.id)) {
        if (!alreadyResult.has(event.id) && !known.get(event.id).result) catalog.results.push({ eventId: event.id, result });
      } else {
        event.result = result;
        delete event.knownAt;
        catalog.events.push(event);
      }
    } else if (!known.has(event.id)) catalog.events.push(event);
    found.add(row.id);
  }
}
catalog.events.sort((a, b) => ms(a.start) - ms(b.start));
const destination = arg('--out') ?? 'formline-schedule.json';
await writeFile(destination, JSON.stringify(catalog, null, 2) + '\n');
console.log('Wrote ' + catalog.events.length + ' events and ' + catalog.results.length + ' result updates to ' + destination);
