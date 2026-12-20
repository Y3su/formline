import {loadHistory,historyCache,mergeHistory} from './history-backfill.mjs';
import {covered,loadClocks} from './verified-clocks.mjs';
import {minuteLeague,refreshMinutes} from './minute-goals.mjs';
import {teamClocks} from './team-clocks.mjs';
import { archiveChecks, historyIndex, openingArchive as archive, refreshOpeningArchive } from './opening-archive.mjs';
import pregame from '../data/psv-atletico-pregame.json' with { type: 'json' };
import savedTables from '../data/soccer-standings-snapshot.json' with { type: 'json' };
import { e, ph, signed, sourceLink } from '../views.mjs';
import { slug } from '../core/math.mjs';
import { seasonAt, standingsLeague, standingsLeagues } from './soccer-standings.mjs';
import { openingCompetitionId, openingExpansion, seasonLabel } from '../core/opening-competition.mjs';

import {previousTier} from '../core/early-matchup.mjs';
const main = 'uefa.champions';
const hold = 600000;
const requests = new Map();
const knownClubs = { psv: '148', psvEindhoven: '148', atleticoMadrid: '1068', atleticoDeMadrid: '1068' };
const aliases = new Map(Object.entries(knownClubs).map(([name,id])=>[slug(name),id]));
const names = new Map();
for (const [id,name] of Object.entries(archive.names).filter(([key])=>/^\d+$/.test(key)).concat(
  Object.values(savedTables).flatMap(table=>table.rows.map(row=>[row.id,row.team])))) {
  const key=slug(name);
  if (!names.has(key)) names.set(key,new Set());
  names.get(key).add(id);
}
const time = value => Date.parse(value);
const validTime = value => Number.isFinite(time(value));
const kickoff = pregame.fixture;
export const openingReplay = { id: 'opening-replay-'+kickoff.id, providerId: kickoff.id, sport: 'soccer',
  league: 'ph-soccer-118587', leagueLabel: 'Champions League', start: kickoff.start, openingReplay: true,
  home: { id: kickoff.home, name: 'PSV Eindhoven', abbr: 'PSV' },
  away: { id: kickoff.away, name: 'Atlético Madrid', abbr: 'ATM' } };

const exactReplay = event => standingsLeague(event) === main && String(event.providerId) === kickoff.id &&
  time(event.start) === time(kickoff.start);
const savedAt = Object.values(pregame.standings).map(table=>table.checkedAt).sort().at(-1);
export const openingReplayAt = savedAt;

export function refreshOpeningHistory(event, changed) {
  const league=openingCompetitionId(event);
  if(!league||!event.providerId||event.openingReplay||!(time(event.start)>Date.now()))return;
  loadHistory(league,changed);
  if(covered(league))return loadClocks(league,changed);
  if(minuteLeague(event,league))return refreshMinutes(league,changed);
  refreshOpeningArchive(matchupLeagues(event,league),changed);
}

export function refreshStandings(event, changed, force = false) {
  const league = standingsLeague(event);
  if (!league || !event.providerId || event.openingReplay || !(time(event.start) > Date.now())) return false;
  const leagues = matchupLeagues(event,league).filter(key=>standingsLeagues[key]);
  const pending = [];
  for (const id of leagues) {
    const old = requests.get(id);
    if (old?.pending || (old && Date.now() - old.attemptAt < (force ? 60000 : hold))) continue;
    const state = { ...old, pending: true, attemptAt: Date.now() };
    requests.set(id,state);
    pending.push(fetch('./api/soccer-standings/'+id, { cache: 'no-store' }).then(async response=>{
      if (!response.ok) throw Error('Standings source unavailable');
      state.table = await response.json();
      state.failed = false;
    }).catch(()=>{state.failed = true;}).finally(()=>{state.pending = false;}));
  }
  if (pending.length) Promise.all(pending).then(changed);
  return Boolean(pending.length);
}

function teamId(participant) {
  const id=String(participant.id ?? '');
  if (/^\d+$/.test(id)) return id;
  const name = slug(participant.name);
  const exact = names.get(name);
  return aliases.get(name) ?? (exact?.size===1 ? exact.values().next().value : null);
}

