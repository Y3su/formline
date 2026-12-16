import {e,ph,pct,soccerGoalSummary,sourceLink} from '../views.mjs';
import {scoreTable} from '../core/soccer.mjs';
import {sportNames,activeFixtures,joinCore,matchesQuery,searchable,unionCatalog,filterGroup,mergePriceEvidence,coreLeague,mergeSchedules} from './library.mjs';
import {computeProjection} from '../live/projection.mjs';
import {compare,mainMarket,marketModel,MARKET_LABELS,RULE_LABELS} from '../core/markets.mjs';
import {competitionProfiles,enrichCompetition,fallbackModelFixtures,majorSoccerAliases} from './models.mjs';
import {sameTournament} from '../live/ph-board.mjs';
import {quoteState} from '../live/panel.mjs';
import {listings,boards,details,errors,fetchMatch} from '../live/client.mjs';
import {announcePregame,pregamePanel} from '../live/pregame-panel.mjs';
import {openingGoalPanel} from '../live/opening-goal-panel.mjs';
import {playerStatusPanel,rememberPlayerStatus,connectPlayerStatus} from '../live/player-status-panel.mjs';
import {sortCatalog} from './discovery.mjs';
import {catalogSoccerEvent} from './soccer-forecast.mjs';
import { allSchedules as internationalSoccer,isIndependentSoccer} from './international-soccer.mjs';

const params=new URLSearchParams(location.search);
const matchDialog=document.querySelector('#catalog-match');
const matchContent=document.querySelector('#catalog-match-content');
const localDay=new Intl.DateTimeFormat('en-PH',{timeZone:'Asia/Manila',weekday:'short',day:'numeric',month:'short'});
const localTime=new Intl.DateTimeFormat('en-PH',{timeZone:'Asia/Manila',hour:'numeric',minute:'2-digit'});
const initialSport=Object.hasOwn(sportNames,params.get('sport'))?params.get('sport'):'basketball';
const state={sport:isIndependentSoccer(params.get('competition'))?'soccer':/^ph-(basketball|tennis|nfl|soccer)-\d+$/.exec(params.get('competition')??'')?.[1]??initialSport,country:'',competition:params.get('competition')??'',query:'',favorites:false,limit:30,tab:'games'};
let seed=null,modelData=null,domestic=null,priceEvidence=null,init,changed,loadError='';
let forecastView=null;
const responses=new Map(),next=new Map(),modelResponses=new Map(),modelNext=new Map();
const modelPending=new Set(), modelErrors=new Set(), modelAttempts=new Map();
const leagueResponses=new Map(),leagueNext=new Map(),loadingChecks=new Set();
let openGame=null;
let liveRevisions=()=>[];
const coreMemo=new WeakMap();
let history=[];
let matchAnchor, renderedMatch;
try{const saved=JSON.parse(localStorage.getItem('formline-competition-history')??'[]');if(Array.isArray(saved))history=saved;}catch{}
let favorites;
try{favorites=new Set(JSON.parse(localStorage.getItem('formline-favorite-competitions')??'[]'));}catch{favorites=new Set();}
const timestamp=(at,missing='No successful check')=>at&&Number.isFinite(Date.parse(at))?ph(at).replace(' · ',' at ')+' PHT':missing;
const safeLink=(name,url)=>sourceLink({name,url});
const option=(v,label,selected)=>'<option value="'+e(v)+'"'+(v===selected?' selected':'')+'>'+e(label)+'</option>';
const text=s=>Array.isArray(s)?s.join(' · '):String(s??'');
async function get(path,check=false,priority='auto'){
 const r=await fetch(path,{signal:AbortSignal.timeout(check?45000:30000),priority});
 if(!r.ok && !(check&&r.status===503))throw Error('HTTP '+r.status);
 return r.json();
}
function notify(){changed?.();forecastView?.changed();}
function loadCatalog(){
 if(!init){
   init=get('./data/competitions.json').then(data=>{seed={...data,competitions:unionCatalog(data.competitions,internationalSoccer)};loadSoccerSchedules();notify();}).catch(error=>{
     loadError=error.message;seed={competitions:internationalSoccer,sports:{}};notify();
   });
   for(const [path,apply] of [
     ['competition-models',d=>{modelData=d;}],
     ['ph-domestic',d=>{domestic=d;}],
     ['competition-prices',d=>{priceEvidence=d;}]
   ])get('./data/'+path+'.json').then(d=>{apply(d);notify();}).catch(()=>{});
 }
}
export function initCatalog(callback,revisions){
 changed=callback;
 liveRevisions=revisions;
 loadCatalog();
 refreshSport(state.sport);
 refreshLeague(state.competition);
 requestModel(state.competition);
 loadSoccerSchedules();
}

export function updateSoccerForecasts(view){
 forecastView=view;
 if(!view)return;
 loadCatalog();
 if(majorSoccerAliases.has(view.league))requestModel(view.league);
 loadSoccerSchedules();
}

export function checkSoccerForecastLeague(id){
 if(majorSoccerAliases.has(id)&&!isIndependentSoccer(id))checkFixtures(id,'soccer/'+id,leagueResponses,leagueNext,false);
}

export function soccerBoardCheck(id){
 const check=leagueResponses.get(id);
 if(!check)return null;
 return {checkedAt:check.lastSuccessAt,failedAt:check.ok?null:check.attemptedAt,sourceUrl:check.competition?.url};
}

