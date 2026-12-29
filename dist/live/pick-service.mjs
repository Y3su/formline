import {liveWinners,findWinner} from './winner-trial.mjs';
import {xiKey,xiResponse} from './xi-trial.mjs';
import {historyTrialKey,trialResponse} from './history-trial.mjs';
import {auditStatus,covered,mergeClock,sampleFor} from './verified-clocks.mjs';
import {relay} from './shot-relay.mjs';
import {labKey,runLab} from './match-lab.mjs';
import {sourceTrial,teamIndex,estimate} from './source-trial.mjs';
import {confirmedSheet} from '../core/women-trial.mjs';
import {qualifierSupport} from './qualifying.mjs';
import {lockedReviews,lossReport} from '../core/loss-review.mjs';
import {extraClock,extraHistory} from './extra-clocks.mjs';
import {study,firstDay,lastDay} from '../core/study.mjs';
import {forecastML,context} from '../core/five-ml.mjs';
import {freeze,attachDaily} from '../core/daily-five.mjs';
import {modelKey,status,training} from './training.mjs';
import {topResponse,enrichChecks,studyChecks} from './top-prices.mjs';
import {competitionProfiles,dailyProfile,majorSoccerAliases,enrichCompetition} from '../catalog/models.mjs';
import catalog from '../data/competitions.json' with {type:'json'};
import {allSchedules} from '../catalog/international-soccer.mjs';
import {discoverCompetition} from '../catalog/discovery.mjs';
import {openingForecast} from './opening-goal.mjs';
import {openingUpdates} from './lineup-watch.mjs';
import {savedGame} from './lineup-service.mjs';
import {openingExpansion} from '../core/opening-competition.mjs';
import {openingArchive,historyIndex,archiveChecks} from './opening-archive.mjs';
import {resultFeeds} from '../catalog/lower-results.mjs';
import {minuteTeam,reportURL,scheduleURL} from '../catalog/fotmob.mjs';
import {minuteRows,precisionRows,minuteChecks} from './minute-goals.mjs';
import {indexHistory} from '../core/early-matchup.mjs';
import {observationHistory,pricesFor,resolveGame} from './pick-evidence.mjs';
import {dayKey,version,latest,ranks,key} from '../core/picks.mjs';
const iso=t=>new Date(t).toISOString(),minute=60000,day=86400000;
const trialKey='soccer-picks/v1/source-comparison-v1',priorKey=trialKey+'-previous';
function scoreTrial(g,v,index){
 if(v?.early)v.sourceTest=estimate(g,v,index,v.at,1-v.early.yes);
 return v;
}
const leagues=competitionProfiles.filter(s=>s.sport==='soccer');
// Existing ledger keys must remain stable as cup profiles are added.
import {women} from '../core/womens-soccer.mjs';
const added=new Set([...Object.keys(women),'esp.copa_del_rey','ned.cup','ita.coppa_italia']);
const original=leagues.filter(s=>!added.has(s.id));
const chunks=Array.from({length:Math.ceil(original.length/3)},(_,i)=>original.slice(i*3,i*3+3));
for(const s of leagues.filter(s=>added.has(s.id)))chunks.push([s]);
const prefix='soccer-picks/v1/',storeKey=i=>prefix+chunks[i].map(s=>s.id).join('_');
const json=data=>Response.json(data,{headers:{'Cache-Control':'no-store'}});
const get=async(bucket,k)=>await (await bucket.get(k))?.json();
const put=async(bucket,k,data,old)=>bucket.put(k,JSON.stringify(data),{onlyIf:old?{etagMatches:old.etag}:{etagDoesNotMatch:'*'}});
const idFor=s=>s.competitionId??'ph-soccer-'+s.path.split('/')[1].split('-')[0];
const compFor=s=>[...catalog.competitions,...allSchedules].find(c=>c.id===idFor(s));
const eventFor=(s,f)=>({
 sport:'soccer',league:s.id==='eng.1'?'EPL':idFor(s),id:s.id==='eng.1'?'espn-epl-'+f.id:idFor(s)+'|schedule-'+s.id+'-'+f.id,
 start:iso(Date.parse(f.start)),providerFeed:s.feed,providerId:String(f.id),openingPhase:f.openingPhase,openingSeason:f.openingSeason,
 home:f.home,away:f.away,neutral:f.neutral
});
function addClocks(id,data){
 if(covered(id))return mergeClock(id,data);
 if(!data?.records)return;
 if(!openingArchive.competitions[id]){minuteChecks.set(id,data);return}
 archiveChecks.set(id,data);
 const base=openingArchive.competitions[id];
 const rows=new Map(base.rows.map(row=>[row[0],row]));
 for(const row of Object.values(data.records))if(!Array.isArray(rows.get(row[0])?.[5]))rows.set(row[0],row);
 base.rows=[...rows.values()];
 historyIndex[id]=indexHistory({competitions:{[id]:base}})[id];
}
export function snapshot(s,f,profile,inputs,at,prices={}){
 const event=eventFor(s,f);
 if(f.qualifiers)event.qualifiers=f.qualifiers;
 if(!(Date.parse(at)<Date.parse(event.start)))return;
 const p=f.projection,o=openingForecast(event,at,inputs);
 const confirmed=['home','away'].every(side=>inputs.some(u=>u.type==='lineup'&&u.side===side&&u.confirmed&&u.players?.filter(x=>x.starter).length===11));
 const pressure=confirmed&&o?.pressure?.clubs?.every(c=>c.xi==='Confirmed'&&c.matched>=7)?o.pressure:null;
 let history=o?.exactFotmob?precisionRows(s.id,at):sampleFor(s.id,at)?.rows??historyIndex[s.id]??extraHistory(s.id)??[];
 if(o?.support)history=[...history,...o.support].sort((a,b)=>Date.parse(b[2])-Date.parse(a[2]));
 const early=Number.isFinite(o?.yes)&&o.kind!=='minute'?{
  yes:pressure?.yes??o.yes,base:o.yes,method:o.scope?o.method:pressure?'Confirmed XI experiment':o.pair?'Team matchup experiment':o.method??'Competition average',
  version:pressure?.version??o.version,sample:o.sample,noGoals:o.noGoals,average:o.average,clubs:o.pair?.clubs,asOf:o.asOf,
  context:o.pair?context(o,history,event,at,!!pressure):undefined,
  trends:o.pair?.clubs.map((_,i)=>{
   const raw=event[['home','away'][i]].id;
   const id=o.exactFotmob?minuteTeam(s.id,raw):raw;
   const games=history.filter(r=>r[5]&&r[6]===o.phase&&(r[3]===id||r[4]===id)&&Date.parse(r[2])+21600000<Date.parse(at)&&(!r[9]||Date.parse(r[9])<=Date.parse(at)))??[];
   return [5,10,20].map(n=>[games.slice(0,n).filter(r=>!r[5].length).length,Math.min(n,games.length)]);
  })}:null;
 if(!early&&!p?.expected)return;
 return {at,model:version,confirmed,early,expected:p?.expected,reason:p?.reason,n:profile.historyCount,tested:p?.tested,brier:p?.brier,baseline:p?.baselineBrier,
  halfShare:profile.halfShare,halfN:profile.halfN,
  xi:inputs.filter(u=>u.type==='lineup'&&u.confirmed).map(u=>({side:u.side,url:u.source?.url,players:u.players.filter(x=>x.starter).map(x=>x.name)})),
  ...prices};
}
export function record(g,v){
 if(!v||!(Date.parse(v.at)<Date.parse(g.start)))return;
 const prev=latest(g);
 if(prev&&Date.parse(v.at)<=Date.parse(prev.at))return;
 const signature=({at,quotes,detail,board,...rest})=>JSON.stringify([rest,board,detail,quotes?.map(q=>[q.market,q.line,q.prices,q.status,q.observedAt])]);
 if(!prev||signature(prev)!==signature(v))g.history.push(v);
}
function fixture(s,f){
 const comp=compFor(s),league=idFor(s),event=eventFor(s,f);
 const teams=[String(f.home.id),String(f.away.id)];
 return {id:[s.id,f.id,...teams,Date.parse(f.start)].join(':'),code:s.id,provider:String(f.id),league,
  competition:majorSoccerAliases.get(league)?.[0]??openingExpansion[s.id]?.name??comp.name,country:comp.country??'International',
  teams,...(women[s.id]?{openingSeason:f.openingSeason,neutral:f.neutral}:{}),home:f.home.name,away:f.away.name,start:event.start,history:[],source:f.source,sourceName:f.sourceName??'Schedule'};
}
const windowEnd=now=>Date.parse(dayKey(now)+'T00:00:00+08:00')+2*day;
async function news(s,f,bucket){
 const event=eventFor(s,f);
 if(!bucket||Date.parse(event.start)-Date.now()>100*minute)return [];
 const saved=await savedGame(event,bucket);
 const latestContext=await get(bucket,'pregame/v1/'+event.league+'/'+event.providerId+'/latest');
 const data=[saved,latestContext].filter(d=>d&&Date.parse(d.event.start)===Date.parse(event.start)&&['home','away'].every(t=>String(d.event[t].id)===String(event[t].id)))
  .sort((x,y)=>Date.parse(y.checkedAt)-Date.parse(x.checkedAt))[0];
 const at=iso(Date.now());
 const inputs=data?openingUpdates(event,data.updates??[],data.lineupWatch,at):[];
 const sheet=confirmedSheet(saved?.series,event.start,at)??confirmedSheet([saved?.announcement].filter(Boolean),event.start,at);
 if(sheet)inputs.trialXI=sheet.map(x=>({side:x.side,url:x.source.url,observedAt:x.observedAt,players:x.players.map(p=>p.name)}));
 return inputs;
}
const fetchShort=(url,opts)=>fetch(url,{...opts,signal:AbortSignal.timeout(4500)});
function clockInfo(s){
 if(!covered(s.id)&&!resultFeeds[s.id])return;
 const name=majorSoccerAliases.get(idFor(s))?.[0]??resultFeeds[s.id]?.name??compFor(s)?.name??s.id;
 if(covered(s.id))return {name,...auditStatus(s.id)};
 const c=minuteChecks.get(s.id),n=precisionRows(s.id,iso(Date.now())).length;
 return {name,n,ready:n>=100,minutes:true,success:c?.lastSuccess,attempt:c?.attemptedAt,error:c?.error,source:scheduleURL(s.id)};
}
async function updateLeague(s,old,bucket,refresh,preview,renderPage){
 const now=Date.now(),games=old?.games??[],comp=compFor(s);
 if(!preview&&(covered(s.id)||resultFeeds[s.id])){
  try{addClocks(s.id,await refresh(s.id,bucket))}catch{}
 }
 const profile=preview??await dailyProfile(s,now);
 const fixtures=profile.fixtures.filter(f=>Date.parse(f.start)>now&&Date.parse(f.start)<windowEnd(now));
 let board,issue=null;
 if(fixtures.length&&!preview){
  if(s.path){
   try{
    const page=await discoverCompetition({...comp,fixtures:[]},{fetcher:fetchShort,maxPages:3,renderPage});
    issue=page.error;
    if(page.status==='verified')board=enrichCompetition(page,{profiles:{[s.id]:profile}});
   }catch(e){issue=e.message.slice(0,110)}
  }else issue='No verified Philippine competition link';
  if(openingExpansion[s.id]){
   try{addClocks(s.id,await refresh(s.id,bucket))}catch{}
  }
 }
 if(s.id==='esp.copa_del_rey'&&fixtures.length&&bucket)await domesticClocks(bucket);
 const trialIndex=fixtures.length?teamIndex(bucket?await get(bucket,priorKey)??[]:[],now):null;
 const model=profile.fixtures.length&&bucket?await get(bucket,modelKey):null;
 const winners=fixtures.length?await liveWinners(bucket,s.id):new Map();
 const checkedAt=iso(Date.now());
 for(const g of games){
  if(Date.parse(g.start)>now&&!fixtures.some(f=>fixture(s,f).id===g.id)){
   g.missing=true;
   if(profile.input?.some(f=>String(f.id)===g.provider&&Date.parse(f.start)!==Date.parse(g.start)))g.result={at:checkedAt,status:'Postponed',source:g.source};
  }
 }
 let budget=5;
 for(const g of games.filter(g=>needsResult(g,now)).sort((a,b)=>(a.attempt??'').localeCompare(b.attempt??''))){
  if(!budget--)break;
  g.attempt=checkedAt;
  g.result=await settle(g,profile,now,bucket)??g.result??{status:'Settlement unverified',at:checkedAt};
 }
 let qualifierBudget=3;
 for(const f of fixtures){
  const base=fixture(s,f),g=games.find(g=>g.id===base.id)??base;
  const found=board?.fixtures.filter(x=>String(x.providerId)===String(f.id)&&Date.parse(x.start)===Date.parse(f.start))??[];
  const evidence=found.length===1?await pricesFor(found[0],fetchShort,renderPage):{};
  if(!preview&&['uefa.europa.conf','uefa.champions','uefa.europa'].includes(s.id)&&f.openingPhase==='league-phase'){
   const field=s.id==='uefa.europa.conf'?'qualifiers':'trialQualifiers';
   if(!g[field]&&!(Date.parse(g.qualifierAttempt)>now-3600000)&&qualifierBudget-- > 0){
    g.qualifierAttempt=iso(now);
    try{g[field]=await qualifierSupport(eventFor(s,f))}catch{}
   }
   f.qualifiers=g.qualifiers;
  }
  const inputs=await news(s,f,bucket);
  const at=preview?profile.checkedAt:iso(Date.now());
  const v=snapshot(s,f,profile,inputs,at,evidence);
  if(!v)continue;
  const winner=findWinner(winners,f);
  if(winner&&v.expected){v.winner=winner.trial;v.winnerAt=winner.at}
  if(latest(g)?.confirmed&&!v.confirmed){v.confirmed=true;v.early=originalEarly(latest(g));v.xi=latest(g).xi}
  g.missing=false;g.checked=at;g.issue=issue;
  if(!v.confirmed&&inputs.trialXI)v.trialXI=inputs.trialXI;
  record(g,scoreTrial(g,forecastML(v,model),trialIndex));
  if(base===g&&g.history.length)games.push(g);
 }
 // Later fixtures are replaceable previews. Only the near-term ledger publishes daily picks.
 const outlook=[];
 if(!fixtures.length&&!covered(s.id)&&(resultFeeds[s.id]||openingExpansion[s.id]||extraClock(s.id)))addClocks(s.id,await get(bucket,'opening-goals/v1/'+s.id));
 for(const f of profile.fixtures){
  const start=Date.parse(f.start);
  if(start<windowEnd(now)||start>=windowEnd(now)+6*day)continue;
  const v=snapshot(s,f,profile,[],preview?profile.checkedAt:iso(Date.now()));
  if(v?.early||v?.expected)outlook.push({...fixture(s,f),history:[forecastML(v,model)]});
 }
 return {code:s.id,clockInfo:clockInfo(s),games,outlook,issue,checked:preview?profile.checkedAt:checkedAt};
}
const memory=new Map();
export const localLedger={async get(k){const v=memory.get(k);return v&&{etag:v,async json(){return JSON.parse(v)}}},async put(k,v){memory.set(k,v);return true}};
const all=async bucket=>Promise.all(chunks.map((_,i)=>get(bucket,storeKey(i))));
async function refreshChunk(bucket,i,refresh,force=false,renderPage){
 const id=storeKey(i),stored=await bucket.get(id),old=await stored?.json();
 if(!force&&old?.horizon===9&&Date.now()-Date.parse(old?.at)<25*minute)return old;
 const preview=bucket===localLedger?(await import('../data/competition-models.json',{with:{type:'json'}})).default.profiles:null;
 const groups=[];
 for(const s of chunks[i]){
  const previous=old?.groups.find(g=>g.code===s.id);
  try{groups.push(await updateLeague(s,previous,bucket,refresh,preview?.[s.id],renderPage))}
  catch{groups.push({...previous,code:s.id,games:previous?.games??[],failed:true})}
 }
 for(const group of groups){
  group.games=group.games.map(g=>observationHistory(g));
  const finished=group.games.filter(g=>!g.pricesFrozen&&Date.parse(g.start)<=Date.now());
  if(finished.length){const merged=await enrichChecks(finished,bucket);for(const g of merged)Object.assign(group.games.find(x=>x.id===g.id),g,{pricesFrozen:true})}
 }
 const data={groups,horizon:9,at:iso(Date.now())};
 if(!await put(bucket,id,data,stored))return get(bucket,id);
 return data;
}
const contents=docs=>docs.flatMap(d=>d?.groups??[]);
// Join the approved revisions on copies. Raw observations remain the control
// for the next paired evaluation, even while the enhanced forecast is live.
export function publishedGames(games,lab){
 if(!lab?.published)return games;
 return games.map(g=>{
  const series=lab.published[g.id];
  if(!series?.length)return g;
  const history=g.history.slice();
  for(const r of series){
   const v=g.history.find(x=>x.at===r.versionAt);
   if(!v?.early||!(r.p>0&&r.p<1&&Date.parse(v.at)<=Date.parse(r.at)&&Date.parse(r.at)<Date.parse(g.start)))continue;
   history.push({...v,at:r.at,early:{...v.early,yes:1-r.p,method:'Verified enhanced model'}});
  }
  for(const event of lab.release?.events??[]){
   if(event.stage!=='reverted'||Date.parse(event.at)>=Date.parse(g.start))continue;
   const base=g.history.findLast(v=>v.at<=event.at);
   if(base&&series.some(x=>x.at<event.at))history.push({...base,at:event.at});
  }
  return {...g,history:history.sort((a,b)=>a.at.localeCompare(b.at))};
 });
}
async function publish(bucket,docs,lab){
 const k=prefix+'ranking',obj=await bucket.get(k),log=await obj?.json()??{};
 const now=Date.now(),at=iso(now);let changed=false;
 const games=publishedGames(contents(docs).flatMap(d=>d.games),lab??await get(bucket,labKey));
 const byId=new Map();
 for(const r of ranks(games,now)){
  if(!byId.has(r.g.id))byId.set(r.g.id,{});
  byId.get(r.g.id)[key(r.m)]=r.rank;
 }
 for(const [id,rs] of byId){
  const series=log[id]??=[];
  if(JSON.stringify(series.at(-1)?.positions)!==JSON.stringify(rs)){series.push({at,positions:rs});changed=true}
 }
 const day=dayKey(now);
 if(!log._daily?.[day]&&docs.every(Boolean)&&!contents(docs).some(d=>d.failed)){
  const field=freeze(games,at,false,Infinity),slots=field.slice(0,10);
  if(slots.length&&day>=firstDay)(log._study??={})[day]=field;
  if(slots.length){(log._daily??={})[day]=slots;changed=true}
 }
 if(changed&&!await put(bucket,k,log,obj))return await get(bucket,k)??{};
 return log;
}
// Apply a new match-specific lineup without refreshing the entire league.
async function domesticClocks(bucket){
 await Promise.all(['esp.1','esp.2'].map(async id=>{try{addClocks(id,await get(bucket,'opening-goals/v1/'+id))}catch{}}));
}
export async function applyLineup(data,bucket){
 const {event}=data,code=event.providerFeed?.replace(/^soccer\//,'')??(event.league==='EPL'?'eng.1':null);
 const i=chunks.findIndex(a=>a.some(s=>s.id===code));
 if(i<0||Date.parse(event.start)<=Date.now()||Date.parse(event.start)-Date.now()>100*minute)return;
 const at=iso(Date.now()),inputs=openingUpdates(event,data.updates??[],data.lineupWatch,at);
 if(!inputs.some(x=>x.type==='lineup'&&x.confirmed))return;
 const id=storeKey(i),obj=await bucket.get(id),doc=await obj?.json();
 const group=doc?.groups.find(g=>g.code===code),g=group?.games.find(g=>g.provider===String(event.providerId)&&Date.parse(g.start)===Date.parse(event.start)&&g.teams[0]===String(event.home.id)&&g.teams[1]===String(event.away.id));
 if(!g||g.result)return;
 const prev=latest(g);
 if(prev.confirmed&&!['home','away'].every(side=>inputs.some(x=>x.side===side&&x.type==='lineup'&&x.confirmed)))return;
 const s=chunks[i].find(s=>s.id===code);
 const f={...event,qualifiers:g.qualifiers,id:g.provider,projection:{...prev}};
 if(code==='esp.copa_del_rey')await domesticClocks(bucket);
 addClocks(code,await get(bucket,'opening-goals/v1/'+code));
 const next=snapshot(s,f,{historyCount:prev.n,halfShare:prev.halfShare,halfN:prev.halfN},inputs,at,{board:prev.board,detail:prev.detail,quotes:prev.quotes});
 if(!next)return;
 next.baseline=prev.baseline;
 const winner=findWinner(await liveWinners(bucket,code),event);
 if(winner&&next.expected){next.winner=winner.trial;next.winnerAt=winner.at}
 const count=g.history.length;
 record(g,scoreTrial(g,forecastML(next,await get(bucket,modelKey)),teamIndex(await get(bucket,priorKey)??[],Date.now())));
 if(g.history.length!==count&&Date.now()<Date.parse(g.start))await put(bucket,id,doc,obj);
}
export async function pickJob(state,bucket,refresh,renderPage){
 const id=prefix+'cursor',stored=await bucket.get(id),old=await stored?.json();
 let i=old?.next??0;
 if(i===chunks.length&&old.completed===state.completedAt)return state;
 if(i===chunks.length)i=0;
 await refreshChunk(bucket,i,refresh,true,renderPage);
 const next=i+1;
 if(next===chunks.length)await publish(bucket,await all(bucket));
 await put(bucket,id,{next,completed:state.completedAt},stored);
 return {...state,pickGroups:next,more:next<chunks.length};
}
async function settle(g,profile,now,bucket){
 if(resultFeeds[g.code]&&g.history.some(v=>v.early)){
  addClocks(g.code,await get(bucket,'opening-goals/v1/'+g.code));
  const ids=g.teams.map(t=>minuteTeam(g.code,t));
  const matches=minuteRows(g.code,iso(now)).filter(r=>r[3]===ids[0]&&r[4]===ids[1]&&Date.parse(r[2])===Date.parse(g.start)&&Array.isArray(r[8]));
  if(matches.length===1){
   const row=matches[0],goals=row[8];
   return {status:'Final',score:row[5].split(' - ').map(Number),source:reportURL(row[0]),at:iso(now),clock:true,early:!!goals.length,
    seconds:goals[0]?.[1],first:goals.length?(goals[0][0]===ids[0]?'home':'away'):'none'};
  }
 }
 return resolveGame(g,profile,now);
}
export function needsResult(g,now){
 const age=now-Date.parse(g.start);
 return age>=100*minute&&age<7*day&&(!g.result||g.result.status==='Settlement unverified'||
  g.result.status==='Final'&&!g.result.clock);
}
const studyKey=prefix+'comparison-20261215';
const lossKey=prefix+'top-loss-review-v1';
const heartbeat=prefix+'result-check';
// Recover pregame observations that arrived between dashboard updates.
// Work only on copies for replay and never modify a saved forecast or its ranking.
async function replaySheets(games,ranking,bucket,now){
 const key=trialKey+'-sheets',cache=await get(bucket,key)??{};
 const top=new Set(Object.values(ranking._daily??{}).flat().map(r=>r.id));
 const due=games.filter(g=>top.has(g.id)&&g.result?.clock&&Date.parse(g.start)<now&&
  !Object.hasOwn(cache,g.id)&&!g.history.some(v=>v.confirmed||v.trialXI)).slice(0,15);
 await Promise.all(due.map(async g=>{
  try{
   const event={sport:'soccer',league:g.league,providerFeed:'soccer/'+g.code,providerId:g.provider,start:g.start,home:{id:g.teams[0]},away:{id:g.teams[1]}};
   const doc=await savedGame(event,bucket);
   const sheet=confirmedSheet(doc?.series,g.start,doc?.checkedAt)??confirmedSheet([doc?.announcement].filter(Boolean),g.start,doc?.checkedAt);
   cache[g.id]=sheet?{at:sheet[0].at,trialXI:sheet.map(x=>({side:x.side,url:x.source.url,observedAt:x.observedAt,players:x.players.map(p=>p.name)}))}:null;
  }catch{}
 }));
 if(due.length)await bucket.put(key,JSON.stringify(cache));
 return games.map(g=>{
  const row=cache[g.id];
  if(!row||!(Date.parse(row.at)<Date.parse(g.start)))return g;
  const before=g.history.findLast(v=>v.at<=row.at&&v.early);
  if(!before)return g;
  return {...g,history:[...g.history,{...row,early:before.early}].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at))};
 });
}
async function checkResults(request,bucket,url){
 const now=Date.now(),ready=g=>needsResult(g,now)&&(!g.attempt||now-Date.parse(g.attempt)>=10*minute);
 if(request.method==='GET'){
  const docs=await all(bucket);
  return json({pending:docs.flatMap((d,i)=>contents([d]).some(group=>group.games.some(ready))?[i]:[]),
   trialAt:(await get(bucket,trialKey))?.at,reviewAt:(await get(bucket,lossKey))?.at,studyAt:(await get(bucket,studyKey))?.at,last:await get(bucket,heartbeat)});
 }
 if(request.method!=='POST')return new Response(null,{status:405});
 if(url.searchParams.get('lab')==='1'){
  if(request.headers.has('Origin'))return new Response(null,{status:403});
  if(url.searchParams.get('shortlist')==='1'){
   const last=(await get(bucket,labKey))?.report;
   const c=last?.collection;
   if(c?.day===dayKey(now)&&(c.locked===10||now-Date.parse(last.at)<4*minute))
    return json({at:last.at,collection:c,reused:true});
  }
  return json(await runLab(bucket,contents(await all(bucket)),await get(bucket,prefix+'ranking')??{}));
 }
 if(url.searchParams.get('complete')==='1'){
  const last=iso(now);
  const savedGroups=contents(await all(bucket));
  const savedGames=savedGroups.flatMap(d=>d.games);
  const ranking=await get(bucket,prefix+'ranking')??{};
  const review=lossReport(lockedReviews(savedGames,ranking,now),now);
  await bucket.put(lossKey,JSON.stringify(review));
  const replay=await replaySheets(savedGames,ranking,bucket,now);
  const prior=replay.filter(g=>g.result?.clock&&Date.parse(g.start)>now-540*day).map(g=>{
   const v=g.history.findLast(x=>x.early&&Date.parse(x.at)<Date.parse(g.start)&&(x.confirmed||x.trialXI));
   return {code:g.code,teams:g.teams,start:g.start,result:g.result,history:v?[{at:v.at,early:true,xi:v.xi,confirmed:v.confirmed,trialXI:v.trialXI}]:[]};
  });
  await bucket.put(priorKey,JSON.stringify(prior));
  const comparison=sourceTrial(replay,ranking,now);
  const checked=savedGroups.filter(g=>g.clockInfo);
  if(checked.length===leagues.filter(s=>covered(s.id)||resultFeeds[s.id]).length)comparison.leagues=leagues.length-checked.filter(g=>!g.clockInfo.ready).length;
  await bucket.put(trialKey,JSON.stringify(comparison));
  // Allow the normal seven-day settlement window after the final kickoff date.
  if(dayKey(now)>=firstDay&&dayKey(now)<='2027-01-20'){
   const games=savedGames.filter(g=>dayKey(g.start)>=firstDay&&dayKey(g.start)<=lastDay);
   const report=study(await studyChecks(games,bucket),ranking,now);
   await bucket.put(studyKey,JSON.stringify(report));
  }
  await bucket.put(heartbeat,JSON.stringify(last));
  return json({last});
 }
 const i=Number(url.searchParams.get('batch'));
 if(!url.searchParams.has('batch')||!Number.isInteger(i)||!chunks[i])return new Response(null,{status:400});
 const k=storeKey(i),old=await bucket.get(k),doc=await old?.json();
 const pending=contents([doc]).flatMap(group=>group.games).filter(ready)
  .sort((a,b)=>(a.attempt??'').localeCompare(b.attempt??''));
 const batch=pending.slice(0,5);
 for(const g of batch){
  g.attempt=iso(now);
  g.result=await settle(g,{input:[]},now,bucket)??g.result??{at:g.attempt,status:'Settlement unverified'};
 }
 if(batch.length&&!await put(bucket,k,doc,old))return new Response(null,{status:409});
 return json({checked:batch.length,more:pending.length>batch.length});
}
function originalEarly(v){
 return v.ml?{...v.early,yes:v.ml.originalYes??1-v.ml.original,method:v.ml.method,version:v.ml.version}:v.early;
}
async function scoreUpcoming(bucket){
 const model=await get(bucket,modelKey);
 if(!model)return;
 const index=teamIndex(await get(bucket,priorKey)??[],Date.now());
 for(const [i] of chunks.entries()){
  const id=storeKey(i),old=await bucket.get(id),doc=await old?.json();
  let changed=false;
  for(const g of contents([doc]).flatMap(d=>d.games)){
   const v=latest(g),at=iso(Date.now());
   if(g.missing||g.result||!v?.early||v.ml?.run===model.savedAt||Date.parse(g.start)<=Date.now())continue;
   const next=forecastML({...v,early:originalEarly(v),at},model);
   if(next.ml?.run===model.savedAt){record(g,scoreTrial(g,next,index));changed=true}
  }
  // A concurrent refresh wins. Its next scheduled sweep also applies the latest fit.
  if(changed)await put(bucket,id,doc,old);
 }
}
export async function ledgerResponse(request,env,refresh,renderPage){
 const bucket=env.BUCKET??localLedger;
 const url=new URL(request.url);
 if(url.pathname==='/api/picks'&&url.searchParams.has('xiTrial'))return xiResponse(request,bucket,async()=>({groups:contents(await all(bucket)),ranking:await get(bucket,prefix+'ranking')??{}}),labKey);
 if(url.pathname==='/api/picks'&&url.searchParams.has('historyTrial'))return trialResponse(request,bucket,async()=>({games:contents(await all(bucket)).flatMap(d=>d.games),ranking:await get(bucket,prefix+'ranking')??{}}));
 if(request.headers.get('X-Formline-Job')==='shot-relay')return relay(request,bucket,contents(await all(bucket)).flatMap(x=>x.games),labKey);
 if(request.headers.get('X-Formline-Job')==='results')return checkResults(request,bucket,url);
 if(request.headers.get('X-Formline-Job')==='training'){
  const reply=await training(request,bucket,contents(await all(bucket)).flatMap(d=>d.games),await get(bucket,prefix+'ranking')??{});
  if(reply.ok&&request.method==='POST')await scoreUpcoming(bucket);
  return reply;
 }
 if(url.pathname==='/api/top-prices'){
  const groups=contents(await all(bucket));
  return topResponse(request,bucket,attachDaily(publishedGames(groups.flatMap(d=>d.games),await get(bucket,labKey)),await get(bucket,prefix+'ranking')??{}),Date.now(),groups.flatMap(d=>d.outlook??[]));
 }
 if(request.method==='POST'){
  const i=Number(url.searchParams.get('batch'));
  if(request.headers.get('X-Formline-Job')!=='dashboard'||!Number.isInteger(i)||!chunks[i])return new Response('Invalid batch',{status:400});
  await refreshChunk(bucket,i,refresh,false,renderPage);
  return json({ok:true});
 }
 if(request.method!=='GET')return new Response('Method unavailable',{status:405});
 const docs=await all(bucket);
 const due=docs.flatMap((d,i)=>d?.horizon!==9||Date.now()-Date.parse(d.at)>=25*minute?[i]:[]);
 const groups=contents(docs);
 const lab=await get(bucket,labKey).catch(()=>null);
 const log=due.length?await get(bucket,prefix+'ranking')??{}:await publish(bucket,docs,lab);
 const games=groups.flatMap(d=>d.games).map(g=>({...observationHistory(g),ranks:(log[g.id]??[]).map(r=>({...r.positions,at:r.at}))}));
 attachDaily(games,log);
 return json({xiTrial:(await get(bucket,xiKey).catch(()=>null))?.report,historyTrial:(await get(bucket,historyTrialKey).catch(()=>null))?.report,lab:lab?.report,clockCoverage:leagues.map(s=>groups.find(g=>g.code===s.id)?.clockInfo??clockInfo(s)).filter(Boolean),sourceTrial:await get(bucket,trialKey),lossReview:await get(bucket,lossKey),outlook:await enrichChecks(groups.flatMap(d=>d.outlook??[]),bucket),study:await get(bucket,studyKey),training:status(await get(bucket,modelKey)),lastResultSweep:await get(bucket,heartbeat),games:await enrichChecks(publishedGames(games,lab),bucket),due,preview:bucket===localLedger,checks:groups.map(({games,outlook,...meta})=>meta),total:leagues.length});
}