function tableInfo(league, event) {
  const entry = requests.get(league);
  const fixed = exactReplay(event) ? pregame.standings[league] : null;
  const active = !event.openingReplay && time(event.start)>Date.now();
  const comparable = table=>validTime(table?.checkedAt)&&time(table.checkedAt)<time(event.start)&&
    (table.seasonYear??seasonAt(table.checkedAt,league))===seasonAt(event.start,league);
  const current = !event.openingReplay && comparable(entry?.table) ? entry.table : null;
  const fallback = comparable(savedTables[league]) ? savedTables[league] : null;
  const table=current??fixed??fallback;
  return { table, saved: Boolean(table&&!current), failed: Boolean(active&&entry?.failed), attempt: active?entry?.attemptAt:null };
}

function domesticLeague(event, id, league) {
  if (league !== main || !id) return null;
  const candidates = Object.keys(standingsLeagues).filter(key=>key!==main &&
    (tableInfo(key,event).table?.rows??savedTables[key]?.rows)?.some(row=>row.id===id));
  if (candidates.length===1) return candidates[0];
  const inArchive = Object.keys(archive.competitions).filter(key=>!key.startsWith('uefa.') && archive.competitions[key].rows.some(row=>
    row[1]===seasonAt(event.start) && (row[3]===id || row[4]===id)));
  return inArchive.length===1 ? inArchive[0] : null;
}

function matchupLeagues(event,league) {
  return [...new Set([league,...[event.home,event.away].map(team=>domesticLeague(event,teamId(team),league)).filter(Boolean)])];
}

export function historyTotals(league,id,season,at) {
  const sample=archive.competitions[league];
  if (!sample || !id || (sample.teams && !sample.teams.includes(id))) return null;
  const labels=new Map();
  const rows = mergeHistory(sample.rows,league,at,labels).filter(row=>row[1]===season && (row[3]===id || row[4]===id) && time(row[2])+21600000<=time(at) &&
    (typeof row[9]==='boolean'||!row[9] || time(row[9])<=time(at)));
  if(!rows.length)return null;
  const matches = rows.toSorted((a,b)=>time(b[2])-time(a[2])).flatMap(([matchId,,start,home,away,goals,phase,source,checkedAt,precision])=>goals===null?[]:[{
    id:matchId,start,side:home===id?'Home':'Away',opponent:labels.get(home===id?away:home)??archive.names[home===id?away:home]??'Opponent #'+(home===id?away:home),minutes:precision===true,
    for:goals.filter(goal=>goal[0]===id).map(goal=>goal[1]),against:goals.filter(goal=>goal[0]!==id).map(goal=>goal[1]),
    phase,source,checkedAt }]);
  return { through: new Date(Math.min(Math.max(time(sample.through),time(matches[0]?.start) || 0),time(at))).toISOString(), missing: rows.length-matches.length, matches,
    goalsFor:matches.reduce((n,row)=>n+row.for.length,0),goalsAgainst:matches.reduce((n,row)=>n+row.against.length,0) };
}

const clock = seconds=>String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
const times = list=>list.map(clock).join(', ');

function evidence(id,title,matches,kind) {
  const rows=matches.filter(row=>kind==='all'||row[kind].length);
  return '<details class="match-disclosure goal-matches" id="'+e(id+'-'+kind)+'"><summary>'+e(title)+'</summary>'+
    (rows.length?'<ul>'+rows.map(row=>{
      const display=list=>row.minutes?list.map(m=>m+'′').join(', '):times(list);
      const notes=[row.for.length?'Scored '+display(row.for):'',row.against.length?'Conceded '+display(row.against):''].filter(Boolean);
      return '<li>'+sourceLink({name:row.opponent,url:row.link??'https://www.espn.com/soccer/match/_/gameId/'+encodeURIComponent(row.id)})+
        '<span>'+e(row.side+' · '+ph(row.start)+' PHT'+(row.phase&&row.phase!=='league'?' · '+row.phase.replaceAll('-',' '):''))+'</span><strong>'+
        e(notes.join(' · ')||(row.minutes?'No goal reported in minutes 1–5':'0–0 at 05:00'))+'</strong>'+(row.source&&row.checkedAt?'<small>'+sourceLink({name:'Goal-clock source',url:row.source})+
        ' · checked '+e(ph(row.checkedAt))+' PHT</small>':'')+'</li>';
    }).join('')+'</ul>':'<p>No matches in this sample.</p>')+'</details>';
}

