import {impact} from './live/lineup-impact.mjs';
import './workspace.mjs';
import { createEngine, revisionTimes, MODEL_VERSION } from './core/engine.mjs';
import { addBundle, bundleFromCSV, combine, quoteKey } from './core/import.mjs';
import { encodeCSV } from './core/csv.mjs';
import { iso, ms, slug } from './core/math.mjs';
import { mainMarket, MARKET_LABELS, outcomes, RULE_LABELS, selectionLabel } from './core/markets.mjs';
import { SPORTS, STAT_LABELS, STATUS } from './core/profiles.mjs';
import { access, isMemoryOnly } from './storage.mjs';
import { analysisPanel, e, empty, finalResult, fixture, hero, historyPanel, oddsPanel, ph, quick, small } from './views.mjs';
import { drawCalibration, reportView } from './report.mjs';
import { dataView } from './coverage.mjs';

import { listings, boards, details, errors, stopped, startLive, fetchMatch, listedEvents, withinWindow } from './live/client.mjs';
import { matchPhFixture } from './live/ph-board.mjs';
import {mergeWatch} from './live/lineup-watch.mjs';
import { computeProjection } from './live/projection.mjs';
import { currentReports, reportChanges } from './live/pregame.mjs';
import { announcePregame, pregamePanel, comparison } from './live/pregame-panel.mjs';
import { openingGoalPanel } from './live/opening-goal-panel.mjs';
import { openingForecast } from './live/opening-goal.mjs';
import { openingHistoryPanel, soccerStandingsPanel, refreshOpeningHistory, refreshStandings, openingReplay, openingReplayAt } from './live/opening-history-panel.mjs';
import { forecastLineups, playerStatusPanel, rememberPlayerStatus, connectPlayerStatus } from './live/player-status-panel.mjs';
import { pricePanel, reasonPanel, tracePanel, manualName, recentSoccerPlayers } from './live/panel.mjs';
import {catalogView,initCatalog,catalogInteraction,tickCatalog,renderCatalogMatch,
  updateSoccerForecasts,checkSoccerForecastLeague,soccerForecastCatalog,soccerBoardCheck,retrySchedule} from './catalog/browser.mjs';
import {catalogSoccerEvent,catalogSoccerBaseline,catalogSoccerPriceEvidence} from './catalog/soccer-forecast.mjs';
import {majorSoccerAliases} from './catalog/models.mjs';
import {matchesQuery,searchable} from './catalog/library.mjs';
const liveMemo = new Map();
const recordedBoards = new Map();
const goalSeasons = new Map();
const linkParams = new URLSearchParams(location.search);
const linkLeague = linkParams.get('league');
const linkCompetition=linkParams.get('competition');
let linkedSoccerFixture=majorSoccerAliases.has(linkCompetition)?linkParams.get('fixture'):'';
const replayLink = /^nba-\d+$/.test(linkParams.get('replay')??'') ? linkParams.get('replay') : '';
const openingReplayLink = linkParams.get('openingReplay') === 'psv-atletico';
let linkedGame = (openingReplayLink ? openingReplay.id : replayLink) || (/^(NBA|NFL|EPL|ATP|WTA)$/.test(linkLeague??'') && /^\d+$/.test(linkParams.get('game')??'')
  ? 'espn-'+linkLeague.toLowerCase()+'-'+linkParams.get('game') : '');

let archive;
const main = document.querySelector('#content');
const dialog = document.querySelector('#dialog');
const toast = document.querySelector('#toast');
import {pickPage} from './picks-ui.mjs';
const pages = { home:'Home', picks:'My picks', results:'Results', competitions:'Competitions', forecasts: 'Forecasts', accuracy: 'Accuracy', data: 'Data & feeds' };
const listedMarkets = {
  basketball: ['h2h','spread','total','prop'], tennis: ['h2h','total'],
  nfl: ['h2h','spread','total','prop'], soccer: ['h2h','total','btts','qualify']
};
const state = {
  sport: openingReplayLink ? 'soccer' : ({NBA:'basketball',NFL:'nfl',EPL:'soccer',ATP:'tennis',WTA:'tennis'})[linkLeague]??
    (majorSoccerAliases.has(linkCompetition)?'soccer':SPORTS.find(s=>s.id===linkParams.get('sport'))?.id??'basketball'),
  forecastLeagues:majorSoccerAliases.has(linkCompetition)?{'soccer|upcoming':linkCompetition}:
    linkLeague==='EPL'?{'soccer|upcoming':'EPL'}:{},
  mode: replayLink||openingReplayLink?'replay':'upcoming', query: '', page: 'forecasts',
  eventId: '', tab: 'analysis', revision: '', quote: '', league: 'NBA'
};
let base, workspace, bundle, engine, report, lateReport;
let ready = false;
let renderedFixtures=[];
let toastTimer;

const templateHeaders = ['kind','id','event_id','sport','league','start','home','away','home_id','away_id','at','source',
  'source_url','bookmaker','market','rule','line','player','stat','option','decimal','side','status','home_score','away_score','data'];

function notice(message) {
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 4000);
}

function download(name, body, type) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function refresh() {
  const observed = Object.values(workspace.snapshots).filter(row => row.liveData).map(row => row.liveData.event);
  const modelProfiles=observed.map(event=>event.modelProfile).filter(Boolean);
  base = { ...archive, events: unique([...archive.events, ...observed, ...listedEvents()]),
    leagues:unique([...(archive.leagues??[]),...modelProfiles]) };
  bundle = combine(base, workspace.catalog);
  engine = createEngine(bundle);
}

const unique = rows => [...new Map(rows.map(row => [row.id, row])).values()];
const quoteSort = (a, b) => ms(b.at) - ms(a.at) || a.bookmaker.localeCompare(b.bookmaker);
const upcomingSoccer = () => state.sport==='soccer'&&state.mode==='upcoming';
const leagueFilterKey=()=>state.sport+'|'+state.mode;
const forecastLeague=()=>state.forecastLeagues[leagueFilterKey()]??'';

function soccerEvents(catalog){
  return catalog.leagues.flatMap(c=>
    c.fixtures.map(g=>catalogSoccerEvent(c,g))
  );
}

function fixtures(catalog=upcomingSoccer()?soccerForecastCatalog(forecastLeague()):null,{unfiltered=false}={}) {
  const sport = bundle.events.filter(event => event.sport === state.sport && event.startPrecision !== 'tournament');
  const query = unfiltered?'':state.query.trim().toLowerCase();
  const league=unfiltered?'':forecastLeague();
  const matchesFilters=event=>(!league||event.league===league)&&matches(event,query);
  if (state.mode === 'upcoming') {
    const core=sport.filter(event=>!event.result && (!event.providerId || listedEvents().some(g=>g.id===event.id)) &&
      withinWindow(event));
    return [...core,...(catalog?soccerEvents(catalog):[])].filter(matchesFilters)
      .sort((a,b)=>ms(a.start)-ms(b.start));
  }
  const replay = [...sport,...(state.sport==='soccer'?[openingReplay]:[])].filter(event => (event.openingReplay || event.result || (event.providerId && (ms(event.start) <= Date.now() || stopped.has(event.id)) && Object.values(workspace.snapshots).some(s=>s.liveData && s.eventId===event.id))) && matchesFilters(event)).sort((a, b) => ms(b.start) - ms(a.start));
  const featured = (base.featured ?? []).map(id => replay.find(event => event.id === id)).filter(Boolean);
  return unique([...replay.filter(e=>e.providerId), ...featured, ...replay]);
}