export function soccerForecastCatalog(league){
 const leagues=mainRows('soccer',c=>majorSoccerAliases.has(c.id));
 const selected=league?leagues.filter(c=>c.id===league):leagues;
 const pending=selected.filter(c=>modelPending.has(c.id)||(!modelResponses.has(c.id)&&!modelErrors.has(c.id))).length;
 const failed=selected.filter(c=>modelErrors.has(c.id)&&!modelPending.has(c.id)).length;
 return {
   leagues,
   failure:league&&failed?scheduleFailure(league):null,
   loading:!seed||pending>0,
   pending,
   total:selected.length,
   failed,
   checked:new Set(leagues.filter(c=>modelResponses.has(c.id)&&!modelErrors.has(c.id)).map(c=>c.id)),
   catalogUnavailable:Boolean(loadError)
 };
}

function checkFixtures(key,path,target,due,retry){
 if(document.hidden||loadingChecks.has(key)||(!retry&&(due.get(key)??0)>Date.now()))return;
 loadingChecks.add(key);
 const started=new Date().toISOString();
 get('./api/catalog/'+path,true).then(result=>{
   if(typeof result.ok!=='boolean')throw Error('Invalid board response');
   target.set(key,{...target.get(key),...result});
   due.set(key,Date.parse(result.nextCheckAt)||Date.now()+120000);
 }).catch(()=>{
   target.set(key,{...target.get(key),ok:false,error:'Formline could not reach the board service',attemptedAt:started});
   due.set(key,Date.now()+120000);
 }).finally(()=>{loadingChecks.delete(key);notify();});
}

function refreshSport(sport,retry=false){checkFixtures(sport,sport,responses,next,retry);}
function refreshLeague(id,retry=false){
 if(id&&!isIndependentSoccer(id))checkFixtures(id,state.sport+'/'+encodeURIComponent(id),leagueResponses,leagueNext,retry);
}
function scheduleFailure(id){
 const key=competitionProfiles.find(p=>p.competitionId===id||p.path?.startsWith('football/'+id.split('-').at(-1)+'-'))?.id;
 const saved=modelResponses.get(id)?.modelData?.profiles?.[key]??modelData?.profiles?.[key];
 return {...modelAttempts.get(id),id,success:saved?.checkedAt,empty:saved?.fixtures?.length===0};
}
export function retrySchedule(id){
 if(!majorSoccerAliases.has(id)||modelPending.has(id))return false;
 const old=modelAttempts.get(id);
 if(old&&Date.now()-Date.parse(old.at)<120000)return false;
 modelNext.delete(id);
 requestModel(id,'high');
 notify();
 return true;
}
function requestModel(id,priority='auto'){
 if(!id || document.hidden || modelPending.has(id) || (modelNext.get(id)??0)>Date.now())return;
 modelNext.set(id,Date.now()+60*60000);
 modelPending.add(id);
 get('./api/competition-model/'+encodeURIComponent(id),false,priority).then(update=>{
   modelAttempts.set(id,{at:update.at??new Date().toISOString(),gap:update.gap});
   if(!update.modelData&&majorSoccerAliases.has(id))throw Error('Schedule source unavailable');
   modelErrors.delete(id);
   modelResponses.set(id,update);
   if(!majorSoccerAliases.has(id))notify();
 }).catch(()=>{
   if(!modelAttempts.get(id)?.gap)modelAttempts.set(id,{at:new Date().toISOString()});
   modelErrors.add(id);
   modelNext.set(id,Date.now()+5*60000);
 }).finally(()=>{
   modelPending.delete(id);
   loadSoccerSchedules();
   if(majorSoccerAliases.has(id))notify();
 });
}

function loadSoccerSchedules(){
 if(!seed||(!forecastView&&(state.sport!=='soccer'||state.tab==='history')))return;
 const league=forecastView?.league??state.competition;
 for(const c of seed.competitions){
   if(modelPending.size>=3)break;
   if(!majorSoccerAliases.has(c.id) || !forecastView&&state.country&&state.country!==c.country)continue;
   const background=league&&c.id!==league;
   requestModel(c.id,background?'low':'auto');
 }
}
export const tickCatalog=()=>{
 refreshSport(state.sport);
 refreshLeague(state.competition);
 requestModel(state.competition);
 loadSoccerSchedules();
 if(matchDialog.open && openGame){
   requestModel(openGame.competition);
   openGame.legacy??=mainRows().find(c=>c.id===openGame.competition)?.fixtures.find(f=>f.id===openGame.id)?.legacy;
   fetchMatch(openGame.legacy);
 }
};

