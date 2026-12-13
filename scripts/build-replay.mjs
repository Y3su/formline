import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { parseCSV } from '../dist/core/csv.mjs';
import { DAYS, HOURS, iso, ms, slug } from '../dist/core/math.mjs';
import { replayEvidence, featured } from './evidence.mjs';
import { basketballBoxes } from './espn-box.mjs';

const cache = new URL('../.cache/', import.meta.url);
const output = new URL('../dist/data/replay.json', import.meta.url);
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports';
const BOMB = 'https://raw.githubusercontent.com/hudl/open-data/master/data/';
const TENNIS = 'https://raw.githubusercontent.com/Aneeshers/tennis-sackmann-archive/main/';
const NFL_SCHEDULE = 'https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv';
const NFL_PLAYERS = year => 'https://github.com/nflverse/nflverse-data/releases/download/player_stats/stats_player_week_' + year + '.csv';
await mkdir(cache, { recursive: true });

async function get(url) {
  const file = new URL(createHash('sha256').update(url).digest('hex') + '.txt', cache);
  try { return await readFile(file, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(25000) });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const value = await response.text();
      await writeFile(file, value);
      return value;
    } catch (error) {
      if (attempt === 3) throw new Error(url + ' → ' + error.message);
      await new Promise(resolve => setTimeout(resolve, 400 * attempt));
    }
  }
}

async function parallel(items, fn, limit = 9) {
  let index = 0;
  const result = [];
  await Promise.all(Array.from({ length: Math.min(items.length, limit) }, async () => {
    while (index < items.length) {
      const i = index++;
      result[i] = await fn(items[i]);
    }
  }));
  return result;
}

const json = async url => JSON.parse(await get(url));
const csv = async url => parseCSV(await get(url));
const espnSource = (sport, id) => ({ name: 'ESPN box score', url: 'https://www.espn.com/' + sport + '/game/_/gameId/' + id });
const source = (name, url) => ({ name, url });
const dates = (first, last) => Array.from({ length: (ms(last) - ms(first)) / DAYS + 1 },
  (_, index) => iso(ms(first) + index * DAYS).slice(0, 10));
const offset = (time, zone) => Number(new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' })
  .formatToParts(time).find(p => p.type === 'timeZoneName').value.match(/GMT([+-]\d{2})/)?.[1] ?? 0);
const local = (date, clock, zone) => iso(ms(date + 'T' + clock.slice(0, 5) + ':00Z') - offset(ms(date + 'T12:00Z'), zone) * HOURS);
const tennisName = name => String(name ?? '').split(/\s+/).map(slug).sort().join('');
const key = pair => pair.map(tennisName).sort().join('|');
const stat = n => n === '' || n === undefined || n === null || !Number.isFinite(Number(n)) ? null : Number(n);
const timestamp = (start, hours) => iso(ms(start) + hours * HOURS);

async function basketball() {
  console.log('Importing NBA schedule, scores and selected box scores…');
  const scoreboards = await parallel(dates('2024-10-22', '2025-01-15'), async day => {
    const params = '?dates=' + day.replaceAll('-', '');
    const data = await json(ESPN + '/basketball/nba/scoreboard' + params);
    return data.events.filter(event => event.status.type.completed);
  });
  const detailsTeams = new Set(['LAL', 'DAL', 'HOU', 'WSH', 'WAS']);
  const schedules = scoreboards.flat();
  const selected = new Set();
  const onDate = '2025-01-08T00:00:00Z';
  for (const team of detailsTeams) {
    const relevant = schedules.filter(event => event.competitions[0].competitors.some(p => p.team.abbreviation === team));
    relevant.filter(event => ms(event.date) < ms(onDate)).slice(-11).forEach(event => selected.add(event.id));
    relevant.filter(event => ms(event.date) >= ms(onDate)).slice(0, 7).forEach(event => selected.add(event.id));
  }
  schedules.filter(event => event.date.startsWith('2025-01-08')).forEach(event => selected.add(event.id));
  const details = new Map(await parallel([...selected], async id =>
    [id, await json(ESPN + '/basketball/nba/summary?event=' + id)], 7));
  return schedules.map(row => {
    const game = row.competitions[0];
    const home = game.competitors.find(side => side.homeAway === 'home');
    const away = game.competitors.find(side => side.homeAway === 'away');
    const full = details.get(row.id);
    const start = iso(row.date);
    const participant = ({ team }) => ({
      id: team.abbreviation, abbr: team.abbreviation, name: team.displayName, short: team.shortDisplayName, color: team.color
    });
    const teams = basketballBoxes(full, [home, away], row.status.period);
    const provenance = espnSource('nba', row.id);
    return {
      id: 'nba-' + row.id, sport: 'basketball', league: 'NBA', start, home: participant(home), away: participant(away),
      venue: game.venue?.fullName ?? full?.gameInfo.venue?.fullName, neutral: game.neutralSite ?? false, source: provenance,
      result: { home: Number(home.score), away: Number(away.score), teams, availableAt: timestamp(start, 6), source: provenance }
    };
  });
}