const matches = (event, query) => {
  if(event.catalogMatch)return matchesQuery(searchable(event.home.name,event.away.name,event.catalogLeague.name,
    event.catalogLeague.country,event.catalogLeague.aliases,event.catalogMatch.aliases),query);
  const hay = slug([event.home.name,event.away.name,event.home.abbr,event.away.abbr,event.venue,event.stage,event.tournament,
    event.league,engine.profiles[event.league]?.label,event.id].join(' '));
  return query.split(/\s+/).filter(w=>!['vs','vs.','v','@','at','-','–'].includes(w)).every(w=>hay.includes(slug(w)));
};
const currentEvent = (rows=renderedFixtures) => rows.find(event=>event.id===state.eventId)??bundle.events.find(event => event.id === state.eventId);
const forEvent = event => bundle.odds.filter(row => row.eventId === event.id).map(row => ({ ...row, bookmaker: workspace.catalog.odds.some(q=>quoteKey(q)===quoteKey(row)) ? manualName(row) : row.bookmaker, id: quoteKey(row) })).sort(quoteSort);

function openEvent(id) {
  state.eventId = id ?? '';
  state.revision = '';
  state.quote = '';
  state.tab = 'analysis';
}

function snapshots(event, extraTime = null) {
  const updates = engine.changes.get(event.id) ?? [];
  const existing = Object.values(workspace.snapshots).filter(row => row.eventId === event.id);
  const times = new Map(revisionTimes(event, updates, Date.now(), forEvent(event)).map(row => [row.at, row.label]));
  if (ms(event.start) > Date.now()) {
    const original = existing.find(row => row.label === 'Original forecast');
    if (original) {
      for (const [at, label] of times) if (label === 'Original forecast') times.delete(at);
      times.set(original.at, original.label);
    }
  }
  if (extraTime) times.set(extraTime, 'Manual forecast');
  const saved = new Map(existing.map(row => [row.key, row]));
  const pending = [];
  const capturedAt = iso(Date.now());
  for (const [at, label] of times) {
    const forecast = engine.forecast(event, at);
    const context = engine.context(event, at);
    const exact = context.updates.filter(row => iso(row.at) === at);
    const parts = exact.slice(0, 5).map(row => row.type === 'weather' ? 'Kickoff weather' : row.type === 'lineup' ?
      event[row.side].abbr + ' lineup' : row.player + ' · ' + STATUS[row.status]);
    const key = JSON.stringify([event.id, at, MODEL_VERSION, context.updates.map(row => row.id), forecast.expected, forecast.probability,
      Object.values(forecast.players).flat().map(row => [row.id, row.minutes, Object.values(row.stats).map(stat => stat.mean)])]);
    // Keep long fingerprints out of DOM controls while retaining exact input/output identity.
    let hash = 2166136261;
    for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
    const id = event.id + '|' + at + '|' + MODEL_VERSION + '|' + (hash >>> 0).toString(16);
    if (saved.has(id)) continue;
    const entry = { key: id, eventId: event.id, at, label, summaries: parts, capturedAt, forecast };
    saved.set(id, entry);
    pending.push(entry);
  }
  const revisions = [...saved.values()].sort((a, b) => ms(a.at) - ms(b.at) || ms(a.capturedAt) - ms(b.capturedAt));
  return { revisions, pending };
}

function persistForecasts(pending) {
  if (!pending.length) return;
  for (const row of pending) workspace.snapshots[row.key] = row;
  access(stored => {
    const snapshots = { ...stored.snapshots };
    for (const row of pending) snapshots[row.key] ??= row;
    return { ...stored, snapshots };
  }).catch(error => notice('Forecast history could not be saved. ' + error.message));
}

function selectFixture(rows) {
  if(linkedSoccerFixture&&upcomingSoccer()){
    const match=rows.find(e=>[e.catalogMatch?.id,e.catalogMatch?.scheduleKey].includes(linkedSoccerFixture));
    if(match){openEvent(match.id);linkedSoccerFixture='';return;}
  }
  if (linkedGame && rows.some(e=>e.id===linkedGame)) {openEvent(linkedGame);linkedGame='';return;}
  if (rows.some(event => event.id === state.eventId)) return;
  if(state.mode==='upcoming' && !state.query && currentEvent()?.providerId && ms(currentEvent().start)<=Date.now() &&
    Object.values(workspace.snapshots).some(row=>row.eventId===state.eventId&&row.liveData))return;
  const first=rows.find(event=>!event.catalogMatch||event.providerId||event.catalogMatch.projection)??rows[0];
  openEvent(first?.id);
}

const sportTabs = () => '<div class="sports" aria-label="Sport">' + SPORTS.map(sport => '<button type="button" class="sport ' +
  (sport.id === state.sport ? 'active' : '') + '" aria-pressed="' + (sport.id === state.sport) + '" data-action="sport" data-id="' +
  sport.id + '" aria-label="' + e(sport.name) + '">' + e(({nfl:'Am. football',soccer:'Soccer'})[sport.id]??sport.short) + '</button>').join('') + '</div>';

function fixtureList(rows,catalog=upcomingSoccer()?soccerForecastCatalog(forecastLeague()):null) {
  let top = state.mode === 'upcoming' ? rows : rows.slice(0, state.query ? 50 : 8);
  if (!top.some(event => event.id === state.eventId)) {
    const selected = rows.find(event => event.id === state.eventId);
    if (selected) top = [selected, ...top];
  }
  return top.map(event => fixture(event, state.eventId === event.id, event.leagueLabel??engine.profiles[event.league]?.label, state.mode)).join('') ||
    '<p class="muted">' + (catalog?.loading?'Checking soccer schedules…':catalog?.failed||catalog?.catalogUnavailable?'A soccer schedule could not be checked.':state.query ? 'No matching events.' : state.mode === 'upcoming' ? 'No scheduled games found in this PHT window.' : 'No replay events found.') + '</p>';
}

function listHint(rows,catalog) {
  if(state.mode==='upcoming'){
    const events=rows.length+(rows.length===1?' fixture':' fixtures');
    const leagueCount=new Set(rows.map(r=>r.league)).size;
    const breakdown=catalog&&leagueCount?' across '+leagueCount+(leagueCount===1?' league':' leagues'):'';
    return events+breakdown+(catalog?.loading?' loaded':'')+' · Today + 7 days · PHT';
  }
  return rows.length>(state.query?50:8)?
    rows.length.toLocaleString()+(state.query?' matches · refine search for more':' available · search to find an event'):
    rows.length.toLocaleString()+(rows.length===1?' event':' events')+' · PHT';
}