function matchTrigger(game){
 return Array.from(document.querySelectorAll('[data-copen]')).find(node=>node.dataset.copen===game.id&&node.dataset.competition===game.competition);
}
function showMatch(id,competition,push){
 const c=mainRows().find(c=>c.id===competition);
 const g=c?.fixtures.find(f=>(f.id??f.url)===id);
 if(!g)return;
 if(push){
   matchAnchor={y:window.scrollY,id,competition,top:matchTrigger({id,competition})?.getBoundingClientRect().top};
   window.history.pushState({...window.history.state,formlineMatch:{id,competition}},'');
 }
 openGame={id,competition,legacy:g.legacy,fixture:g,context:c};
 renderCatalogMatch();
 if(!matchDialog.open)matchDialog.showModal();
 matchContent.scrollTop=0;
 requestModel(competition);
 fetchMatch(g.legacy);
}
function closeMatch(){
 if(!openGame)return;
 openGame=null;
 if(matchDialog.open)matchDialog.close();
 if(matchAnchor){
   const {y,top,...game}=matchAnchor;
   const trigger=matchTrigger(game);
   trigger?.focus({preventScroll:true});
   if(trigger&&Number.isFinite(top))window.scrollBy(0,trigger.getBoundingClientRect().top-top);
   else window.scrollTo(0,y);
   matchAnchor=null;
 }
}
function leaveMatch(){
 if(window.history.state?.formlineMatch)window.history.back();
 else closeMatch();
}
matchDialog.addEventListener('click',event=>{
 if(event.target.closest('[data-cback]'))leaveMatch();
 const button=event.target.closest('[data-cpregame-check]');
 if(button && (/^(eg|bl3|as|stv|fm)-/.test(openGame?.legacy?.providerId)?retrySchedule(openGame.legacy.league):fetchMatch(openGame?.legacy,true))){
   button.textContent='Checking…';
   button.disabled=true;
 }
});
matchDialog.addEventListener('cancel',event=>{event.preventDefault();leaveMatch();});
window.addEventListener('popstate',event=>{
 const match=event.state?.formlineMatch;
 if(match&&(!location.hash||location.hash==='#competitions')){
   matchAnchor={...match,y:window.scrollY};
   showMatch(match.id,match.competition,false);
 }else closeMatch();
});

function mainRows(sport=state.sport,include=()=>true){
 const update=responses.get(sport);
 const selected=c=>c.sport===sport&&include(c);
 const merged=unionCatalog((seed?.competitions??[]).filter(selected),(update?.competitions??[]).filter(selected));
 const result=[];
 for(const original of merged){
   const checked=leagueResponses.get(original.id)?.competition;
   const [entry]=unionCatalog([original],checked?[checked]:[]);
   let c={...entry,aliases:[...(entry.aliases??[]),...(majorSoccerAliases.get(entry.id)??[])],fixtures:activeFixtures(entry)};
   const live=modelResponses.get(c.id);
   const extra=(live?.domesticData??domestic)?.competitions?.find(d=>d.id===c.id);
   if(extra)c.supplement=extra;
   const data={profiles:{...modelData?.profiles,...live?.modelData?.profiles}};
   c=joinCore(mergePriceEvidence(enrichCompetition(c,data),priceEvidence),listings,boards);
   const supplemental=extra?activeFixtures(extra):[];
   c.fixtures=activeFixtures({...c,fixtures:mergeSchedules(c,[...supplemental,...independentFixtures(c,data)])});
   if(majorSoccerAliases.has(c.id)){
     c.fixtures=c.fixtures.map(f=>{
       if(!f.providerId||f.legacy)return f;
       const {catalogMatch,catalogLeague,...event}=catalogSoccerEvent(c,f);
       return {...f,legacy:event};
     });
   }
   result.push(c);
 }
 return result.sort(sortCatalog);
}
function independentFixtures(c,data){
 if(c.id==='ph-basketball-119253'){
   const next=(modelResponses.get(c.id)?.domesticData??domestic)?.checks?.find(x=>x.league==='PBA')?.nextScheduled;
   return next?[{...next,id:'pba-'+next.start,sourceName:'PBA official schedule',url:next.source,independent:true}]:[];
 }
 const league=coreLeague(c);
 if(c.listed===false&&!majorSoccerAliases.has(c.id))return [];
 const listing=listings.get(league);
 const events=listing?.events?.filter(event=>c.sport!=='tennis'||sameTournament(event,{competition:c.name}))??[];
 if(!events.length)return fallbackModelFixtures(c,data);
 return events.filter(event=>!event.result).map(event=>({
   id:event.id,home:event.home.name,away:event.away.name,start:event.start,legacy:event,
   aliases:[event.home.abbr,event.away.abbr,event.home.short,event.away.short],
   checkedAt:listing.checkedAt,url:event.source.url,sourceName:event.source.name,independent:true
 }));
}
const currentPrice=f=>(f.quotes??[]).some(q=>Number.isFinite(Date.parse(q.observedAt??q.at))&&quoteState(q)==='Observed');
const counts=c=>[c.fixtures.length,c.fixtures.filter(f=>f.projection||f.legacy).length,c.fixtures.filter(currentPrice).length];
const leagueHay=c=>searchable(c.name,c.country,c.tour,c.aliases);
const fHay=(c,f)=>searchable(leagueHay(c),f.home,f.away,Array.isArray(f.aliases)?f.aliases:Object.values(f.aliases??{}));
function star(c){return '<button type="button" class="cat-star" data-cfav="'+e(c.id)+'" aria-label="Favorite '+e(c.name)+'" aria-pressed="'+favorites.has(c.id)+'">'+(favorites.has(c.id)?'★':'☆')+'</button>';}
function coreProjection(g,saved){
 const data=details.get(g.legacy?.id);
 if(!data||data.event.start!==g.legacy.start)return null;
 if(!coreMemo.has(data)){
   try{coreMemo.set(data,computeProjection(data));}catch{coreMemo.set(data,null);}
 }
 const revision=saved??coreMemo.get(data);
 if(!revision)return null;
 const {forecast,reason,at}=revision, event=data.event;
 const swap=event.sport==='tennis' && searchable(event.home.name)===searchable(g.away);
 const probability=swap?{...forecast.probability,home:forecast.probability.away,away:forecast.probability.home}:forecast.probability;
 const {home,away}=event.sport==='soccer'?forecast.scores[0]:forecast.expected;
 return {home:swap?away:home,away:swap?home:away,probability,swap,forecast,event,sources:data.sources,
   inputs:forecast.features,reason,asOf:at,signature:revision.signature,
   rule:event.sport==='soccer'?'90 minutes plus stoppage time. Qualification is separate.':event.sport==='tennis'?'Best of '+event.bestOf+' sets. Completed match.':'Includes overtime.',
   markets:['Winner and projected score']};
}