const nflNames = Object.fromEntries([
  'ARI,Arizona Cardinals', 'ATL,Atlanta Falcons', 'BAL,Baltimore Ravens', 'BUF,Buffalo Bills', 'CAR,Carolina Panthers',
  'CHI,Chicago Bears', 'CIN,Cincinnati Bengals', 'CLE,Cleveland Browns', 'DAL,Dallas Cowboys', 'DEN,Denver Broncos',
  'DET,Detroit Lions', 'GB,Green Bay Packers', 'HOU,Houston Texans', 'IND,Indianapolis Colts', 'JAX,Jacksonville Jaguars',
  'KC,Kansas City Chiefs', 'LA,Los Angeles Rams', 'LAC,Los Angeles Chargers', 'LV,Las Vegas Raiders', 'MIA,Miami Dolphins',
  'MIN,Minnesota Vikings', 'NE,New England Patriots', 'NO,New Orleans Saints', 'NYG,New York Giants', 'NYJ,New York Jets',
  'PHI,Philadelphia Eagles', 'PIT,Pittsburgh Steelers', 'SEA,Seattle Seahawks', 'SF,San Francisco 49ers',
  'TB,Tampa Bay Buccaneers', 'TEN,Tennessee Titans', 'WAS,Washington Commanders'
].map(item => item.split(',')));

async function football() {
  console.log('Importing nflverse NFL schedules and weekly player stats…');
  const [schedule, ...stats] = await Promise.all([csv(NFL_SCHEDULE), ...[2023, 2024].map(year => csv(NFL_PLAYERS(year)))]);
  const byTeam = new Map();
  for (const row of stats.flat()) {
    if (!['QB', 'RB', 'FB', 'WR', 'TE'].includes(row.position) || !row.player_display_name) continue;
    const index = [row.season, row.week, row.team].join(':');
    if (!byTeam.has(index)) byTeam.set(index, []);
    byTeam.get(index).push({
      id: slug(row.player_display_name), name: row.player_display_name, role: row.position, played: true,
      passing: stat(row.passing_yards), rushing: stat(row.rushing_yards), receiving: stat(row.receiving_yards),
      attempts: stat(row.attempts), carries: stat(row.carries), targets: stat(row.targets)
    });
  }
  return schedule.filter(row => ['2023','2024'].includes(row.season) && row.home_score !== '' && row.gametime).map(row => {
    const start = local(row.gameday, row.gametime, 'America/New_York');
    const participant = code => ({ id: code, abbr: code, name: nflNames[code] ?? code, short: nflNames[code]?.split(' ').at(-1) });
    const provenance = source('nflverse schedules', NFL_SCHEDULE);
    const resultSource = source('nflverse weekly stats and schedules', NFL_PLAYERS(row.season));
    const playersAt = side => byTeam.get([row.season, row.week, row[side + '_team']].join(':')) ?? [];
    return {
      id: 'nfl-' + row.game_id, sport: 'nfl', league: 'NFL', start, home: participant(row.home_team), away: participant(row.away_team),
      venue: row.stadium, neutral: row.location === 'Neutral', indoor: ['dome', 'closed'].includes(row.roof),
      phase: row.game_type === 'REG' ? 'regular' : 'postseason', source: provenance, knownAt: timestamp(start, -48),
      restDays: { home: stat(row.home_rest), away: stat(row.away_rest) },
      result: { home: Number(row.home_score), away: Number(row.away_score), availableAt: timestamp(start, 27),
        teams: { home: { players: playersAt('home') }, away: { players: playersAt('away') } }, source: resultSource }
    };
  });
}

