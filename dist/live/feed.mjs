import { DAYS, iso, ms, slug } from '../core/math.mjs';
import { PROFILES } from '../core/profiles.mjs';
import {enrichTennis} from './tennis-stats.mjs';
import { basketballBoxes, nflBoxes } from './espn-box.mjs';
import { contextInterval, currentReports } from './pregame.mjs';
import { nbaAvailability } from './nba-availability.mjs';
import { clubChecks } from './club-news.mjs';
import {checkLineupWatch} from './lineup-watch.mjs';
import { checkPlayers } from './player-sources.mjs';
import { officialLineups } from './player-status.mjs';

export const competitions = { NBA: 'basketball/nba', NFL: 'football/nfl', EPL: 'soccer/eng.1', ATP: 'tennis/atp', WTA: 'tennis/wta' };
const scope = { NBA: 'National Basketball Association', NFL: 'National Football League', EPL: 'English Premier League' };
const origin = 'https://site.api.espn.com/apis/site/v2/sports/';
const root = league => origin + competitions[league];
const tour = league => ['ATP','WTA'].includes(league);
const compact = stamp => iso(stamp).slice(0,10).replaceAll('-', '');
export const phWindow = (now = Date.now()) => {
  const start = Math.floor((now + 8 * 3600000) / DAYS) * DAYS - 8 * 3600000;
  return { start, end: start + 8 * DAYS };
};
const surfaces = [
  [/nitto atp finals|rolex paris masters|swiss indoors|erste bank open|stockholm open|australian open|us open/i, 'Hard'],
  [/lp open by ind|ieb\+ argentina open|roland garros|french open|reto win tennis cali/i, 'Clay'],
  [/wimbledon/i, 'Grass']
];
function participant(p, tennis) {
  const team = tennis ? p.athlete : p.team;
  if (!team?.displayName || !/^\d+$/.test(String(p.id ?? team.id)) || !Number(p.id ?? team.id) ||
      /\btbd\b|to be determined|^qualifier$|^winner of/i.test(team.displayName)) return null;
  const name = team.displayName;
  return { id: String(p.id ?? team.id), name, short: team.shortDisplayName ?? team.shortName,
    abbr: team.abbreviation ?? name.split(/\s+/).at(-1).slice(0,3).toUpperCase() };
}
const ID = (l, n) => 'espn-' + l.toLowerCase() + '-' + n;
const ref = (name, url) => ({ name, url });
const summaryUrl = (league,id,feed) => (feed?origin+feed:root(league)) + '/summary?event=' + id;
const verified = (league, comp, sourceLeagueId) => String(comp.uid).includes('~l:' +
  (sourceLeagueId??({NBA:46,NFL:28,EPL:700,ATP:851,WTA:900})[league]) + '~');
const scheduled = c => c.status?.type?.state === 'pre' && c.status.type.name === 'STATUS_SCHEDULED';