function outcomeLabel(g,key){
 return g[key]??({draw:'Draw',over:'Over',under:'Under',yes:'Yes',no:'No'}[key]??key);
}
function marketRows(g,c,p,quotes){
 const market=mainMarket({sport:c.sport});
 const matchesMain=q=>q.market===market.market&&q.rule===market.rule;
 const quote=quotes.find(matchesMain)??quotes[0];
 const body=q=>{
   const spec=q??market;
   const keys=q?Object.keys(q.prices):c.sport==='soccer'?['home','draw','away']:['home','away'];
   let paired,model;
   if(p?.event&&!p.swap){
     try{
       paired=q?compare(p.event,p.forecast,q):null;
       model=paired?.model??marketModel(p.event,p.forecast,spec);
     }catch{}
   }
   const baseline=p&&matchesMain(spec)&&keys.every(key=>Number.isFinite(p.probability[key]));
   const actionable=baseline?keys.reduce((sum,key)=>sum+p.probability[key],0):0;
   const status=q?quoteState(q):g.quoteStatus==='suspended'?'Suspended':'Unavailable';
   const caption=[MARKET_LABELS[spec.market]??spec.market,spec.line??''].filter(z=>z!=='').join(' ');
   const rules=(RULE_LABELS[spec.rule]??spec.rule).replace(/ · ([a-z])/g,(_,letter)=>'. '+letter.toUpperCase());
   const rows=keys.map(key=>{
     const pWin=baseline?p.probability[key]:0;
     const fair=model?.prices.find(row=>row.name===key)?.fair??(actionable>0&&pWin>0?actionable/pWin:null);
     const odds=q?.prices[key];
     return '<tr><th scope="row">'+e(outcomeLabel(g,key))+'</th><td>'+(fair?.toFixed(2)??'—')+
       '</td><td class="'+(status==='Suspended'?'suspended':'')+'">'+(Number.isFinite(odds)?e(odds):'—')+'</td></tr>';
   }).join('');
   const source=q?safeLink('Price source',q.sourceUrl):'';
   const bookTotal=q?keys.reduce((sum,key)=>sum+1/q.prices[key],0):0;
   const extra=q?'<details class="match-disclosure"><summary>Pricing source and margin</summary>'+
      '<p>Margin '+pct(bookTotal-1,1)+'. No-vig '+keys.map(key=>e(outcomeLabel(g,key))+' '+pct(1/q.prices[key]/bookTotal,1)).join(', ')+
      '.</p><p>Observed '+e(timestamp(q.observedAt??q.at))+'<br>Source update '+e(timestamp(q.sourceUpdatedAt,'Unpublished'))+
      '<br>Price checked '+e(timestamp(g.priceCheckedAt??q.checkedAt))+'</p><p>'+source+'</p></details>':'';
   return '<section class="match-market"><div class="match-market-head"><div><h3>'+e(caption)+'</h3>'+
      '<p class="match-meta">'+e(rules)+'</p></div><span class="price-state'+(status==='Observed'?'':' warn')+'">'+e(status)+'</span></div>'+
      (p||q?'<table class="match-odds"><colgroup><col><col><col></colgroup><thead><tr><th scope="col">Outcome</th>'+
       '<th scope="col">Formline<br>fair odds</th><th scope="col">1xBet PH<br>price</th></tr></thead><tbody>'+rows+'</tbody></table>':'')+
      (status==='Unavailable'?'<p class="match-meta">Verified Philippine price unavailable.</p>':'')+extra+'</section>';
 };
 const others=quotes.filter(q=>q!==quote);
 return '<div class="match-prices">'+body(quote)+(others.length?'<details class="match-disclosure"><summary>More markets</summary>'+others.map(body).join('')+'</details>':'')+'</div>';
}

function record(g,c,p){
 if(!p?.asOf||Date.parse(p.asOf)>=Date.parse(g.start))return;
 const id=g.scheduleKey??g.id;
 const signature=p.signature??JSON.stringify([p.home,p.away,p.probability,p.inputs]);
 const previous=history.find(item=>item.id===id||item.id===g.id);
 if(previous && (previous.signature===signature || Date.parse(previous.at)>=Date.parse(p.asOf)))return;
 history.unshift({id,competition:c.name,fixture:g.home+' vs '+g.away,at:p.asOf,home:Math.round(p.home),away:Math.round(p.away),signature});
 history.splice(250);
 try{localStorage.setItem('formline-competition-history',JSON.stringify(history));}catch{}
}
function historyTable(){
 return history.length?'<div class="cat-table"><table><thead><tr><th>Matchup</th><th>Score</th><th>Pregame revision</th></tr></thead><tbody>'+
 history.map(r=>'<tr><th>'+e(r.fixture)+'<small>'+e(r.competition)+'</small></th><td>'+e(r.home)+'–'+e(r.away)+'</td><td>'+e(timestamp(r.at))+'</td></tr>').join('')+
 '</tbody></table></div>':'<p>Open a matchup with a forecast to save its first pregame prediction on this device.</p>';
}
function domesticNote(c){
 if(c.id==='ph-basketball-1718899' && c.supplement)return '<p class="source-line">'+safeLink(c.supplement.sourceName,c.supplement.scheduleUrl)+
   ' · Schedule checked '+e(timestamp(c.supplement.checkedAt))+'</p>';
 if(c.id!=='ph-basketball-119253')return '';
 const check=domestic?.checks?.find(x=>x.league==='PBA'), nextGame=check?.nextScheduled;
 return nextGame?'<p class="source-line">Next PBA game on the official calendar · '+e(nextGame.home)+' vs '+e(nextGame.away)+' · '+
   e(timestamp(nextGame.start))+' · '+safeLink('PBA schedule',check.source)+' · Checked '+e(timestamp(check.checkedAt))+'</p>':'';
}