function clubHistory(team, id, league, season, cutoff, history=historyTotals(league,id,season,cutoff),label) {
  const title=label??openingExpansion[league]?.name ?? standingsLeagues[league]?.name ?? 'Domestic league';
  if (!history?.matches.length) return '<div class="goal-team-record"><h4>'+e(title)+'</h4><p class="muted">Verified goal-clock history unavailable for '+e(team.name)+' this season.</p></div>';
  const total=history.matches.length;
  const forMatches=history.matches.filter(row=>row.for.length).length;
  const against=history.matches.filter(row=>row.against.length).length;

  const splits=['Home','Away'].map(venue=>{
    const games=history.matches.filter(m=>m.side===venue);
    const share=k=>games.length?(100*games.filter(m=>m[k].length).length/games.length).toFixed(1)+'%':'—';
    return '<p class="source-line">'+venue+' ('+games.length+') · '+share('for')+' scored · '+share('against')+' conceded</p>';
  }).join('');
  const key='early-'+league+'-'+id+'-'+season;
  return '<div class="goal-team-record"><h4>'+e(title)+'</h4><p class="source-line">'+total+' verified '+(total===1?'match':'matches')+
    ' · through '+e(ph(history.through))+' PHT'+(history.missing?' · '+history.missing+' clock gaps':'')+'</p>'+
    splits+evidence(key,history.goalsFor+' scored · '+forMatches+'/'+total+' matches',history.matches,'for')+
    evidence(key,history.goalsAgainst+' conceded · '+against+'/'+total+' matches',history.matches,'against')+
    evidence(key,'All '+total+' matches',history.matches,'all')+'</div>';
}

export function comparisonText(f){
  const pct=p=>Number.isFinite(p)?(100*(1-p)).toFixed(1)+'%':'—';
  const avg=f?.average??(f?.sample&&Number.isFinite(f.noGoals)?1-f.noGoals/f.sample:null);
  const team=f?.kind==='matchup'||f?.pair;
  const label=f?.kind==='minute'?'No goal in reported minutes 1–5':'No goal before 05:00';
  return '<p class="source-line">'+label+' · Matchup <strong>'+pct(team?f.yes:null)+'</strong> · Competition average <strong>'+pct(avg)+'</strong>'+
    (f?.sample?' ('+f.sample+' matches)':'')+'</p>'+
    (!team?'<p class="source-line">'+(Number.isFinite(f?.yes)?'Forecast uses the competition average.':'No supported team estimate for this fixture.')+'</p>':'');
}

