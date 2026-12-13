import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { parseCSV } from '../dist/core/csv.mjs';
import { HOURS, iso, ms, slug } from '../dist/core/math.mjs';
import { openingFeed } from '../dist/core/opening-goal.mjs';

const cache = new URL('../.cache/', import.meta.url);
const evidenceHash = text => createHash('sha256').update(text).digest('hex');
const sides = ['home', 'away'];

async function download(url) {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (!response.ok) throw Error(url + ' returned HTTP ' + response.status);
      return await response.text();
    } catch (error) {
      if (attempt === 2) throw error;
      await new Promise(resolve => setTimeout(resolve, 300 * (attempt + 1)));
    }
  }
}

async function cached(path, url, validate) {
  const file = new URL(path, cache);
  const saved = await readFile(file, 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  const text = saved ?? await download(url);
  const data = validate(text);
  if (saved === undefined) {
    await mkdir(cache, { recursive: true });
    await writeFile(file, text);
  }
  return { data, sha256: evidenceHash(text) };
}

function eventResult(league, id, start, home, away, score, source, delay, neutral = false) {
  return { id, providerId: id, sport: 'soccer', league, start, home, away, source, neutral,
    result: { home: score[0], away: score[1], availableAt: iso(ms(start) + delay * HOURS), source } };
}

export async function domesticSeason(spec, season, resultDelayHours) {
  const url = 'https://www.football-data.co.uk/mmz4281/' + season + '/' + spec.code + '.csv';
  const zone = new Intl.DateTimeFormat('en', { timeZone: spec.zone, timeZoneName: 'longOffset' });
  const source = { name: 'Football-Data.co.uk', url };
  const team = name => ({ id: slug(name), name });
  const { data: events, sha256 } = await cached('soccer-' + spec.code + '-' + season + '.csv', url, csv => {
    const rows = parseCSV(csv).filter(row => row.Div === spec.code && /^\d+$/.test(row.FTHG) && /^\d+$/.test(row.FTAG));
    const completed = rows.map(row => {
      if (!/^\d{2}\/\d{2}\/\d{4}$/.test(row.Date) || !/^\d{2}:\d{2}$/.test(row.Time) || !row.HomeTeam || !row.AwayTeam) {
        throw Error('Missing fixture date, kickoff time or team in ' + url);
      }
      const date = row.Date.split('/').reverse().join('-');
      const local = ms(date + 'T' + row.Time + ':00Z');
      const offset = zone.formatToParts(local).find(part => part.type === 'timeZoneName').value;
      const hours = Number(offset.match(/GMT([+-]\d+):00/)?.[1] ?? 0);
      const home = team(row.HomeTeam), away = team(row.AwayTeam);
      const id = spec.code + '-' + date + '-' + home.id + '-' + away.id;
      return eventResult(spec.id, id, iso(local - hours * HOURS), home, away, [+row.FTHG, +row.FTAG], source, resultDelayHours);
    });
    const pairs = new Set(completed.map(event => event.home.id + '|' + event.away.id));
    if (completed.length !== spec.matches || pairs.size !== spec.matches) {
      throw Error('Expected ' + spec.matches + ' distinct completed fixtures in ' + url + ', found ' + completed.length);
    }
    return completed;
  });
  return { events, evidence: { season, url, n: events.length, sha256 } };
}

export function regulationScore(fixture, summary) {
  if (fixture.status === 'STATUS_FULL_TIME') return fixture.score;
  const match = summary?.header?.competitions?.[0];
  if (String(match?.id) !== fixture.id || ms(match.date) !== ms(fixture.start) ||
      match.status?.type?.name !== fixture.status ||
      sides.some(side => String(match.competitors?.find(row => row.homeAway === side)?.id) !== fixture[side].id)) return null;
  const plays = summary.keyEvents ?? [];
  if (!plays.some(play => play.type?.type === 'end-regular-time' && play.period?.number === 2)) return null;
  const goals = plays.filter(play => play.scoringPlay === true && play.period?.number !== 5);
  if (goals.some(play => ![1, 2, 3, 4].includes(play.period?.number) ||
      !sides.some(side => fixture[side].id === String(play.team?.id)))) return null;
  const counts = sides.map(side => goals.filter(play => String(play.team.id) === fixture[side].id));
  if (counts.some((list, i) => list.length !== fixture.score[i])) return null;
  return counts.map(list => list.filter(play => play.period.number <= 2).length);
}

export async function championsResults(spec, from, until, resultDelayHours) {
  const months = [];
  for (const month = new Date(from); ms(month) < ms(until); month.setUTCMonth(month.getUTCMonth() + 1)) {
    months.push(month.toISOString().slice(0, 7).replace('-', ''));
  }
  const events = new Map(), evidence = [], exclusions = [], adjustments = [];
  for (const month of months) {
    const url = openingFeed + 'uefa.champions/scoreboard?dates=' + month + '&limit=1000';
    const { data: board, sha256 } = await cached('soccer-ucl-' + month + '.json', url, text => {
      const data = JSON.parse(text);
      if (!data.leagues?.some(league => league.slug === 'uefa.champions' && String(league.id) === '775') ||
          !Array.isArray(data.events) || data.events.length >= 1000) throw Error('Incomplete or mismatched Champions League board: ' + url);
      return data;
    });
    let completed = 0;
    for (const match of board.events) for (const c of match.competitions ?? []) {
      if (!c.status?.type?.completed || ms(c.date) < ms(from) || ms(c.date) >= ms(until)) continue;
      const id = String(c.id), start = iso(c.date), status = c.status.type.name;
      if (!String(c.uid).includes('~l:775~')) throw Error('Unexpected competition for ' + id);
      const participants = sides.map(side => c.competitors?.find(row => row.homeAway === side));
      if (participants.some(row => !row?.id || !/^\d+$/.test(String(row.score)))) {
        exclusions.push({ id, start, url, reason: 'Missing completed score or participant' }); continue;
      }
      completed++;
      if (events.has(id)) continue;
      const [home, away] = participants.map(row => ({ id: String(row.id), name: row.team?.displayName ?? String(row.id) }));
      const score = participants.map(row => Number(row.score));
      const fixture = { id, start, home, away, score, status };
      let regulation = regulationScore(fixture), source = { name: 'ESPN Champions League scoreboard', url };
      if (['STATUS_FINAL_AET', 'STATUS_FINAL_PEN'].includes(status)) {
        const summaryUrl = openingFeed + 'uefa.champions/summary?event=' + id;
        const { data, sha256: summaryHash } = await cached('soccer-ucl-extra-' + id + '.json', summaryUrl, JSON.parse);
        regulation = regulationScore(fixture, data);
        source = { name: 'ESPN Champions League match timeline', url: summaryUrl };
        if (regulation) adjustments.push({ id, start, home: home.name, away: away.name, status, full: score,
          regulation, shootout: participants.map(row => row.shootoutScore ?? null), url: summaryUrl, sha256: summaryHash });
      }
      if (!regulation) { exclusions.push({ id, start, url: source.url, reason: 'Regulation score could not be verified' }); continue; }
      events.set(id, eventResult(spec.id, id, start, home, away, regulation, source, resultDelayHours, Boolean(c.neutralSite)));
    }
    evidence.push({ month, url, n: completed, sha256 });
  }
  return { events: [...events.values()], evidence, exclusions, adjustments };
}