function calendar(g,c){
 const id=g.id??g.url;
 const hasForecast=Boolean(g.projection||g.legacy);
 return '<article class="cat-game" data-game="'+e(id)+'" data-competition="'+e(c.id)+'">'+
    '<button type="button" class="fixture-entry" data-copen="'+e(id)+'" data-competition="'+e(c.id)+'">'+
     '<span class="fixture-time">'+e(localTime.format(Date.parse(g.start)))+'</span>'+
     '<span class="entry-names"><strong>'+e(g.home)+'</strong><strong>'+e(g.away)+'</strong>'+
       (hasForecast?'<small class="has-forecast">Forecast available':'<small>Fixture only')+
        (g.independent?'<span>Philippine listing unverified</span>':'')+'</small></span>'+
     '<span class="fixture-chevron" aria-hidden="true"></span></button></article>';
}
function schedule(games){
 const days=new Map();
 for(const {c,f} of games){
   const key=localDay.format(Date.parse(f.start));
   if(!days.has(key))days.set(key,new Map());
   const leagues=days.get(key);
   if(!leagues.has(c.id))leagues.set(c.id,{c,fixtures:[]});
   leagues.get(c.id).fixtures.push(f);
 }
 return [...days].map(([day,leagues])=>'<section class="schedule-day"><h2>'+e(day)+'</h2>'+
    [...leagues.values()].map(({c,fixtures})=>'<section class="schedule-league"><div class="league-head"><h3>'+e(c.name)+'</h3>'+star(c)+'</div>'+
      fixtures.map(f=>calendar(f,c)).join('')+'</section>').join('')+'</section>').join('');
}
function catalogMatchMarkup(g,c){
 const revisions=g.legacy?liveRevisions(g.legacy):[];
 const p=coreProjection(g,revisions.at(-1))??g.projection;
 record(g,c,p);
 const sides=['home','draw','away'].filter(key=>Number.isFinite(p?.probability[key]));
 const leader=sides.toSorted((a,b)=>p.probability[b]-p.probability[a])[0];
 const tied=leader&&sides.filter(key=>p.probability[key]===p.probability[leader]).length>1;
 const sources=(p?.sources??[]).slice(0,6).map(s=>safeLink(s.name,s.url));
 const source=safeLink(g.sourceName??'Fixture source',g.url??c.url);
 const stamp=e(timestamp(g.checkedAt));
 const label=key=>key==='draw'&&c.sport==='nfl'?'Tie':outcomeLabel(g,key);
 const lead=leader?e(tied?'Even matchup':label(leader)+' favored'):'';
 const score=(key,name)=>'<div class="match-team"><span>'+e(name)+'</span>'+
   (p?'<strong>'+e(Math.round(p[key]))+'</strong>':'')+'</div>';
 const title='<p class="match-meta">'+e(c.name)+'</p><p class="match-meta">'+e(timestamp(g.start))+'</p>'+
   '<h1 id="cat-match-title">'+e(g.home)+' <span>vs</span> '+e(g.away)+'</h1>';
 const goalForecast=c.sport==='soccer'&&p ? p.forecast??(p.expected&&{
   ...scoreTable(p.expected.home,p.expected.away),total:p.expected.home+p.expected.away
 }) : null;
 const projection=p?'<div class="cat-score">'+(goalForecast?'<p class="match-score-label">90 min + stoppage time</p>'+soccerGoalSummary(goalForecast):
   '<p class="match-score-label">'+(c.sport==='tennis'?'Projected sets':'Projected score')+
   '</p>'+score('home',g.home)+score('away',g.away))+'</div>'+
   '<div class="match-outlook"><strong>'+lead+(tied?'':' <span>'+pct(p.probability[leader],1)+'</span>')+'</strong>'+
   '<p class="match-probs">'+sides.map(k=>'<span>'+e(label(k))+' <b>'+pct(p.probability[k],1)+'</b></span>').join('')+'</p>'+
   '<div class="splitbar" aria-hidden="true">'+sides.map(k=>'<i style="flex:'+p.probability[k]+'"></i>').join('')+'</div><p class="match-reason">'+e(p.reason??'')+'</p></div>':
   '<p class="match-unavailable">'+(g.legacy?'Checking forecast inputs…':'Fixture only. Forecast unavailable for this matchup.')+'</p>';
 const trace='<details class="match-disclosure match-sources"><summary>Sources and forecast inputs</summary>'+
   '<p>'+(g.independent?'Sports schedule checked ':'Listing checked ')+stamp+'</p><p>'+source+'</p>'+
   (g.independent?'<p>'+safeLink('Philippine pre-match board',c.url)+'</p>':'')+
   (p?'<p>'+e(text(p.rule))+'<br>Supported projections: '+e(text(p.markets))+'<br>Inputs: '+e(text(p.inputs))+
    '<br>Pregame cutoff: '+e(timestamp(p.asOf))+
    (p.tested!=null?'<br>Tested: '+e(p.tested)+' events'+(p.tested<30?' (small sample)':''):'')+
    (Number.isFinite(p.brier)?'<br>Brier '+p.brier.toFixed(3):'')+
    (Number.isFinite(p.mae)?'<br>Mean score error '+p.mae.toFixed(2)+' per side':'')+'</p>':
    '<p>Available inputs: competition, participants and start time.</p>')+
   sources.map(s=>'<p>'+s+'</p>').join('')+'</details>';
 const link=majorSoccerAliases.has(c.id)?'<p class="match-more"><a class="button" href="?competition='+encodeURIComponent(c.id)+
   '&fixture='+encodeURIComponent(g.scheduleKey??g.id)+'#forecasts">Open in Forecasts</a></p>':
   g.legacy?'<p class="match-more"><a class="button" href="?league='+encodeURIComponent(g.legacy.league)+'&game='+
   encodeURIComponent(g.legacy.providerId)+'#forecasts">Open full forecast</a></p>':
   '';
 const freshness=g.legacy?pregamePanel(g.legacy,revisions,details.get(g.legacy.id),errors.get('detail/'+g.legacy.id),{compact:true}):
   '<p class="source-line">'+(c.sport==='tennis'?'Fitness coverage unconfirmed.':'Lineup unconfirmed.')+'</p>';
 return '<div class="match-heading">'+title+'<p class="match-listing">'+
   (g.independent?'Philippine listing unverified':'Listed on 1xBet Philippines')+'</p></div>'+projection+
   (c.sport==='soccer' ? openingGoalPanel(g.legacy??(g.providerId?catalogSoccerEvent(c,g):{league:c.id,sport:c.sport,start:g.start,home:{},away:{}}),
     revisions.at(-1),revisions,details.get(g.legacy?.id),errors.get('detail/'+g.legacy?.id)) : '')+marketRows(g,c,p,g.quotes??[])+freshness+
   (g.legacy?playerStatusPanel(g.legacy,details.get(g.legacy.id)??revisions.at(-1)?.liveData,revisions,
     errors.get('detail/'+g.legacy.id),'catalog-player-status'):'')+trace+link;
}
export function renderCatalogMatch(){
 if(!openGame)return;
 const c=mainRows().find(row=>row.id===openGame.competition)??openGame.context;
 const g=c.fixtures.find(f=>(f.id??f.url)===openGame.id||f.scheduleKey===openGame.id)??openGame.fixture;
 const next=catalogMatchMarkup(g,c);
 if(renderedMatch===next)return;
 const scroll=matchContent.scrollTop;
 const playerSearch=rememberPlayerStatus(matchContent);
 const open=new Set([...matchContent.querySelectorAll('details[open]')].map(node=>node.id||node.firstElementChild?.textContent));
 matchContent.innerHTML=next;
 announcePregame(matchContent,document.querySelector('#catalog-pregame-announcement'));
 renderedMatch=next;
 for(const node of matchContent.querySelectorAll('details')){
   if(open.has(node.id||node.firstElementChild?.textContent))node.open=true;
 }
 connectPlayerStatus(matchContent,playerSearch);
 matchContent.scrollTop=scroll;
}