const loadTour = (tour, year) => csv(TENNIS + tour.toLowerCase() + '/' + tour.toLowerCase() + '_matches_' + year + '.csv');
const dateOf = value => value.slice(0, 4) + '-' + value.slice(4, 6) + '-' + value.slice(6, 8);
const initials = name => name.split(/[ -]+/).slice(0, 3).map(part => part[0]).join('').toUpperCase();

function service(row, who, opponent) {
  const points = stat(row[who + '_svpt']);
  const first = stat(row[who + '_1stWon']), second = stat(row[who + '_2ndWon']);
  const other = stat(row[opponent + '_svpt']);
  const otherFirst = stat(row[opponent + '_1stWon']), otherSecond = stat(row[opponent + '_2ndWon']);
  if ([points, first, second, other, otherFirst, otherSecond].some(value => value === null)) return {};
  return { servePoints: points, serveWon: first + second, returnPoints: other, returnWon: other - otherFirst - otherSecond };
}

async function tennis() {
  console.log('Joining tennis results and serve/return stats to exact match dates…');
  const tournaments = [
    ['Australian Open', '20240128'], ['Indian Wells', '20240317'], ['Roland Garros', '20240609'],
    ['Wimbledon', '20240714'], ['US Open', '20240908']
  ];
  const [schedules, rows] = await Promise.all([
    parallel(tournaments, async ([name, day]) => {
      const data = await json(ESPN + '/tennis/atp/scoreboard?dates=' + day);
      const event = data.events.find(row => slug(row.name).includes(slug(name)) || (name === 'Indian Wells' && /bnp|indian/i.test(row.name)) ||
        (name === 'Roland Garros' && /french/i.test(row.name)));
      if (!event) throw new Error('No ESPN schedule for ' + name + ' from ' + data.events.map(e => e.name).join(', '));
      return event.groupings.flatMap(group => group.competitions ?? []).filter(row =>
        row.status.type.completed && row.timeValid && row.competitors.length === 2 &&
        ['mens-singles','womens-singles'].includes(row.type?.slug) && !/qualifying/i.test(row.round?.displayName))
        .map(row => ({ ...row, tournament: slug(name) }));
    }),
    parallel(['ATP', 'WTA'].flatMap(tour => [2023, 2024].map(year => [tour, year])),
      async ([tour, year]) => (await loadTour(tour, year)).map(row => ({ ...row, tour, year })))
  ]);
  const schedulesByPair = new Map();
  for (const match of schedules.flat()) {
    const pair = key(match.competitors.map(side => side.athlete.displayName));
    if (!schedulesByPair.has(pair)) schedulesByPair.set(pair, []);
    schedulesByPair.get(pair).push(match);
  }
  const url = 'https://github.com/Aneeshers/tennis-sackmann-archive';
  return rows.flat().filter(row => row.surface && /^(\d{4})/.test(row.tourney_date) &&
    /^\d+-\d+(\(\d+\))?(?:(?: )\d+-\d+(\(\d+\))?)*$/.test(row.score)).flatMap(row => {
    const setsWon = row.score.split(' ').map(set => set.replace(/\(\d+\)/g, '').split('-').map(Number));
    const bestOf = Number(row.best_of);
    const winSets = setsWon.filter(([h, a]) => h > a).length;
    const loseSets = setsWon.length - winSets;
    if (![3, 5].includes(bestOf) || winSets !== (bestOf + 1) / 2) return [];
    const isSlam = /Australian Open|Roland Garros|French Open|Wimbledon|US Open/i.test(row.tourney_name);
    const base = ms(dateOf(row.tourney_date));
    const names = [row.winner_name, row.loser_name];
    const id = key(names);
    const scheduled = (schedulesByPair.get(id) ?? []).find(match => {
      const days = (ms(match.date) - base) / DAYS;
      const winner = match.competitors.find(side => side.winner);
      return slug(row.tourney_name).startsWith(match.tournament) && days >= -2 && days < 19 &&
        tennisName(winner?.athlete.displayName) === tennisName(row.winner_name) &&
        match.type.slug === (row.tour === 'ATP' ? 'mens-singles' : 'womens-singles');
    });
    const precise = Boolean(scheduled);
    const start = precise ? iso(scheduled.date) : iso(base);
    const provenance = source(precise ? 'ESPN event schedule · Jeff Sackmann / Tennis Abstract match stats' : 'Jeff Sackmann / Tennis Abstract',
      url);
    const final = scheduled?.round?.displayName === 'Final';
    const aomensFinal = scheduled?.id === '140450';
    const idOrder = slug(names[0]) < slug(names[1]);
    // Route perspective is independent of who won.
    const [h, a] = idOrder ? [0, 1] : [1, 0];
    const person = name => ({ id: slug(name), name, abbr: initials(name), short: name.split(' ').at(-1) });
    const availableAt = precise ? timestamp(start, 7) : iso(base + (isSlam ? 19 : 12) * DAYS);
    const result = {
      home: idOrder ? winSets : loseSets, away: idOrder ? loseSets : winSets, availableAt,
      sets: setsWon.map(pair => idOrder ? pair : [pair[1], pair[0]]),
      totalGames: setsWon.flat().reduce((total, n) => total + n, 0),
      teams: { home: service(row, idOrder ? 'w' : 'l', idOrder ? 'l' : 'w'), away: service(row, idOrder ? 'l' : 'w', idOrder ? 'w' : 'l') },
      source: provenance
    };
    return [{
      id: precise ? 'tennis-' + scheduled.id : row.tour + '-' + row.tourney_id + '-' + row.match_num + '-' + id.replace('|', '-'),
      sport: 'tennis', league: row.tour, start, startPrecision: precise ? 'minute' : 'tournament',
      surface: row.surface, bestOf, decidingBreaker: isSlam ? 10 : 7,
      knownAt: precise ? timestamp(start, aomensFinal ? -24 : final ? -6 : -2) : undefined,
      home: person(names[h]), away: person(names[a]), neutral: true, venue: row.tourney_name,
      stage: scheduled?.round?.displayName, result, source: provenance
    }];
  });
}