export function openingHistoryPanel(event,previous=false,at,forecast,history=[]) {
  if(event?.sport!=='soccer')return '';
  const league=openingCompetitionId(event);
  const unavailable=reason=>'<section class="card card-pad goal-history"><h2>Goals before 05:00 by team</h2>'+comparisonText(forecast)+
    '<table class="early-rates"><thead><tr><th>Team</th><th>Verified</th><th>Scored</th><th>Conceded</th></tr></thead><tbody>'+
    [event.home,event.away].map(t=>'<tr><th scope="row">'+e(t.name)+'</th><td>—</td><td>—</td><td>—</td></tr>').join('')+
    '</tbody></table><p class="source-line">'+reason+' Missing data does not mean zero goals.</p></section>';
  if(!league||!event.providerId||!validTime(event.start))return unavailable('Fixture or competition could not be verified.');
  const calendar=['usa.1','usa.nwsl','can.w.nsl','bra.1','arg.1','conmebol.libertadores','fifa.world','uefa.euro','conmebol.america','concacaf.gold'].includes(league);
  const current=Number(event.openingSeason??(calendar?new Date(event.start).getUTCFullYear():seasonAt(event.start,league))),selected=current-Number(previous);
  const cutoff=new Date(Math.min(time(event.start),at?time(at):Date.now(),event.openingReplay?time(savedAt):Infinity)).toISOString();
  if(event.providerFeed?.startsWith('soccer/')&&event.providerFeed!=='soccer/'+league)return unavailable('Competition identifiers disagree.');
  const other=teamClocks(event,league,previous,cutoff,history);
  if(!other&&!Object.hasOwn(archive.competitions,league))return unavailable('No verified team goal times for this competition and provider.');
  const comparison=[];
  const sync=historyCache.get(league);
  let minuteOnly=false;
  const cards=['home','away'].map(side=>{
    const team=event[side], id=teamId(team), domestic=domesticLeague(event,id,league);
    const old=!other&&previous&&previousTier(historyIndex,league,id,current,time(cutoff));
    const stats=other?other.games(Number(side==='away'),selected):historyTotals(old||league,id,selected,cutoff);
    if(stats?.matches.some(m=>m.minutes))minuteOnly=true;
    const n=stats?.matches.length??0;
    const rate=key=>n?(100*stats.matches.filter(m=>m[key].length).length/n).toFixed(1)+'%':'—';
    comparison.push('<tr><th scope="row">'+e(team.name)+(old?' · '+e(openingExpansion[old].name):'')+'</th><td>'+
      (n||stats?.missing?n+'/'+(n+stats.missing):'—')+'</td><td>'+rate('for')+'</td><td>'+rate('against')+'</td></tr>');
    return '<section class="goal-team"><h3>'+e(team.name)+'</h3>'+(old?'<p>Previous division</p>':'')+clubHistory(team,other?side:id,old||league,selected,cutoff,stats,other?(event.leagueLabel??league):undefined)+
      (domestic?clubHistory(team,id,domestic,selected,cutoff):league===main?'<div class="goal-team-record"><h4>Domestic league</h4><p class="muted">Verified domestic history unavailable.</p></div>':'')+'</section>';
  }).join('');
  const status=other?'<p class="source-line">'+other.source+(other.asOf?' · Last verified data '+e(ph(other.asOf))+' PHT':' · No verified records at the forecast cutoff')+'</p>':!at&&!event.openingReplay&&time(event.start)>Date.now()?matchupLeagues(event,league).flatMap(id=>{
    const check=archiveChecks.get(id);
    if(!check?.attemptedAt){
      const stamp=archive.competitions[id]?.boardCheckedAt;
      return stamp&&time(stamp)<=time(cutoff)?['<p class="source-line">ESPN · Saved check '+e(ph(stamp))+' PHT</p>']:[];
    }
    const label=openingExpansion[id].name;
    const success=check.lastSuccess??archive.competitions[id].boardCheckedAt;
    return ['<p class="source-line">'+e(label+' · '+(check.error?'Source check failed. Showing saved history. ':''))+
      'Last successful check '+e(ph(success))+' PHT'+(check.error?' · Last attempt '+e(ph(check.attemptedAt))+' PHT':'')+'</p>'];
  }).join(''):'';
  return '<section class="card card-pad goal-history" aria-label="Early goal history"><div class="block-title">'+
    '<h2>Goals before 05:00 by team</h2><p>Choose a goal count to see the matches behind it.</p></div>'+
    comparisonText(forecast)+(minuteOnly||other?.minute?'<p class="source-line">Minute-only reports count minutes 1–5 when seconds are missing. A 5′ goal cannot confirm the exact cutoff.</p>':'')+
    '<div class="segment goal-season" aria-label="Goal history season">'+[false,true].map(old=>'<button type="button" data-action="goal-season" data-id="'+
      (old?'previous':'current')+'" aria-pressed="'+(previous===old)+'" class="'+(previous===old?'active':'')+'">'+
      (old?'Previous season':'This season')+'</button>').join('')+'</div><p class="source-line">Season '+(calendar?selected:seasonLabel(selected))+'</p>'+
    '<table class="early-rates"><thead><tr><th>Team</th><th>Verified</th><th>Scored</th><th>Conceded</th></tr></thead><tbody>'+
    comparison.join('')+'</tbody></table><p class="source-line">Rates count matches with timing records. A game can count in both columns. — means no verified sample.</p>'+
    '<div class="goal-team-grid">' +cards+'</div>'+status+(!at&&sync?'<p class="source-line">Supplemental reports · '+(sync.success?'Last successful check '+e(ph(sync.success))+' PHT':'No successful check yet')+(sync.failed?' · Incomplete check. Saved records retained.':'')+(sync.conflicts?' · Conflicting reports excluded.':'')+'</p>':'')+'</section>';
}