function coverageGaps(){
 const gaps=(seed?.candidates??[]).filter(c=>c.sport===state.sport&&!c.competitionIds.length);
 const excluded=(responses.get(state.sport)?.ok?responses.get(state.sport):seed?.sports?.[state.sport])?.excluded??[];
 return '<p class="source-line">Philippine board pages and listed results feeds are public. A separately verified Philippine price feed is needed where the board withholds price or settlement data.</p>'+
   (gaps.length?'<p class="source-line">'+gaps.map(c=>e(c.name)+' · No competition listed at '+e(timestamp(c.checkedAt))+' · '+safeLink('Sport board',c.sourceUrl)).join('<br>')+'</p>':'')+
   (excluded.length?'<details><summary>Excluded board entries ('+excluded.length+')</summary><ul>'+excluded.map(x=>'<li>'+e(x.name)+' · '+e(x.reason)+'</li>').join('')+'</ul></details>':'');
}
function groupsOf(rows){
 const groups=new Map();
 for(const c of rows){
   const group=filterGroup(c);
   if(!groups.has(group))groups.set(group,[]);
   groups.get(group).push(c);
 }
 return groups;
}
function directory(rows){
 const groups=groupsOf(rows);
 if(!groups.size)return '<p class="cat-empty">No competitions match these filters.</p>';
 return [...groups].map(([group,leagues])=>'<section class="cat-directory-group"><h3>'+e(group)+' <small>'+leagues.length+' '+(leagues.length===1?'league':'leagues')+
   ' · '+leagues.reduce((n,c)=>n+c.fixtures.length,0)+' fixtures</small></h3><ul>'+leagues.map(c=>{
   const [f,m,p]=counts(c);
   const qualifiers=[c.gender==='Unspecified'?'':c.gender,c.ageGroup==='Unspecified'?'':c.ageGroup,c.reserve?'Reserve':'',c.qualifying?'Qualifying':''].filter(Boolean);
   return '<li>'+star(c)+'<div><button class="cat-link" data-cpick="'+e(c.id)+'">'+e(c.name)+'</button><small>'+
      e([f+' fixtures',m+' forecasts',p+' fresh PH prices',...qualifiers].join(' · '))+'</small></div></li>';
 }).join('')+'</ul></section>').join('');
}
function subset(rows){return rows.filter(c=>(!state.favorites||favorites.has(c.id)) && (!state.country||filterGroup(c)===state.country) && (!state.competition||c.id===state.competition));}
function boardStatus(current){
 const check=current?leagueResponses.get(current.id):responses.get(state.sport);
 const last=check?.lastSuccessAt??(current?current.lastSuccessAt??(current.fixtureCoverage===undefined?current.checkedAt:null):seed?.sports?.[state.sport]?.lastSuccessAt);
 const pending=loadingChecks.has(current?.id??state.sport);
 const failure=check?.ok===false;
 const partial=check?.coverage==='unknown';
 const unknown=failure||partial;
 const title=pending?'Checking Philippine board…':unknown?'Philippine coverage unknown':check?.ok?'Philippine board checked':'Philippine board check pending';
 const reason=failure?(check.error?.includes('Redirect outside')?'The board redirected the hosted app outside its verified Philippine listing.':
   check.error?.includes('rate limited')||check.error?.includes('HTTP 429')?'The board has asked Formline to slow down.':'The current Philippine listing could not be retrieved.'):
   partial?(current?(check.error??'The league did not return a complete fixture list.'):(check.completeCount??0)+' of '+(check.listedCount??0)+' listed competitions have a complete fixture check.'):'';
 const times='<dl class="board-times"><div><dt>Last successful check</dt><dd>'+e(timestamp(last))+'</dd></div>'+
   '<div><dt>Latest attempt</dt><dd>'+e(timestamp(check?.attemptedAt??(current?current.lastAttemptAt:null),'Pending'))+'</dd></div></dl>';
 return '<div class="cat-board-status'+(unknown?' has-warning':'')+'"><details id="cat-board-details"><summary>'+
   e(title)+'</summary><div class="board-detail">'+
   (reason?'<p>'+e(reason)+' Showing saved listings and available sports schedules.</p>':'')+
   (unknown&&check.nextCheckAt?'<p>Next eligible check '+e(timestamp(check.nextCheckAt))+'</p>':'<p>Times for the latest Philippine board checks.</p>')+
   '</div></details>'+
   (unknown?'<button class="button small" type="button" data-cretry'+(pending?' disabled':'')+'>Retry</button>':'')+times+'</div>';
}
export function catalogView(){
 const rows=mainRows(),current=rows.find(c=>c.id===state.competition);
 const groups=groupsOf(rows);
 const countries=[...groups.keys()].sort((a,b)=>Number(b==='Philippines')-Number(a==='Philippines')||a.localeCompare(b));
 const filtered=subset(rows);
 const games=filtered.flatMap(c=>c.fixtures.filter(f=>matchesQuery(fHay(c,f),state.query)).map(f=>({c,f}))).sort((a,b)=>Date.parse(a.f.start)-Date.parse(b.f.start));
 const tableRows=filtered.filter(c=>matchesQuery(leagueHay(c),state.query)||c.fixtures.some(f=>matchesQuery(fHay(c,f),state.query)));
 const hasFilters=Boolean(state.country||state.competition||state.query||state.favorites);
 const fixtureLabel=n=>n+' '+(n===1?'fixture':'fixtures');
 const leagueOptions=entries=>entries.map(c=>{
   const count=c.fixtures.length;
   const suffix=count||c.fixtureCoverage==='complete'?' ('+fixtureLabel(count)+')':'';
   return option(c.id,c.name+suffix,state.competition);
 }).join('');
 const competitionOptions=state.country?leagueOptions(groups.get(state.country)??[]):
   countries.map(country=>'<optgroup label="'+e(country)+'">'+leagueOptions(groups.get(country))+'</optgroup>').join('');
 const filterLabels=[state.country,current?.name,state.query?'Search “'+state.query+'”':'',state.favorites?'Favorites only':''].filter(Boolean);
 const sportFixtures=rows.reduce((n,c)=>n+c.fixtures.length,0);
 const pendingSchedules=filtered.some(c=>modelPending.has(c.id));
 const failedSchedules=filtered.some(c=>modelErrors.has(c.id)&&majorSoccerAliases.has(c.id));
 const shortSport={basketball:'Basketball',tennis:'Tennis',nfl:'Am. football',soccer:'Soccer'};
 const tabs=[['games','Upcoming',games.length],['directory','All known competitions',tableRows.length],['history','History']];
 return '<div class="page-head catalog-head"><div><h1>Competition browser</h1><p>Today and the next seven days in Philippine time</p></div></div>'+
 '<div id="catalog-sports" class="sports" aria-label="Sport">'+Object.entries(sportNames).map(([k,v])=>'<button type="button" class="sport '+(k===state.sport?'active':'')+'" aria-pressed="'+(k===state.sport)+'" aria-label="'+e(v)+'" data-csport="'+k+'">'+e(shortSport[k])+'</button>').join('')+'</div>'+
 '<section id="catalog-toolbar" class="cat-toolbar"><label class="sr-only" for="cat-query">Search teams, players or competitions</label>'+
 '<input id="cat-query" type="search" placeholder="Search teams, players or leagues" value="'+e(state.query)+'">'+
 '<div class="cat-filters"><div><label for="cat-country">Country or tour</label><select id="cat-country">'+
 option('','All countries and tours ('+fixtureLabel(sportFixtures)+')',state.country)+
 countries.map(v=>option(v,v+' ('+fixtureLabel(groups.get(v).reduce((n,c)=>n+c.fixtures.length,0))+')',state.country)).join('')+
 '</select></div><div><label for="cat-comp">Competition</label><select id="cat-comp">'+
 option('','All competitions',state.competition)+competitionOptions+'</select></div></div>'+
 '<div id="catalog-actions" class="cat-actions"><button class="button" type="button" data-cfavorites aria-pressed="'+state.favorites+'">'+(state.favorites?'Favorites only':'Favorites')+'</button>'+(hasFilters?'<button class="button" type="button" data-creset>Reset filters</button>':'')+
 (state.sport==='basketball'?'<button class="button cat-phil" type="button" data-cphil>Philippine basketball</button>':'')+(current?star(current):'')+
 (filterLabels.length?'<small class="cat-active-filters">'+filterLabels.map(label=>'<span>'+e(label)+'</span>').join('')+'</small>':'')+'</div></section>'+
 '<div id="catalog-tabs" class="detail-tabs">'+tabs.map(([key,label,count])=>'<button type="button" data-ctab="'+key+'" aria-pressed="'+(state.tab===key)+'" class="'+(state.tab===key?'active':'')+'">'+label+(count==null?'':' <span>'+count+'</span>')+'</button>').join('')+'</div>'+
 '<section id="catalog-results" class="catalog-results">'+(state.tab==='history'?'<h2>Pregame prediction history</h2>'+historyTable():state.tab==='directory'?boardStatus(current)+directory(tableRows)+coverageGaps()+'<p><a href="./data/competition-coverage.csv" download="Formline-competition-coverage.csv">Download the saved coverage report</a></p>':
 (current?'<div class="card-heading"><h2>'+e(current.name)+'</h2>'+safeLink('PH board',current.url)+'</div><p class="source-line">Fixtures / forecasts / fresh PH prices · '+counts(current).join(' / ')+ '</p>'+domesticNote(current):'')+boardStatus(current)+
 (pendingSchedules&&state.sport==='soccer'?'<p class="source-line">Checking soccer schedules…</p>':'')+
 (failedSchedules?'<p class="source-line">Some soccer schedules could not be checked. Saved fixtures are shown where available.</p>':'')+
 (games.length?schedule(games.slice(0,state.limit)):'<p class="cat-empty">'+(pendingSchedules?'Waiting for fixture data…':hasFilters?'No upcoming games match these filters.':!seed&&!responses.has(state.sport)?'Loading competitions…':'No upcoming games available for these dates.')+'</p>')+(games.length>state.limit?'<button class="button" type="button" data-cmore>Show more games</button>':''))+
 '<p class="source-line">Catalog · '+safeLink('Philippine pre-match board','https://1xbet-ph-mobi.com/en/line')+
 (seed?.checkedAt?' · Saved snapshot '+e(timestamp(seed.checkedAt)):loadError?' · Saved snapshot unavailable':'')+'</p></section>';
}
function change(){state.limit=30;loadSoccerSchedules();changed?.({preserve:false});}
function openCompetition(id){state.competition=id;openGame=null;refreshLeague(id);requestModel(id);}
export function catalogInteraction(el,type){
 if(type==='input'&&el.id==='cat-query'){state.query=el.value;change();return true;}
 if(type==='change'){
   if(el.id==='cat-country'){state.country=el.value;openCompetition('');}
   else if(el.id==='cat-comp'){openCompetition(el.value);if(state.tab==='history')state.tab='games';}else return false;
   change();return true;
 }
 if(type!=='click')return false;
 const b=el.closest('button');if(!b)return false;
 if(b.hasAttribute('data-copen')){showMatch(b.dataset.copen,b.dataset.competition,true);return true;}
 if(b.hasAttribute('data-csport')){state.sport=b.dataset.csport;state.country=state.competition=state.query='';refreshSport(state.sport);}
 else if(b.hasAttribute('data-creset')){openCompetition('');state.country=state.query='';state.favorites=false;state.tab='games';}
 else if(b.hasAttribute('data-cretry')){if(state.competition)refreshLeague(state.competition,true);else refreshSport(state.sport,true);changed?.();return true;}
 else if(b.hasAttribute('data-cphil')){state.country='Philippines';openCompetition('');state.query='';state.tab='directory';}
 else if(b.hasAttribute('data-cfav')){
   const id=b.dataset.cfav;
   favorites.has(id)?favorites.delete(id):favorites.add(id);
   const saved=favorites.has(id);
   for(const el of document.querySelectorAll('[data-cfav]'))if(el.dataset.cfav===id){
     el.setAttribute('aria-pressed',String(saved));el.textContent=saved?'★':'☆';
   }
   try{localStorage.setItem('formline-favorite-competitions',JSON.stringify([...favorites]));}catch{}
 }
 else if(b.hasAttribute('data-cfavorites')){state.favorites=!state.favorites;openCompetition('');}
 else if(b.hasAttribute('data-ctab'))state.tab=b.dataset.ctab;
 else if(b.hasAttribute('data-cpick')){openCompetition(b.dataset.cpick);state.tab='games';}
 else if(b.hasAttribute('data-cmore')){state.limit+=40;changed?.();return true;}
 else return false;
 change();return true;
}