function regularTime(events, name) {
  const rows = events.filter(event => event.period <= 2 && event.team?.name === name);
  const goals = rows.filter(event => event.shot?.outcome?.name === 'Goal' || event.type.name === 'Own Goal For').length;
  const xg = rows.reduce((total, event) => total + (event.shot?.statsbomb_xg ?? 0), 0);
  return { goals, xg };
}

async function worldCup() {
  console.log('Importing StatsBomb World Cup match events and regulation-time xG…');
  const all = await parallel([3, 106], async season => (await json(BOMB + 'matches/43/' + season + '.json'))
    .filter(row => row.match_status === 'available'));
  return parallel(all.flat(), async row => {
    const shots = await json(BOMB + 'events/' + row.match_id + '.json');
    const start = iso(ms(row.match_date + 'T' + row.kick_off + 'Z') - 2 * HOURS);
    const homeName = row.home_team.home_team_name;
    const awayName = row.away_team.away_team_name;
    const home = regularTime(shots, homeName);
    const away = regularTime(shots, awayName);
    const pen = name => shots.filter(event => event.team?.name === name && event.period === 5 && event.shot?.outcome?.name === 'Goal').length;
    const stage = row.competition_stage.name;
    const knockout = stage !== 'Group Stage';
    const arg = row.match_id === 3869685;
    const publishedStart = arg ? '2022-12-18T15:00:00.000Z' : start;
    const knownAt = arg ? '2022-12-14T22:00:00.000Z' : undefined;
    const winner = row.home_score === row.away_score ? (pen(homeName) > pen(awayName) ? 'home' : 'away') : row.home_score > row.away_score ? 'home' : 'away';
    const provenance = source('StatsBomb Open Data', 'https://github.com/hudl/open-data/blob/master/data/events/' + row.match_id + '.json');
    const team = (name, code) => ({ id: slug(name), abbr: code ?? name.slice(0, 3).toUpperCase(), name });
    return {
      id: 'wc-' + row.match_id, sport: 'soccer', league: 'WC', start: publishedStart, venue: row.stadium?.name,
      knownAt, stage, knockout, neutral: ![homeName, awayName].includes(row.match_date.startsWith('2022') ? 'Qatar' : 'Russia'),
      home: team(homeName), away: team(awayName), source: provenance,
      result: { home: home.goals, away: away.goals, availableAt: timestamp(publishedStart, 9),
        qualified: knockout ? winner : undefined, extraTime: shots.some(event => event.period >= 3) ? [row.home_score, row.away_score] : undefined,
        penalties: shots.some(event => event.period === 5) ? [pen(homeName), pen(awayName)] : undefined,
        teams: { home: { xg: home.xg }, away: { xg: away.xg } }, source: provenance }
    };
  }, 9);
}