export function normalizeBoard(league, data, url, now) {
  const tennis = tour(league), feedSlug = competitions[league].split('/')[1];
  if (!data.leagues?.some(l => l.slug === feedSlug)) throw Error('Competition mismatch');
  const { end } = phWindow(now), rows = [];
  for (const event of data.events ?? []) {
    const games = tennis ? (event.groupings ?? []).filter(g => g.grouping.slug === (league === 'ATP' ? 'mens-singles' : 'womens-singles'))
      .flatMap(g => g.competitions ?? []) : (event.competitions ?? []);
    for (const c of games) {
      if (!verified(league,c) || !c.id || !c.date || !Array.isArray(c.competitors) || c.competitors.length !== 2) continue;
      const players = ['home','away'].map(side => c.competitors.find(p => p.homeAway === side));
      if (players.some(p => !p || !participant(p, tennis))) continue;
      const start = ms(c.date), final = tennis && c.status?.type?.name === 'STATUS_FINAL' && start < now;
      if ((!final && (!scheduled(c) || start <= now || start >= end || c.timeValid === false)) ||
          (final && start < now - 45 * DAYS)) continue;
      const ruleMajor = /Australian Open|US Open|French Open|Roland Garros|Wimbledon/i.test(event.name);
      const record = { id: ID(league,c.id), providerId: String(c.id), sport: PROFILES[league].sport, league, start: iso(start),
        home: participant(players[0],tennis), away: participant(players[1],tennis), neutral: tennis || Boolean(c.neutralSite),
        venue: c.venue?.fullName ?? event.venue?.displayName, source: ref('ESPN ' + league + ' scoreboard',url),
        ...(tennis ? { tournament: event.name, stage: event.name + ' · ' + (c.round?.displayName ?? 'Singles'),
          surface: surfaces.find(([rx]) => rx.test(event.name))?.[1] ?? 'Unreported',
          bestOf: league === 'ATP' && ruleMajor && !/qualif/i.test(c.round?.displayName ?? '') ? 5 : 3,
          decidingBreaker: ruleMajor ? 10 : 7 } : {}),
        ...(league === 'NFL' ? { phase: Number(event.season?.type) === 3 ? 'postseason' : 'regular', indoor: c.venue?.indoor === true } : {}) };
      if (final) {
        const sets = players[0].linescores?.map((s,i) => [s.value,players[1].linescores?.[i]?.value]);
        if (!sets?.length || sets.flat().some(n => !Number.isInteger(n))) continue;
        const home = sets.filter(([a,b]) => a>b).length, away = sets.filter(([a,b]) => b>a).length;
        if (Math.max(home,away) !== Math.ceil(record.bestOf/2) || /retired|walkover/i.test(c.notes?.[0]?.text ?? '')) continue;
        record.result = { home, away, sets, totalGames: sets.flat().reduce((a,b) => a+b), availableAt: iso(now), source: record.source };
      }
      rows.push(record);
    }
  }
  return rows;
}

const memo = new Map();
let retryAfter = 0;
export async function readJson(url, ttl = 600000) {
  const now = Date.now(), previous = memo.get(url);
  if (previous?.until > now) return previous.task;
  if (now<retryAfter) throw Error('Provider retry window');
  const task = (async () => {
    const r = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { Accept: 'application/json' } });
    if (r.status===429) {
      const wait=r.headers.get('Retry-After');
      retryAfter=wait && /^\d+$/.test(wait) ? now+Number(wait)*1000 : Math.max(now+120000,Date.parse(wait)||0);
    }
    if (!r.ok) throw Error('ESPN HTTP ' + r.status);
    return r.json();
  })();
  if (memo.size > 180) memo.delete(memo.keys().next().value);
  memo.set(url, { until: now + ttl, task });
  try { return await task; } catch (err) { memo.delete(url); throw err; }
}

export async function schedule(league, get = readJson, now = Date.now()) {
  const {start,end} = phWindow(now);
  const dates = tour(league) ? [compact(now - 21 * DAYS) + '-' + compact(end - 1)] :
    Array.from({length: 9}, (_,i) => compact(start + i * DAYS));
  // The monthly EPL view can remain available when daily scoreboards fail.
  // It also needs at most two requests for the Manila calendar window.
  let results;
  if(league==='EPL'){
    const months=[...new Set(dates.map(day=>day.slice(0,6)))];
    const monthResults=await Promise.allSettled(months.map(async month=>{
      const url=root(league)+'/scoreboard?dates='+month+'&limit=1000';
      const body=await get(url,0);
      if(!Array.isArray(body.events)||body.events.length>=1000)throw Error('Incomplete monthly scoreboard');
      return normalizeBoard(league,body,url,now);
    }));
    if(monthResults.every(r=>r.status==='fulfilled'))results=monthResults;
  }
  results??=await Promise.allSettled(dates.map(async date => {
    const url = root(league) + '/scoreboard?dates=' + date;
    return normalizeBoard(league, await get(url,0), url,now);
  }));
  const failed = results.filter(r => r.status === 'rejected').length;
  if (failed === dates.length) throw Error('Schedule source unavailable');
  const unique = new Map(results.flatMap(r => r.value ?? []).map(e => [e.id,e]));
  const events = [...unique.values()].filter(e => !e.result).sort((a,b) => ms(a.start)-ms(b.start));
  const names = new Set(events.flatMap(e => [e.home.id,e.away.id]));
  const history = [...unique.values()].filter(e => e.result && (names.has(e.home.id) || names.has(e.away.id)));
  return { league, checkedAt: iso(now), from: iso(start), until: iso(end), failed, events, history };
}