function fullTable(league, table, ids) {
  const id='standings-table-'+league;
  return '<details class="match-disclosure" id="'+e(id)+'"><summary>'+e(standingsLeagues[league].name)+' full table</summary>'+
    '<div class="table-scroll goal-table" role="region" tabindex="0" aria-label="'+e(standingsLeagues[league].name)+' standings table">'+
    '<table><thead><tr><th scope="col">Rank</th><th scope="col">Club</th><th scope="col"><abbr title="Played">P</abbr></th>'+
    '<th scope="col"><abbr title="Goal difference">GD</abbr></th><th scope="col">Pts</th></tr></thead><tbody>'+
    table.rows.map(row=>'<tr'+(ids.includes(row.id)?' class="goal-table-team"':'')+'><td>'+row.rank+'</td><th scope="row">'+e(row.team)+
      '</th><td>'+row.played+'</td><td>'+signed(row.goalDifference,0)+'</td><td>'+row.points+'</td></tr>').join('')+'</tbody></table></div>'+
    '<p class="source-line">'+sourceLink({name:table.sourceName??'ESPN table',url:table.source})+
    (table.sourceName?.startsWith('Official ')?'':' · '+sourceLink({name:'Official standings',url:table.officialSource}))+'</p></details>';
}

export function soccerStandingsPanel(event) {
  const league=standingsLeague(event);
  if (!league || !event.providerId) return '';
  const clubs=[event.home,event.away].map(team=>({team,id:teamId(team)}));
  const shown=new Map();
  const inKnockout=league===main && (event.knockout||/knockout|round of 16|quarter.final|semi.final|\bfinal\b/i.test(event.stage??''));
  const cards=clubs.map(({team,id})=>{
    const domestic=domesticLeague(event,id,league);
    const tables=[league,...(standingsLeagues[domestic]?[domestic]:[])].map(key=>{
      const {table,saved,failed,attempt}=tableInfo(key,event);
      const title=standingsLeagues[key].name+(key===main?' · League phase':'');
      if(table)shown.set(key,table);
      const row=table?.rows.find(row=>row.id===id);
      return '<div class="standings-row"><h4>'+e(title)+'</h4>'+(row?
        '<p><strong>'+row.rank+' of '+table.rows.length+'</strong> · '+row.points+' pts · '+row.played+' played · '+signed(row.goalDifference,0)+' GD</p>'+
        '<p class="source-line">'+sourceLink({name:table.sourceName??'ESPN table',url:table.source})+' · '+e(ph(table.checkedAt))+' PHT'+
        (saved&&!event.openingReplay?' · saved table':'')+'</p>':'<p class="muted">'+
        (failed?'Source unavailable':time(event.start)<=Date.now()||event.openingReplay?'Pregame table unavailable':requests.get(key)?.pending?'Checking standings…':'Team row unavailable')+'</p>')+
        (failed&&attempt?'<p class="source-line">Last attempt '+e(ph(attempt))+' PHT</p>':'')+'</div>';
    }).join('');
    return '<section class="goal-team"><h3>'+e(team.name)+'</h3>'+tables+
      (league===main&&!domestic?'<div class="standings-row"><h4>Domestic league</h4><p class="muted">Verified standings unavailable.</p></div>':'')+'</section>';
  }).join('');
  const active=!event.openingReplay&&time(event.start)>Date.now();
  const checking=active&&matchupLeagues(event,league).some(key=>requests.get(key)?.pending);
  const season = seasonAt(event.start,league);
  return '<section class="card card-pad soccer-standings" aria-labelledby="soccer-standings-heading"><div class="block-title"><h2 id="soccer-standings-heading">Standings</h2>'+
    '<p>'+(event.openingReplay?'Pregame snapshot · ':'')+'Season '+(standingsLeagues[league].calendarYear?season:seasonLabel(season))+'</p></div>'+
    (inKnockout?'<p>'+e(event.stage??'Knockout round')+(event.aggregate?.home!==undefined&&event.aggregate?.away!==undefined?
      ' · Aggregate '+e(event.aggregate.home)+'–'+e(event.aggregate.away):'')+'</p>':'')+
    '<div class="goal-team-grid">'+cards+'</div>'+[...shown].map(([key,table])=>fullTable(key,table,clubs.map(club=>club.id))).join('')+
    (active?'<button type="button" class="button small standings-refresh" data-action="standings-refresh"'+
      (checking?' aria-disabled="true">Checking standings…':'>Check standings')+'</button>':'')+'</section>';
}