async function premierLeague() {
  console.log('Importing Football-Data Premier League results…');
  const seasons = ['2324', '2425'];
  const rows = await parallel(seasons, async season => {
    const url = 'https://www.football-data.co.uk/mmz4281/' + season + '/E0.csv';
    return (await csv(url)).map(row => ({ ...row, url }));
  });
  const shorthand = { Arsenal: 'ARS', Liverpool: 'LIV', 'Man City': 'MCI', 'Man United': 'MUN', Chelsea: 'CHE',
    'Nott\'m Forest': 'NFO', Tottenham: 'TOT', 'Crystal Palace': 'CRY', 'Aston Villa': 'AVL', Bournemouth: 'BOU',
    'West Ham': 'WHU', Ipswich: 'IPS', Leicester: 'LEI', Everton: 'EVE', Newcastle: 'NEW', Brighton: 'BHA',
    Fulham: 'FUL', Brentford: 'BRE', 'Luton': 'LUT', 'Sheffield United': 'SHU', Burnley: 'BUR', Southampton: 'SOU', Wolves: 'WOL' };
  const team = name => ({ id: slug(name), name, abbr: shorthand[name] ?? name.slice(0, 3).toUpperCase() });
  return rows.flat().filter(row => row.Div === 'E0' && row.FTHG !== '').map(row => {
    const [day, month, year] = row.Date.split('/');
    const date = [year.length === 2 ? '20' + year : year, month, day].join('-');
    const start = local(date, row.Time || '12:00', 'Europe/London');
    const provenance = source('Football-Data.co.uk results', row.url);
    return {
      id: 'epl-' + date + '-' + slug(row.HomeTeam), sport: 'soccer', league: 'EPL', start,
      home: team(row.HomeTeam), away: team(row.AwayTeam), source: provenance,
      result: { home: Number(row.FTHG), away: Number(row.FTAG), availableAt: timestamp(start, 9), source: provenance }
    };
  });
}

const stages = await Promise.all([basketball(), football(), tennis(), worldCup(), premierLeague()]);
const events = stages.flat().sort((a, b) => ms(a.start) - ms(b.start) || a.id.localeCompare(b.id));
if (new Set(events.map(event => event.id)).size !== events.length) throw new Error('Event IDs are not unique after normalization.');
const evidence = replayEvidence(events);
const bundle = {
  version: 1, title: 'Formline historical replays',
  evaluation: { NBA: '2024-12-01', ATP: '2024-01-01', WTA: '2024-01-01', NFL: '2024-09-01', WC: '2022-11-01', EPL: '2024-08-01' },
  events, ...evidence, featured
};
await writeFile(output, JSON.stringify(bundle));
console.log('Wrote ' + events.length.toLocaleString() + ' events, ' + evidence.updates.length + ' pregame updates and ' +
  evidence.odds.length + ' odds snapshots to dist/data/replay.json.');