function lastResults(event, summary, at, url) {
  const rows = new Map();
  for (const entry of summary.lastFiveGames ?? []) {
    for (const g of entry.events ?? []) {
      if (g.leagueName !== (scope[event.league]??event.feedLeagueName) || ms(g.gameDate) >= ms(at) || !/^[WDLT]$/.test(g.gameResult ?? '')) continue;
      const other = participant({ team:g.opponent },false), who = participant({team:entry.team},false);
      if (!who || !other) continue;
      const home = who.id === String(g.homeTeamId) ? who : other, away = home === who ? other : who;
      if (home.id !== String(g.homeTeamId) || away.id !== String(g.awayTeamId) || g.homeTeamScore == null || g.awayTeamScore == null) continue;
      const h = +g.homeTeamScore, a = +g.awayTeamScore;
      if (!Number.isInteger(h) || !Number.isInteger(a)) continue;
      const source = ref('ESPN recent result',g.links?.[0]?.href ?? url);
      rows.set(g.id,{id:ID(event.league,g.id), providerId:g.id, league:event.league,sport:event.sport,start:iso(g.gameDate),
        home,away,source,result:{home:h,away:a,availableAt:at,source}});
    }
  }
  return [...rows.values()].sort((a,b) => ms(b.start)-ms(a.start));
}
const statusMap = {out:'out',injuredreserve:'out',ir:'out',doubtful:'doubtful',questionable:'questionable',
  daytoday:'questionable',probable:'probable',suspended:'suspended',active:'in',available:'in'};