function soccerScheduleStatus(catalog){
  if(catalog.loading){
    const label=catalog.pending?'Checking '+catalog.pending+(catalog.pending===1?' league schedule':' league schedules'):'Loading soccer competitions';
    const progress=catalog.total?'<progress value="'+(catalog.total-catalog.pending)+'" max="'+catalog.total+
      '" aria-label="Soccer schedule checks"></progress>':'';
    return '<div class="forecast-schedule-status"><p>'+label+'…</p>'+progress+'</div>';
  }
  if(catalog.failure){
    const {success,at,gap,id,empty}=catalog.failure;
    return '<div class="forecast-schedule-status"><p>'+e(gap??'Schedule check failed')+'. '+
      (success?'Last success '+e(ph(success))+' PHT. '+(empty?'No games in that saved window. ':'Showing saved games. '):'')+
      (at?'Latest attempt '+e(ph(at))+' PHT. ':'')+'</p><button class="button small" data-action="retry-schedule" data-id="'+e(id)+'">Retry schedule</button></div>';
  }
  if(catalog.catalogUnavailable||catalog.failed){
    return '<p class="forecast-schedule-status">Some soccer schedules could not be checked. Showing available fixtures.</p>';
  }
  return '';
}

function liveRevisions(event) {
  const latest = details.get(event.id);
  const news = workspace.catalog.updates.filter(row=>row.eventId===event.id);
  const revisions = Object.values(workspace.snapshots).filter(row=>row.eventId===event.id &&
    row.liveData?.event.start===event.start).sort((a,b)=>ms(a.at)-ms(b.at));
  if (latest?.event?.start===event.start && ms(latest.checkedAt)<ms(event.start) && ms(event.start)>Date.now() && !stopped.has(event.id)) {
    const stamp = event.start+'|'+latest.checkedAt+JSON.stringify(news)+'|first-goal-pressure-v2';
    if (liveMemo.get(event.id)!==stamp) {
      const prev=revisions.at(-1);
      if (latest.fallback && prev && ms(latest.checkedAt)<=ms(prev.at)) return revisions;
      const data={...latest,lineupWatch:mergeWatch(prev?.liveData.lineupWatch,latest.lineupWatch),updates:currentReports(prev?.liveData.updates,latest.updates,ms(latest.checkedAt))};
      const {context,engine:computedEngine,...observation}=computeProjection(data,news);
      if ((!prev || ms(observation.at)>=ms(prev.at)) && observation.signature!==prev?.signature) {
        observation.label=prev?'Pregame revision':'Original pregame forecast';
        if (prev) {
          observation.changes=reportChanges(prev,observation);
          observation.summaries=observation.changes.slice(0,4).map(({row})=>row.player?row.player+' · '+(STATUS[row.status]??row.status):row.type);
          if (!observation.summaries.length) observation.summaries=['Refreshed matchup inputs'];
        }
        persistForecasts([observation]);
        revisions.push(observation);
      }
      liveMemo.set(event.id,stamp);
    }
  }
  if((!revisions.length||revisions.at(-1).baseline)&&ms(event.start)>Date.now()){
    const baseline=catalogSoccerBaseline(event);
    if(baseline&&(!revisions.length||ms(baseline.at)>=ms(revisions.at(-1).at)&&baseline.signature!==revisions.at(-1).signature)){persistForecasts([baseline]);revisions.push(baseline);}
  }
  return revisions;
}

const matchupTabs={analysis:'Match analysis',odds:'Odds comparison',history:'History'};
function matchDetails(content,extra=''){
  const tabs=Object.entries(matchupTabs).map(([id,label])=>{
    const selected=state.tab===id;
    return '<button type="button" role="tab" id="match-tab-'+id+'" data-action="tab" data-id="'+id+
      '" class="'+(selected?'active':'')+'" aria-selected="'+selected+'" tabindex="'+(selected?'0':'-1')+'">'+label+'</button>';
  }).join('');
  return '<div class="detail-nav"><div class="detail-tabs matchup-tabs" role="tablist" aria-label="Matchup details">'+tabs+
    '</div>'+extra+'</div><div class="detail-panels" role="tabpanel" aria-labelledby="match-tab-'+state.tab+'" tabindex="0">'+content+'</div>';
}

function soccerOpeningDetails(event, at, row) {
  if(event.sport!=='soccer')return '';
  const f=row?.forecast?.openingGoal??openingForecast(event,at??new Date().toISOString());
  return openingHistoryPanel(event,goalSeasons.get(event.id)==='previous',at,f,row?.liveData?.history)+soccerStandingsPanel(event);
}

function liveMatch(event) {
  fetchMatch(event);
  refreshOpeningHistory(event,refreshForecastView);
  refreshStandings(event,refreshForecastView);
  if(event.catalogMatch)checkSoccerForecastLeague(event.league);
  const latest = details.get(event.id);
  const revisions=liveRevisions(event);
  const row=revisions.find(r=>r.key===state.revision)??revisions.at(-1);
  const attempt=errors.get('detail/'+event.id);
  const panel=pregamePanel(event,revisions,latest??(row?.baseline?{...row.liveData,fallback:true}:null),attempt);
  if(!row){
    const known=event.home.name+' vs '+event.away.name+' · '+ph(event.start)+' PHT';
    const title=event.providerId&&!attempt?'Loading matchup data':'Forecast unavailable';
    const message=attempt?'The source check failed. Formline will retry automatically.':event.providerId?
      'Checking recent results and availability before forecasting.':'This fixture has no matching forecast source yet.';
    return '<section class="card card-pad"><h2>'+e(known)+'</h2>'+empty(title,message)+'</section>'+
      openingGoalPanel(event,null,[],latest,attempt)+soccerOpeningDetails(event)+
      playerStatusPanel(event,latest,revisions,attempt)+
      (event.providerId?panel:'');
  }
  const data=row.liveData;
  const subject=data.event, model=createEngine({events:[subject,...data.history],updates:data.updates,leagues:data.leagues});
  const displayAt=iso(Math.max(ms(row.at),ms(data.checkedAt)));
  const context=model.context(subject,displayAt);
  let board=event.catalogMatch?soccerBoardCheck(event.league):boards.get(event.league);
  const catalogRecord=catalogSoccerPriceEvidence(subject,event.catalogMatch);
  const record=catalogRecord??matchPhFixture(subject,board);
  const boardTime=catalogRecord?.checkedAt??board?.checkedAt;
  if (record?.quotes.length && !board?.failedAt && ms(boardTime)<ms(event.start) && recordedBoards.get(event.id)!==boardTime) {
    recordedBoards.set(event.id,boardTime);
    const entry={...board,checkedAt:boardTime,fixtures:[record],catalog:Boolean(catalogRecord)};
    const key=event.id+'|'+record.quotes.map(q=>[quoteKey(q),q.status,Object.values(q.prices).join('/')].join(':')).join(',');
    workspace.phRecords??={};
    if(!workspace.phRecords[key]){
      workspace.phRecords[key]=entry;
      access(stored=>({...stored,phRecords:{...stored.phRecords,[key]:entry}})).catch(()=>notice('Could not save the Philippine quote history.'));
    }
  }
  if (ms(event.start)<=Date.now() || stopped.has(event.id)) {
    board=Object.entries(workspace.phRecords??{}).filter(([k])=>k.startsWith(event.id+'|')).map(([,v])=>v)
      .sort((a,b)=>ms(b.checkedAt)-ms(a.checkedAt))[0]??board;
  }
  const prices=pricePanel(subject,row.forecast,board,workspace.catalog.odds.filter(q=>q.eventId===event.id),state.quote,
    state.tab==='odds',errors.get('book/'+event.league),catalogRecord??(board?.catalog?board.fixtures[0]:null));
  const listing=event.catalogMatch?{checkedAt:event.catalogMatch.checkedAt}:listings.get(event.league);
  const scope=event.catalogMatch?'<p class="source-line">'+(catalogRecord?'Listed on 1xBet Philippines':'Philippine listing unverified')+'</p>':'';
  const analysis=()=>quick(subject,row.forecast)+analysisPanel(subject,row.forecast,context,model.scenarios(subject,displayAt))+recentSoccerPlayers(subject,context);
  const playerData=state.revision?data:latest??data;
  return hero(subject,(event.leagueLabel??engine.profiles[event.league]?.label)+' · Pregame',row.forecast,
    {lineups:forecastLineups(subject,playerData)})+scope+impact(subject,playerData,state.revision?revisions.filter(x=>ms(x.at)<=ms(row.at)):revisions,comparison)+
    (listing?.fallback?'<p class="source-line">Saved schedule · '+e(ph(listing.checkedAt))+' PHT. Refresh unavailable.</p>':'')+
    openingGoalPanel(subject,row,revisions,latest,attempt)+soccerOpeningDetails({ ...event, ...subject },state.revision?row.at:undefined,row)+panel+reasonPanel(subject,row)+
    playerStatusPanel(subject,playerData,revisions,attempt)+
    (state.tab!=='odds'?prices:'')+tracePanel({...row,liveData:data},latest,attempt,listing)+
    matchDetails(state.tab==='odds'?prices:state.tab==='history'?historyPanel(subject,revisions,row):analysis());
}

function matchMarkup(event) {
  if(event?.openingReplay){
    const forecast=openingForecast(event,openingReplayAt);
    return '<section class="card card-pad"><h2>'+e(event.home.name+' vs '+event.away.name)+'</h2><p>Pregame replay · '+e(ph(event.start))+' PHT</p></section>'+
      openingGoalPanel(event,{forecast:{openingGoal:forecast}})+soccerOpeningDetails(event,openingReplayAt);
  }
  if(event?.catalogMatch || event?.providerId)return liveMatch(event);
  if (!event) return '<div class="card card-pad">' + empty(state.mode === 'upcoming' ? 'No upcoming matchup' : 'Select a replay',
    state.mode === 'upcoming' ? 'The schedule covers today and the next seven days in Philippine time. Only named, scheduled participants appear.' :
      'Choose a sport and find a dated matchup in the archive.', state.mode === 'upcoming' ?
      '<button class="button primary" data-action="new-event">+ Add event</button>' : '') + '</div>';
  const { revisions, pending } = snapshots(event);
  const selected = revisions.find(row => row.key === state.revision) ?? revisions.at(-1);
  persistForecasts(pending);
  if (!selected) return '<div class="card card-pad">' + empty('Forecast pending', 'The matchup’s known-at time is still in the future.') + '</div>';
  const forecast = selected.forecast;
  const ctx = engine.context(event, selected.at);
  const replayRevisions=state.mode==='replay'?revisions.map(revision=>({
    ...revision,liveData:{event,updates:currentReports([],engine.context(event,revision.at).updates,ms(revision.at))}
  })):[];
  for(let i=1;i<replayRevisions.length;i++){
    replayRevisions[i].changes=reportChanges(replayRevisions[i-1],replayRevisions[i]);
  }
  const replayPanel=replayRevisions.length?pregamePanel(event,replayRevisions,null,null,{replay:true}):'';
  const content = state.tab === 'analysis' ? analysisPanel(event, forecast, ctx, engine.scenarios(event, selected.at)) :
    state.tab === 'odds' ? oddsPanel(event, forEvent(event), state.quote, engine, forecast) : historyPanel(event, revisions, selected);
  return hero(event, engine.profiles[event.league].label+(state.mode==='replay'?' · Historical replay':''), forecast) + replayPanel + quick(event, forecast) + finalResult(event, forecast) +
    (event.sport==='soccer'?openingHistoryPanel(event,goalSeasons.get(event.id)==='previous',selected.at,forecast.openingGoal):'') +
    matchDetails(content,'<label class="revision-control">Forecast revision' +
    '<select id="revision-select">' + [...revisions].reverse().map((rev, index) => '<option value="' + e(rev.key) +
      '"' + (rev.key === selected.key ? ' selected' : '') + '>' + (index === 0 ? 'Latest' : e(rev.label)) + ' · ' +
      e(ph(rev.at)) + '</option>').join('') + '</select></label>');
}

function dashboard() {
  const catalog=upcomingSoccer()?soccerForecastCatalog(forecastLeague()):null;
  const rows = fixtures(catalog);
  renderedFixtures=rows;
  selectFixture(rows);
  const selected=currentEvent(rows);
  const leagueRows=new Map();
  for(const event of fixtures(catalog,{unfiltered:true})){
    const row=leagueRows.get(event.league)??{name:event.leagueLabel??engine.profiles[event.league]?.label??event.league,count:0};
    row.count++;
    leagueRows.set(event.league,row);
  }
  for(const c of catalog?.leagues??[]){
    if(!leagueRows.has(c.id))leagueRows.set(c.id,{name:c.name,count:catalog.checked.has(c.id)?0:null});
  }
  if(catalog&&!leagueRows.has('EPL'))leagueRows.set('EPL',{name:'Premier League',count:listings.has('EPL')?0:null});
  const registered=forecastLeague();
  if(registered&&!leagueRows.has(registered)){
    leagueRows.set(registered,{name:engine.profiles[registered]?.label??registered,count:null});
  }
  const choices=[['','All competitions'],...[...leagueRows].sort(([,a],[,b])=>a.name.localeCompare(b.name))
    .map(([id,row])=>[id,row.name+(row.count==null?'':' ('+row.count+')')])];
  const leagues='<div class="forecast-league"><label for="forecast-league">Competition</label><select id="forecast-league">'+
    choices.map(([id,name])=>'<option value="'+e(id)+'"'+(id===registered?' selected':'')+'>'+e(name)+'</option>').join('')+
    '</select></div>'+(catalog?soccerScheduleStatus(catalog):'');
  const links=state.mode==='replay'?(state.sport==='soccer'?'<p><a href="?openingReplay=psv-atletico#forecasts">PSV–Atlético five-minute replay</a></p>':
    '<p><a href="?replay=nba-401705070#forecasts">See a pregame update in Replay</a>. <a href="./availability-replay.html">Compare the Haliburton sources</a>.</p>'):'';
  return '<div class="page-head"><div><h1>Game forecasts</h1>'+links+'</div>' +
    '<span class="tag green"><span class="state-dot"></span>' + (state.mode === 'replay' ? 'Historical replay' : 'Upcoming fixtures') +
    '</span></div>' + sportTabs() + '<div class="split' + (state.sport === 'soccer' ? ' soccer-forecast-layout' : '') +
    '"><section class="card fixtures"><div class="card-heading"><h2>Matchups</h2>' +
    small(state.mode==='upcoming' ? 'Philippine time' : engine.profiles[currentEvent()?.league]?.label ?? 'All leagues') + '</div><div class="segment" aria-label="Fixture mode">' +
    ['upcoming','replay'].map(mode => '<button class="' + (mode === state.mode ? 'active' : '') + '" data-action="mode" data-id="' +
      mode + '" aria-pressed="' + (mode === state.mode) + '">' + (mode === 'replay' ? 'Replay' : 'Upcoming') + '</button>').join('') +
    '</div>'+leagues+'<input class="fixture-search" id="fixture-search" type="search" placeholder="Find a team or league" aria-label="Find a team or league" value="' +
    e(state.query) + '"><div class="fixture-list" id="fixture-list">' + fixtureList(rows,catalog) + '</div><p class="fixture-foot" id="fixture-foot">' +
    listHint(rows,catalog) + '</p></section><section class="match" id="match" aria-label="Selected matchup">' + matchMarkup(selected) + '</section></div>';
}