export function matchNews(event,summary,at,url) {
  const source = ref('ESPN matchup report',url), updates = [];
  for (const side of ['home','away']) {
    const id = event[side].id;
    const injuries = summary.injuries?.find(group => String(group.team?.id) === id)?.injuries ?? [];
    for (const r of injuries) {
      const player = r.athlete?.displayName, status = statusMap[slug(r.status)];
      const published = r.date && Number.isFinite(ms(r.date)) ? iso(r.date) : null;
      if (!player || !status || (published && ms(published)>ms(at))) continue;
      updates.push({id:event.id+':'+side+':'+slug(player),eventId:event.id,type:'availability',side,player,status,
        role:r.athlete?.position?.abbreviation,at,observedAt:at,
        sourceUpdatedAt:published,note:r.details?.type,source});
    }
    const squad = summary.rosters?.find(r => String(r.team?.id) === id);
    const starters = (squad?.roster ?? []).filter(p => p.starter === true && p.athlete?.id && p.athlete.displayName);
    const players = [...new Map(starters.map(p => [p.athlete.id,{name:p.athlete.displayName,starter:true}])).values()];
    if ((event.sport==='soccer' && players.length===11) || (event.sport==='basketball' && players.length===5)) {
      updates.push({id:event.id+':lineup:'+side,eventId:event.id,type:'lineup',side,players,
        confirmed:squad.confirmed === true,at,observedAt:at,source,
        ...(event.sport==='soccer'&&squad.formation?{formation:squad.formation}:{})});
    }
  }
  return updates;
}
export async function contextFeed(event, history=[], get = readJson, now=Date.now(), priorContext, monitor=checkLineupWatch, playerFeed=checkPlayers) {
  let at=iso(now);
  const url=summaryUrl(event.league,event.providerId,event.providerFeed);
  if (ms(event.start)<=now) return { stopped:true,checkedAt:at };
  if (tour(event.league)) {
    const previous=history.filter(h=>[event.home.id,event.away.id].some(id=>h.home.id===id || h.away.id===id)).map(h=>({...h}));
    const sources=await enrichTennis(previous,event,get,at);
    at=iso(Math.max(now,Date.now()));
    if(ms(at)>=ms(event.start))return {stopped:true,checkedAt:at};
    return {event,history:previous,updates:[],checkedAt:at,sources:[event.source,...sources],gaps:['Tour injury and withdrawal reports unavailable from this feed.']};
  }
  // A temporary ESPN outage must not suppress a new independent lineup.
  const watchTask=event.sport==='soccer'?monitor(event):null;
  let summary;
  try{summary=await get(url,contextInterval(event.start,now));}
  catch(error){
    const watch=await watchTask;
    if(!watch||!priorContext)throw error;
    const previous=await priorContext();
    const checkedAt=iso(Math.max(now,Date.now()));
    if(ms(checkedAt)>=ms(event.start))return {stopped:true,checkedAt};
    if(!previous||previous.event.id!==event.id||previous.event.start!==event.start||
       previous.event.home.id!==event.home.id||previous.event.away.id!==event.away.id||
       ms(previous.checkedAt)>ms(checkedAt))throw error;
    const summaryAt=previous.summaryAt??previous.checkedAt;
    const warning='Match summary unavailable. Keeping the last verified summary from '+summaryAt+'.';
    const players=await playerFeed(event);
    const completedAt=iso(Math.max(now,Date.now()));
    if(ms(completedAt)>=ms(event.start))return {stopped:true,checkedAt:completedAt};
    const lineupUpdates=officialLineups(event,players,previous.updates??[]);
    return {...previous,event,summaryAt,checkedAt:completedAt,lineupWatch:watch,
      playerChecks:players??previous.playerChecks,
      updates:currentReports(previous.updates,lineupUpdates,ms(completedAt)),
      gaps:[...new Set([...previous.gaps,warning])]};
  }
  at=iso(Math.max(now,Date.now()));
  const c=summary.header?.competitions?.[0];
  if (!c || String(c.id) !== event.providerId || !verified(event.league,c,event.feedLeagueId) ||
      ms(c.date)!==ms(event.start) || ['home','away'].some(s=>String(c.competitors?.find(p=>p.homeAway===s)?.id)!==event[s].id)) {
    throw Error('The matchup source did not return the scheduled fixture.');
  }
  if (!scheduled(c) || ms(at)>=ms(event.start)) return {stopped:true,checkedAt:at};
  const recent=lastResults(event,summary,at,url), updates=matchNews(event,summary,at,url);
  if (event.league==='NFL' && !event.indoor && Number.isFinite(summary.gameInfo?.weather?.temperature)) {
    const w=summary.gameInfo.weather;
    updates.push({id:event.id+':weather',eventId:event.id,type:'weather',at,source:ref('ESPN venue forecast',url),tempF:w.temperature,
      ...(Number.isFinite(w.windSpeed)?{windMph:w.windSpeed}:{}),note:'Pregame venue forecast. Roof state may be unknown.'});
  }
  const sources=[event.source,ref('ESPN pregame summary',url)], gaps=[];
  let availabilityChecks=[];
  let officialClubChecks=[];
  let playerChecks,lineupWatch;
  if(event.sport==='soccer'){
    const [clubs,players,watch]=await Promise.all([clubChecks(event,summary,{now:ms(at)}),
      checkPlayers(event),watchTask]);
    lineupWatch=watch;
    if(watch?.report)sources.push(watch.report.source);
    updates.push(...clubs.updates);
    playerChecks=players;
    updates.push(...officialLineups(event,players,updates));
    officialClubChecks=clubs.checks;
    sources.push(...officialClubChecks.filter(c=>c.url).map(c=>({name:c.name+' official club site',url:c.url})));
    gaps.push(...officialClubChecks.filter(c=>!c.ok).map(c=>c.name+' official source '+c.status+'. '+(c.reason??'')));
  }
  if(event.league==='NBA') {
    const crosscheck=await nbaAvailability(event,at);
    updates.push(...crosscheck.updates);
    availabilityChecks=crosscheck.checks;
    sources.push(...availabilityChecks.map(({name,url})=>({name,url})));
    gaps.push(...availabilityChecks.filter(c=>!c.ok).map(c=>c.name+' check unavailable.'));
  }
  if (!summary.injuries?.some(group => group.injuries?.length)) gaps.push('Player availability coverage unconfirmed.');
  if (event.league==='NFL') gaps.push('Official game-day inactive list is not verified by this feed.');
  if (['NBA','NFL'].includes(event.league)) {
    const games=[...new Set(['home','away'].flatMap(s=>recent.filter(h=>h.home.id===event[s].id || h.away.id===event[s].id).slice(0,2)))];
    await Promise.all(games.map(async g=>{
      const link=summaryUrl(event.league,g.providerId);
      try {
        const box=await get(link,86400000), comp=box.header?.competitions?.[0];
        if (!comp?.status?.type?.completed || comp.id!==String(g.providerId)) return;
        g.result.teams=event.league==='NBA' ? basketballBoxes(box,comp.competitors,comp.status.period) : nflBoxes(box,comp.competitors);
        sources.push(ref('ESPN box score · '+g.home.abbr+' / '+g.away.abbr,link));
      } catch { gaps.push('A recent box score was unavailable.'); }
    }));
  }
  if (event.sport==='soccer') {
    if(!recent.length)gaps.push('Recent results in this competition were unavailable in the matchup feed.');
    const games=new Set(['home','away'].map(side=>recent.find(g=>g.home.id===event[side].id || g.away.id===event[side].id)).filter(Boolean));
    await Promise.all([...games].map(async game=>{
      const link=summaryUrl(event.league,game.providerId,event.providerFeed);
      try {
        const sheet=await get(link,86400000);
        const c=sheet.header?.competitions?.[0];
        if(!c?.status?.type?.completed || String(c.id)!==String(game.providerId) ||
          !verified(event.league,c,event.feedLeagueId))return;
        const teams={};
        for(const side of ['home','away']){
          const roster=sheet.rosters?.find(r=>String(r.team?.id)===game[side].id);
          if(!roster?.roster)continue;
          const players=roster.roster.flatMap(p=>{
            const stats=Object.fromEntries((p.stats??[]).map(s=>[s.name,s.value]));
            return stats.appearances>0 && p.athlete?.displayName ? [{name:p.athlete.displayName,goals:stats.totalGoals,assists:stats.goalAssists,shots:stats.totalShots}] : [];
          });
          const xg=sheet.boxscore?.teams?.find(t=>String(t.team.id)===game[side].id)?.statistics?.find(s=>s.name==='expectedGoals');
          teams[side]={players,...(xg && Number.isFinite(Number(xg.displayValue))?{xg:Number(xg.displayValue)}:{})};
        }
        game.result.teams=teams;
        sources.push(ref('ESPN player stats · '+game.home.abbr+' / '+game.away.abbr,link));
      } catch {gaps.push('A recent player-stat sheet was unavailable.');}
    }));
  }
  const checkedAt=iso(Math.max(now,Date.now()));
  if(event.league==='NBA') {
    for(const row of currentReports([],updates)) {
      if(row.type!=='availability'||row.status!=='in')continue;
      const players=recent.flatMap(g=>Object.values(g.result?.teams??{}).flatMap(t=>t.players??[]));
      if(!players.some(p=>slug(p.name)===slug(row.player)))gaps.push(row.player+' has no player box scores in the recent sample. Minutes and player-stat projections are unavailable.');
    }
  }
  if (ms(checkedAt)>=ms(event.start)) return {stopped:true,checkedAt};
  return {event,history:recent,updates,checkedAt,sources,gaps,availabilityChecks,clubChecks:officialClubChecks,
    ...(playerChecks?{playerChecks}:{}),...(lineupWatch?{lineupWatch}:{}),
    ...(event.modelProfile?{leagues:[event.modelProfile]}:{})};
}