function render() {
  if (!ready) return;
  for (const link of document.querySelectorAll('.side-nav a')) {
    if (link.dataset.page === state.page) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  document.querySelector('#breadcrumb').textContent = pages[state.page];
  document.querySelector('#rail-mode').textContent = state.mode === 'replay' ? 'Historical replay' : 'Upcoming fixtures';
  document.querySelector('#rail-caption').textContent = state.mode === 'replay' ? 'Dated, real events' : 'Today + 7 days · PHT';
  if(['home','picks','results'].includes(state.page)){pickPage(main,state.page,notice);return}
  const playerSearch=rememberPlayerStatus(main);
  main.innerHTML = state.page === 'competitions' ? catalogView() : state.page === 'forecasts' ? dashboard() : state.page === 'accuracy' ? reportView(report, state.league, lateReport) : dataView(workspace);
  connectPlayerStatus(main,playerSearch);
  announcePregame(main,document.querySelector('#pregame-announcement'));
  if (state.page === 'accuracy') drawCalibration(document.querySelector('#calibration-chart'), report, state.league);
}

function dialogFrame(title, body) {
  if (dialog.open) dialog.close();
  dialog.innerHTML = '<div class="dialog-head"><h2 id="dialog-title">' + e(title) +
    '</h2><button class="button small" data-action="close" aria-label="Close dialog">×</button></div>' + body;
  dialog.showModal();
}

const input = (name, label, settings = {}) => '<label class="' + (settings.wide ? 'wide' : '') + '">' + e(label) +
  '<input class="text-input" name="' + name + '" type="' + (settings.type ?? 'text') + '" ' +
  (settings.required === false ? '' : 'required ') + (settings.min !== undefined ? 'min="' + settings.min + '" ' : '') +
  (settings.step ? 'step="' + settings.step + '" ' : '') + (settings.value ? 'value="' + e(settings.value) + '" ' : '') + '></label>';
const entryError = '<div class="form-error" id="form-error" role="alert"></div>';
const submit = label => '<button type="submit" class="button primary">' + label + '</button>';
const option = (value, name = value) => '<option value="' + e(value) + '">' + e(name) + '</option>';
const select = (name, label, options) => '<label>' + e(label) + '<select name="' + name + '">' + options + '</select></label>';

function importDialog() {
  if (!ready) return;
  dialogFrame('Import data', '<p class="muted">Upload a Formline CSV, a JSON data bundle, or a workspace export. ' +
    'Keep source names and offset timestamps with each update and quote.</p><form id="import-form">' +
    '<label class="drop"><strong>Choose a file</strong><input name="datafile" type="file" accept=".csv,.json" required></label>' +
    entryError + '<div class="toolbar">' + submit('Import file') +
    '<button class="button" type="button" data-action="template">Download CSV template</button></div></form>');
}

function newEventDialog() {
  const leagues = Object.entries(engine.profiles).sort(([, a], [, b]) => Number(state.sport === b.sport) - Number(state.sport === a.sport));
  dialogFrame('Add a fixture', '<p class="muted">Enter the scheduled start in Philippine time. Use the same team or player IDs on later imports so their history carries over.</p>' +
    '<form id="event-form"><div class="form-grid">' + select('league', 'League', leagues.map(([key, profile]) => option(key, profile.label)).join('')) +
    input('start', 'Scheduled start (PHT)', { type: 'datetime-local' }) + input('home', 'Home / player 1') + input('away', 'Away / player 2') +
    input('homeId', 'Home / player 1 ID', { required: false }) + input('awayId', 'Away / player 2 ID', { required: false }) +
    input('venue', 'Venue', { required: false }) + input('knownAt', 'Matchup known since (PHT)', { type: 'datetime-local', required: false }) +
    input('source', 'Schedule source') + input('sourceURL', 'Schedule URL', { type: 'url', required: false }) +
    '</div><div id="event-extra" class="form-grid"></div>' + entryError + submit('Save fixture') + '</form>');
  conditionalEventFields();
}

function conditionalEventFields() {
  const form = dialog.querySelector('#event-form');
  const sport = engine.profiles[form.elements.league.value].sport;
  const extra = dialog.querySelector('#event-extra');
  if (sport === 'tennis') extra.innerHTML = select('surface', 'Surface', ['Hard','Clay','Grass','Carpet'].map(surface => option(surface)).join('')) +
    select('bestOf', 'Format', option('3', 'Best of three') + option('5', 'Best of five')) +
    select('decidingBreaker', 'Deciding tiebreak', option('7', '7 points at 6–6') + option('10', '10 points at 6–6'));
  else if (sport === 'soccer') extra.innerHTML = select('knockout', 'Match type', option('false', 'League / group stage') +
    option('true', 'Knockout, extra time then penalties') + option('direct', 'Knockout, direct penalties')) +
    select('neutral', 'Venue advantage', option('false', 'Home venue') + option('true', 'Neutral venue'));
  else if (sport === 'nfl') extra.innerHTML = select('phase', 'NFL phase', option('regular', 'Regular season') + option('postseason', 'Playoffs')) +
    select('indoor', 'Venue type', option('false', 'Outdoor / open roof') + option('true', 'Indoor / closed roof')) +
    select('neutral', 'Venue advantage', option('false', 'Home venue') + option('true', 'Neutral venue'));
  else extra.innerHTML = select('neutral', 'Venue advantage', option('false', 'Home venue') + option('true', 'Neutral venue'));
}

function oddsDialog() {
  refresh();
  const event = currentEvent();
  if (!event) return;
  const markets = listedMarkets[event.sport].filter(market => market !== 'qualify' || event.knockout);
  dialogFrame('Add sportsbook odds', '<p class="muted">' + e(event.home.name + ' vs ' + event.away.name) +
    '. Enter every outcome as it appeared in one snapshot.</p><form id="odds-form"><div class="form-grid">' +
    select('book', 'Sportsbook', option('1xBet') + option('Other')) +
    input('other', 'Sportsbook name', { required: false }) +
    input('at', 'Quote time (PHT)', { type: 'datetime-local', step: '1' }) +
    select('market', 'Market', markets.map(market => option(market, MARKET_LABELS[market])).join('')) +
    input('source', 'Quote source') + input('sourceURL', 'Source URL', { type: 'url', required: false }) +
    '</div><div id="prices" class="form-grid"></div>' + entryError + submit('Save quote') + '</form>');
  conditionalOddsFields();
  toggleBookName();
}

function toggleBookName() {
  const form = dialog.querySelector('#odds-form');
  const field = form.elements.other;
  field.closest('label').style.display = form.elements.book.value === 'Other' ? '' : 'none';
  field.required = form.elements.book.value === 'Other';
}

function rules(event, market) {
  if (market === 'h2h') {
    if (event.sport === 'nfl' && event.phase !== 'postseason') return ['incl_ot','incl_ot_3way'];
    if (event.sport === 'tennis') return ['tennis_completed','tennis_one_set','tennis_retire_refund'];
    return [mainMarket(event).rule];
  }
  if (market === 'prop') return ['player_action'];
  if (market === 'qualify') return ['qualify'];
  if (market === 'total' && event.sport === 'tennis') return ['tennis_completed','tennis_determined'];
  return [mainMarket(event).rule];
}

function conditionalOddsFields(previousRule) {
  const form = dialog.querySelector('#odds-form');
  const event = currentEvent();
  const market = form.elements.market.value;
  const allowed = rules(event, market);
  const rule = allowed.includes(previousRule) ? previousRule : allowed[0];
  const playerStats = event.sport === 'basketball' ? ['points','rebounds','assists'] : ['passing','rushing','receiving'];
  const options = outcomes(event, { market, rule, stat: playerStats[0] });
  dialog.querySelector('#prices').innerHTML =
    select('rule', 'Settlement', allowed.map(key => option(key, RULE_LABELS[key])).join('')) +
    (['total','spread','prop'].includes(market) ? input('line', market === 'spread' ? 'Home handicap (e.g. −3.5)' : 'Line', { type: 'number', step: '0.5' }) : '') +
    (market === 'prop' ? input('player', 'Player name') + select('stat', 'Stat', playerStats.map(stat => option(stat, STAT_LABELS[stat])).join('')) : '') +
    options.map(side => input('price-' + side, selectionLabel(event, side) + ' decimal odds', { type: 'number', step: 'any', min: '1.00001' })).join('');
  form.elements.rule.value = rule;
}

async function importBundle(incoming, transferred = null) {
  await loadArchive();
  workspace = await access(stored => {
    const catalog = addBundle(base, stored.catalog, incoming);
    const snapshots = { ...stored.snapshots };
    // Imported forecasts are workspace exports; maintain the first saved observation under each key.
    const byId = new Map([...base.events, ...catalog.events].map(event => [event.id, event]));
    for (const row of Object.values(transferred ?? {})) {
      const event = byId.get(row?.eventId);
      if (event && typeof row.key === 'string' && Number.isFinite(ms(row.at)) && ms(row.at) < ms(event.start) &&
          (!event.knownAt || ms(row.at) >= ms(event.knownAt)) && row.forecast?.probability && row.forecast?.expected &&
          row.forecast?.detail && row.forecast?.players && Array.isArray(row.forecast?.features) &&
          row.key.startsWith(row.eventId + '|')) snapshots[row.key] ??= row;
    }
    return { ...stored, catalog, snapshots };
  });
  refresh();
  const touched = new Set([...incoming.events.map(row => row.id), ...incoming.updates.map(row => row.eventId),
    ...incoming.odds.map(row => row.eventId)]);
  for (const id of touched) {
    const event = bundle.events.find(row => row.id === id);
    if (event && !event.providerId && event.startPrecision !== 'tournament') persistForecasts(snapshots(event).pending);
  }
}

const listParts = incoming => ({ ...incoming, events: incoming.events ?? [], updates: incoming.updates ?? [], odds: incoming.odds ?? [] });

document.addEventListener('submit', async submitEvent => {
  const form = submitEvent.target;
  if (!dialog.contains(form)) return;
  submitEvent.preventDefault();
  const button = form.querySelector('[type=submit]');
  button.disabled = true;
  const raw = new FormData(form);
  const f = name => String(raw.get(name) ?? '').trim();
  const toPHT = name => f(name) + '+08:00';
  try {
    if (form.id === 'import-form') {
      const file = raw.get('datafile');
      if (!file?.size) throw new Error('Select a CSV or JSON file.');
      const text = await file.text();
      const decoded = file.name.toLowerCase().endsWith('.csv') ? bundleFromCSV(text) : JSON.parse(text);
      const incoming = listParts(decoded.catalog ?? decoded);
      await importBundle(incoming, decoded.catalog ? decoded.snapshots : null);
      const recent = incoming.events.find(row => ms(row.start) > Date.now() && !row.result) ?? incoming.events[0];
      if (recent && state.page === 'forecasts') {
        state.sport = recent.sport;
        state.mode = ms(recent.start) > Date.now() && !recent.result ? 'upcoming' : 'replay';
        state.query = '';
        openEvent(recent.id);
      }
      notice('Imported ' + incoming.events.length + ' events, ' + incoming.updates.length + ' updates and ' + incoming.odds.length + ' quotes.');
    }
    if (form.id === 'event-form') {
      const profile = engine.profiles[f('league')];
      const start = toPHT('start');
      if (ms(start) <= Date.now()) throw new Error('Choose a future start for manual scheduling. Dated replays can be imported.');
      const event = {
        id: f('league').toLowerCase() + '-' + slug(f('home') + '-' + f('away')) + '-' + ms(start),
        sport: profile.sport, league: f('league'), start, knownAt: f('knownAt') ? toPHT('knownAt') : iso(Date.now()), venue: f('venue') || undefined,
        home: { name: f('home'), id: f('homeId') || undefined }, away: { name: f('away'), id: f('awayId') || undefined },
        source: { name: f('source'), url: f('sourceURL') || undefined },
        neutral: f('neutral') === 'true' || profile.sport === 'tennis', knockout: ['true','direct'].includes(f('knockout')),
        directPenalties: f('knockout') === 'direct', phase: f('phase') || undefined, indoor: f('indoor') === 'true',
        surface: f('surface') || undefined, bestOf: +f('bestOf') || undefined, decidingBreaker: +f('decidingBreaker') || undefined
      };
      await importBundle(listParts({ events: [event] }));
      state.mode = 'upcoming';
      state.sport = event.sport;
      state.query = '';
      openEvent(event.id);
      location.hash = 'forecasts';
      notice('Fixture added and pregame forecast saved.');
    }
    if (form.id === 'odds-form') {
      const event = currentEvent();
      const quote = { eventId: event.id, at: toPHT('at'), bookmaker: f('book') === 'Other' ? f('other') : f('book'),
        market: f('market'), rule: f('rule'), line: f('line') ? +f('line') : undefined, player: f('player') || undefined,
        stat: f('stat') || undefined, source: { name: f('source'), url: f('sourceURL') || undefined } };
      quote.prices = Object.fromEntries(outcomes(event, quote).map(side => [side, Number(f('price-' + side))]));
      await importBundle(listParts({ odds: [quote] }));
      state.tab = 'odds';
      state.quote = quoteKey(quote);
      notice('Saved the complete sportsbook snapshot.');
    }
    dialog.close();
    render();
  } catch (error) {
    dialog.querySelector('#form-error').textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

document.addEventListener('click', click => {
  const button = click.target.closest('[data-action]');
  if (!button) return;
  const { action, id } = button.dataset;
  if (action === 'close') { dialog.close(); return; }
  if (!ready) return;
  if (action === 'import') { importDialog(); return; }
  if (action === 'odds') { oddsDialog(); return; }
  if (action === 'new-event') { newEventDialog(); return; }
  if (action === 'template') { download('formline-import.csv', encodeCSV(templateHeaders, []), 'text/csv'); return; }
  if (action === 'export') { download('formline-workspace.json', JSON.stringify(workspace, null, 2), 'application/json'); return; }
  if (action === 'event-export') {
    const event = currentEvent();
    const latest=Object.values(workspace.snapshots).filter(r=>r.eventId===event.id && r.liveData).sort((a,b)=>ms(b.at)-ms(a.at))[0];
    const quoteHistory=Object.entries(workspace.phRecords??{}).filter(([k])=>k.startsWith(event.id+'|')).map(([,v])=>v);
    const verified=catalogSoccerPriceEvidence(event,event.catalogMatch)??matchPhFixture(event,boards.get(event.league));
    const records = { event:latest?.liveData.event??event, philippineBoardHistory:quoteHistory, updates: latest?.liveData.updates??engine.changes.get(event.id)??[], odds: [...(verified?.quotes??[]),...forEvent(event)],
      forecasts: Object.values(workspace.snapshots).filter(row => row.eventId === event.id) };
    download(event.id + '.json', JSON.stringify(records, null, 2), 'application/json');
    return;
  }
  if (action === 'sport') {
    linkedGame='';
    linkedSoccerFixture='';
    state.sport = id;
    state.query = '';
    openEvent();
  }
  if (action === 'mode') {
    linkedSoccerFixture='';
    if(id==='replay') loadArchive().catch(()=>{});
    state.mode = id; state.query = ''; openEvent();
  }
  if (action === 'sport'||action === 'mode') refreshSoccerSources();
  if (action === 'fixture') {
    linkedSoccerFixture='';
    openEvent(id);
    if(upcomingSoccer())checkSoccerForecastLeague(id.split('|')[0]);
  }
  if(action==='retry-schedule'||action==='pregame-check'&&/^(eg|bl3|as|stv|fm)-/.test(currentEvent()?.providerId)){
    if(!retrySchedule(action==='retry-schedule'?id:currentEvent().league))notice('Schedule checks are available every two minutes.');
    return;
  }
  if (action === 'pregame-check') {
    if(fetchMatch(currentEvent(),true)){
      button.textContent='Checking…';
      button.disabled=true;
    }else notice('A provider check is already in progress or was requested recently.');
    return;
  }
  if (action === 'goal-season') {
    goalSeasons.set(state.eventId,id);
    refreshForecastView();
    return;
  }
  if (action === 'standings-refresh') {
    if (button.getAttribute('aria-disabled') === 'true') return;
    if (refreshStandings(currentEvent(),refreshForecastView,true)) refreshForecastView();
    else notice('A standings check is already in progress or was requested recently.');
    return;
  }
  if (action === 'jump-player-status') {
    const heading=document.querySelector('#player-status-heading');
    heading?.focus({preventScroll:true});
    heading?.scrollIntoView({block:'start'});
    return;
  }
  if (action === 'tab') state.tab = id;
  if (action === 'revision') state.revision = id;
  if (action === 'report-league') state.league = id;
  if (action === 'soccer-goal-validation') {
    const section = document.querySelector('#soccer-goal-validation');
    section?.focus({ preventScroll: true });
    section?.scrollIntoView({ block: 'start' });
    return;
  }
  if (action === 'save-now') {
    const event = currentEvent();
    if (event.providerId) return notice('Pregame revisions are saved automatically when the forecast changes.');
    const now = Date.now();
    if (ms(event.start) <= now) return notice('The event has started.');
    persistForecasts(snapshots(event, iso(now)).pending);
    state.revision = '';
    notice('Saved a new pregame forecast.');
  }
  render();
  const retained = [...document.querySelectorAll('[data-action]')].find(node => node.dataset.action === action && node.dataset.id === id);
  retained?.focus({ preventScroll: true });
});

document.addEventListener('input', inputEvent => {
  if (inputEvent.target.id !== 'fixture-search') return;
  state.query = inputEvent.target.value;
  const catalog=upcomingSoccer()?soccerForecastCatalog(forecastLeague()):null;
  const rows = fixtures(catalog);
  renderedFixtures=rows;
  const before = state.eventId;
  selectFixture(rows);
  document.querySelector('#fixture-list').innerHTML = fixtureList(rows,catalog);
  document.querySelector('#fixture-foot').textContent = listHint(rows,catalog);
  if (before !== state.eventId) {
    const match=document.querySelector('#match');
    match.innerHTML=matchMarkup(currentEvent(rows));
    connectPlayerStatus(match);
  }
});

document.addEventListener('change', change => {
  const node = change.target;
  if (node.id === 'forecast-league') {
    linkedSoccerFixture='';
    state.forecastLeagues[leagueFilterKey()]=node.value;
    openEvent();
    refreshSoccerSources();
    render();
    main.querySelector('#forecast-league')?.focus({preventScroll:true});
  }
  if (node.id === 'revision-select') { state.revision = node.value; render(); document.querySelector('#revision-select')?.focus(); }
  if (node.id === 'live-market') { state.quote=node.value; render(); }
  if (node.id === 'quote-select') { state.quote = node.value; render(); document.querySelector('#quote-select')?.focus(); }
  if (node.form?.id === 'odds-form' && ['market','rule'].includes(node.name)) conditionalOddsFields(node.name === 'rule' ? node.value : undefined);
  if (node.form?.id === 'odds-form' && node.name === 'book') toggleBookName();
  if (node.form?.id === 'event-form' && node.name === 'league') conditionalEventFields();
});

let archiveLoad;
async function loadArchive() {
  if (!archiveLoad) archiveLoad=load('./data/replay.json').then(data=>{
    archive=data; refresh(); render();
  }).catch(error=>{archiveLoad=null; notice('Replay data could not be loaded.'); throw error;});
  return archiveLoad;
}
function refreshCatalog({preserve=true}={}){
  if(!ready || state.page!=='competitions')return;
  if(!main.querySelector('#catalog-toolbar')){render();return;}
  const active=main.contains(document.activeElement)?document.activeElement:null;
  const statusFocused=active?.matches('#cat-board-details > summary');
  const template=document.createElement('template');
  template.innerHTML=catalogView();
  for(const id of ['cat-country','cat-comp']){
    const current=main.querySelector('#'+id),next=template.content.querySelector('#'+id);
    if(preserve&&active===current)continue;
    const value=next.value;
    if(current.innerHTML!==next.innerHTML)current.replaceChildren(...next.children);
    if(current.value!==value)current.value=value;
  }
  const query=main.querySelector('#cat-query'),nextQuery=template.content.querySelector('#cat-query');
  if(query.value!==nextQuery.value)query.value=nextQuery.value;

  for(const id of ['catalog-sports','catalog-actions','catalog-tabs']){
    const current=main.querySelector('#'+id),next=template.content.querySelector('#'+id);
    if(current.innerHTML!==next.innerHTML)current.replaceWith(next);
  }
  const current=main.querySelector('#catalog-results'),next=template.content.querySelector('#catalog-results');
  const oldStatus=current.querySelector('#cat-board-details');
  const nextStatus=next.querySelector('#cat-board-details');
  if(oldStatus?.open&&nextStatus)nextStatus.open=true;
  if(current.innerHTML!==next.innerHTML){
    const key=element=>element.dataset.competition+'|'+element.dataset.game;
    const oldGames=Array.from(current.querySelectorAll('.cat-game'));
    const existing=new Map(oldGames.map(el=>[key(el),el]));
    const anchor=preserve?oldGames.find(el=>{
      const {top,bottom}=el.getBoundingClientRect();
      return bottom>0&&top<window.innerHeight;
    }):undefined;
    const top=anchor?.getBoundingClientRect().top;
    let retained;
    for(const el of next.querySelectorAll('.cat-game')){
      const old=existing.get(key(el));
      if(!old)continue;
      if(old===anchor)retained=old.innerHTML===el.innerHTML?old:el;
      if(old.innerHTML===el.innerHTML)el.replaceWith(old);
    }
    current.replaceChildren(...next.childNodes);
    if(retained){
      const delta=retained.getBoundingClientRect().top-top;
      if(Math.abs(delta)>1)window.scrollBy(0,delta);
    }
  }
  if(active && active!==document.activeElement){
    const data=Object.entries(active.dataset);
    const replacement=active.isConnected?active:statusFocused?nextStatus?.querySelector('summary'):
      data.length && active.matches('button')?Array.from(main.querySelectorAll('button'))
        .find(button=>data.every(([key,value])=>button.dataset[key]===value)):null;
    replacement?.focus({preventScroll:true});
  }
  renderCatalogMatch();
}
let contactedGame;
main.addEventListener('pointerdown',event=>{
  if(event.pointerType==='mouse' || !event.isPrimary || event.button!==0)return;
  const game=event.target.closest('.cat-game');
  if(!game)return;
  contactedGame=game;
  game.dataset.contact='';
});
function releaseGameContact(){
  if(!contactedGame)return;
  delete contactedGame.dataset.contact;
  contactedGame=null;
}
window.addEventListener('pointerup',releaseGameContact);
window.addEventListener('pointercancel',releaseGameContact);
window.addEventListener('blur',releaseGameContact);
for(const type of ['click','input','change'])main.addEventListener(type,ev=>{
 if(state.page==='competitions')catalogInteraction(ev.target,type);
});
main.addEventListener('keydown',event=>{
  const tab=event.target.closest('.matchup-tabs [role="tab"]');
  if(!tab||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
  event.preventDefault();
  const tabs=[...tab.parentElement.querySelectorAll('[role="tab"]')];
  const offset=event.key==='ArrowLeft'?-1:1;
  const next=event.key==='Home'?0:event.key==='End'?tabs.length-1:
    (tabs.indexOf(tab)+offset+tabs.length)%tabs.length;
  tabs[next].click();
});
main.addEventListener('focusout',event=>{
  if(event.target.matches('.cat-filters select'))queueMicrotask(()=>refreshCatalog());
});
function route() {
  const hash = location.hash.slice(1);
  if (hash === 'content') return;
  state.page = Object.hasOwn(pages, hash) ? hash : (linkLeague||linkCompetition||linkParams.get('sport')||replayLink||openingReplayLink?'forecasts':'home');
  refreshSoccerSources();
  if(state.page==='competitions')initCatalog(refreshCatalog,liveRevisions);
  render();
}

function refreshSoccerSources(){
  if(state.page!=='forecasts'||!upcomingSoccer()){updateSoccerForecasts(null);return;}
  updateSoccerForecasts({league:forecastLeague(),changed:refreshForecastView});
  checkSoccerForecastLeague(forecastLeague());
}

function refreshForecastView(){
  if(!ready||state.page!=='forecasts'||dialog.open)return;
  const oldMatch=state.eventId;
  const openDisclosures=new Set([...main.querySelectorAll('#match details[open]')]
    .map(node=>node.id||node.querySelector('summary')?.textContent));
  const list=main.querySelector('#fixture-list');
  const left=list?.scrollLeft??0, top=list?.scrollTop??0;
  const active=main.contains(document.activeElement)?document.activeElement:null;
  const pos=active?.id==='fixture-search'?active.selectionStart:null;
  render();
  main.querySelector('#fixture-list')?.scrollTo(left,top);
  if(oldMatch===state.eventId){
    for(const disclosure of main.querySelectorAll('#match details')){
      if(openDisclosures.has(disclosure.id||disclosure.querySelector('summary')?.textContent))disclosure.open=true;
    }
  }
  const focused=active?.id?document.getElementById(active.id):active?.dataset.action?
    [...main.querySelectorAll('[data-action]')].find(el=>el.dataset.action===active.dataset.action&&el.dataset.id===active.dataset.id):null;
  focused?.focus({preventScroll:true});
  if(pos!==null)focused?.setSelectionRange(pos,pos);
}

window.addEventListener('hashchange', route);
window.addEventListener('resize', () => {
  if (state.page === 'accuracy' && report) drawCalibration(document.querySelector('#calibration-chart'), report, state.league);
});

async function load(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error('Could not load ' + path);
  return response.json();
}

try {
  archive={events:[],updates:[],odds:[],leagues:[],featured:[]};
  [workspace,report,lateReport]=await Promise.all([access(),load('./data/backtest.json').catch(()=>null),load('./data/backtest-15.json').catch(()=>null)]);
  if(replayLink) await loadArchive();
  refresh();
  ready = true;
  startLive(()=>{
    refresh();
    if(state.page==='competitions'){tickCatalog();refreshCatalog();return;}
    refreshSoccerSources();
    refreshForecastView();
  });
  document.querySelector('.import-action').disabled = false;
  route();
  if (!main.querySelector('.page-head')) render();
  if (isMemoryOnly()) notice('Browser storage is unavailable. Export before closing this page.');
} catch (error) {
  main.innerHTML = empty('Could not load Formline', error.message, '<button class="button" onclick="location.reload()">Retry</button>');
} finally {
  main.setAttribute('aria-busy', 'false');
}
