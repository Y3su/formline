import {women} from '../core/womens-soccer.mjs';
import {competitionProfiles,parseEspn} from '../catalog/models.mjs';
import {lowerResults,resultFeeds} from '../catalog/lower-results.mjs';
import {openingCompetitionId,openingExpansion} from '../core/opening-competition.mjs';
import {matchNews,readJson} from './feed.mjs';
import {checkPlayers,playerCompetitions} from './player-sources.mjs';
import {officialLineups} from './player-status.mjs';
import {checkLineupWatch,mergeWatch,openingUpdates} from './lineup-watch.mjs';
import {currentReports,reportsSignature} from './pregame.mjs';
import {openingForecast} from './opening-goal.mjs';

const minute=60000,root='lineup-service/v1/',stateKey=root+'directory';
const iso=n=>new Date(n).toISOString();
const specs=competitionProfiles.filter(p=>p.sport==='soccer').sort((a,b)=>
 Number(!!openingExpansion[b.id])-Number(!!openingExpansion[a.id]));
const leagueFor=s=>s.id==='eng.1'?'EPL':s.competitionId??'ph-soccer-'+s.path.split('/')[1].split('-')[0];
const same=(a,b)=>a&&b&&a.providerId===b.providerId&&a.league===b.league&&
 Date.parse(a.start)===Date.parse(b.start)&&String(a.home.id)===String(b.home.id)&&String(a.away.id)===String(b.away.id);
const keyFor=e=>root+'games/'+[e.league,e.providerId,Date.parse(e.start),e.home.id,e.away.id].map(encodeURIComponent).join('/');
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const write=(bucket,key,data,prev)=>bucket.put(key,JSON.stringify(data),{onlyIf:prev?{etagMatches:prev.etag}:{etagDoesNotMatch:'*'}});
const month=t=>iso(t).slice(0,7).replace('-','');

export async function discover(s,now,get=readJson){
 const until=now+4*60*minute;
 let rows;
 if(Object.hasOwn(resultFeeds,s.id))rows=await lowerResults(s.id,now,get);
 else{
  const months=[...new Set([month(now),month(until)])];
  rows=(await Promise.all(months.map(async stamp=>{
   const url='https://site.api.espn.com/apis/site/v2/sports/'+s.feed+'/scoreboard?dates='+stamp+'&limit=1000';
   const data=await get(url,5*minute);
   if(!Array.isArray(data.events)||data.events.length>=1000)throw Error('Incomplete fixture feed');
   return parseEspn(s,data,url);
  }))).flat();
 }
 const games=new Map(),ambiguous=new Set();
 for(const row of rows){
  if(row.scores||!(Date.parse(row.start)>now&&Date.parse(row.start)<=until)||!row.home?.id||!row.away?.id||
    !row.id||row.home.id===row.away.id||!row.source||/simulated|esports|virtual/i.test(row.home.name+' '+row.away.name))continue;
  const league=leagueFor(s);
  const event={id:league==='EPL'?'espn-epl-'+row.id:league+'|schedule-'+s.id+'-'+row.id,league,
   sport:'soccer',providerId:row.id,providerFeed:s.feed,feedLeagueId:row.feedLeagueId,start:iso(Date.parse(row.start)),
   home:row.home,away:row.away,neutral:row.neutral,openingPhase:row.openingPhase,openingSeason:row.openingSeason,
   source:{name:row.sourceName??'Competition schedule',url:row.source}};
  if(games.has(row.id)&&!same(games.get(row.id),event))ambiguous.add(row.id);
  games.set(row.id,event);
 }
 return [...games.values()].filter(e=>!ambiguous.has(e.providerId));
}

async function providerXI(event){
 if(!event.feedLeagueId||!/^\d+$/.test(event.providerId))return {status:'unsupported',updates:[]};
 const url='https://site.api.espn.com/apis/site/v2/sports/'+event.providerFeed+'/summary?event='+event.providerId;
 const summary=await readJson(url,45000);
 const c=summary.header?.competitions?.[0];
 if(!c||String(c.id)!==event.providerId||!String(c.uid).includes('~l:'+event.feedLeagueId+'~')||
   Date.parse(c.date)!==Date.parse(event.start)||c.status?.type?.name!=='STATUS_SCHEDULED'||
   !['home','away'].every(s=>String(c.competitors?.find(x=>x.homeAway===s)?.id)===event[s].id))return {status:'mismatch',updates:[]};
 const at=iso(Date.now());
 const both=matchNews(event,summary,at,url).filter(u=>u.type==='lineup');
 const updates=both.filter(u=>u.confirmed);
 const announcement=women[openingCompetitionId(event)]&&both.length===2&&
  summary.commentary?.some(c=>c.time?.value===0&&c.text==='Lineups are announced and players are warming up.')?
  {at,status:'confirmed',players:both.map(u=>({side:u.side,confirmed:true,source:u.source,observedAt:at,names:u.players.map(p=>p.name)}))}:undefined;
 return {status:updates.length===2?'published':'pending',updates,announcement};
}

export async function checkGame(event,bucket,clock=Date.now,load=checkLineupWatch,summary=providerXI,players=checkPlayers){
 const kick=Date.parse(event.start),now=clock();
 if(!(now<kick&&kick-now<=90*minute))return 'outside';
 const key=keyFor(event),stored=await bucket.get(key),old=await stored?.json();
 if(old&&now-Date.parse(old.checkedAt)<4*minute)return 'recent';
 const [watch,espn,sheets]=await Promise.allSettled([load(event),summary(event),playerCompetitions[event.league]?players(event):null]);
 const at=clock();
 if(at>=kick)return 'stopped';
 if(espn.value?.status==='mismatch')return 'mismatch';
 const checkedAt=iso(at);
 const lineupWatch=mergeWatch(old?.lineupWatch,watch.value??old?.lineupWatch);
 const updates=currentReports(old?.updates,[...(espn.value?.updates??[]),...officialLineups(event,sheets.value)],at);
 const inputs=openingUpdates(event,updates,lineupWatch,checkedAt);
 const confirmed=inputs.filter(r=>r.confirmed).length===2;
 const status=confirmed?'confirmed':inputs.length===2?'reported':inputs.length?'partial':
  watch.value?.status==='pending'||espn.value?.status==='pending'?'pending':'unavailable';
 const signature=JSON.stringify([reportsSignature(inputs),inputs.map(u=>[u.source?.url,!!u.officialSheet])]);
 const series=old?.series??[];
 if(!series.length||series.at(-1).signature!==signature){
  const forecast=openingForecast(event,checkedAt,inputs);
  const pressure=forecast?.pressure;
  series.push({at:checkedAt,status,signature,baseline:forecast?.yes??null,adjusted:pressure?.yes??null,
   players:inputs.map(u=>({side:u.side,confirmed:u.confirmed,source:u.source,sourceUpdatedAt:u.sourceUpdatedAt,
    observedAt:u.observedAt,names:u.players.filter(p=>p.starter).map(p=>p.name)}))});
 }
 if(clock()>=kick)return 'stopped';
 const sources={supplement:watch.value?.status??'failed',summary:espn.value?.status??'failed',
  league:sheets.value?['home','away'].map(s=>sheets.value[s]?.sheetCheck?.status):null};
 // Commentary-backed sheets belong to the independent study, never to ranking inputs.
 const fresh=espn.value?.announcement;
 const announcement=!fresh||JSON.stringify(old?.announcement?.players.map(x=>x.names))===JSON.stringify(fresh.players.map(x=>x.names))?old?.announcement:fresh;
 const doc={event,checkedAt,lineupWatch,updates,series,status,sources,announcement};
 if(series.length>90)throw Error('Unexpected revision count');
 return await write(bucket,key,doc,stored)?status:'concurrent';
}
export async function savedGame(event,bucket){
 if(!bucket||!openingCompetitionId(event))return null;
 const doc=await (await bucket.get(keyFor(event)))?.json();
 return same(doc?.event,event)&&Date.parse(doc.checkedAt)<Date.parse(event.start)?doc:null;
}

export function monitorSummary(state={}){
 const groups=Object.values(state.groups??{});
 return {instructions:'Use the linked private Site service credential. POST /api/lineup-monitor with X-Formline-Job: pregame and no request body. Repeat sequentially while more is true, at most 200 calls, then GET this endpoint to verify completedAt. If a run fails, retain prior data. No redeploy or external messages.',
  competitions:specs.length,completedAt:state.completedAt??null,startedAt:state.startedAt??null,
  checked:groups.length,verified:groups.filter(g=>g.ok).length,
  gaps:groups.filter(g=>!g.ok).map(g=>g.id),fixtures:groups.reduce((n,g)=>n+g.games.filter(e=>Date.parse(e.start)>Date.parse(state.startedAt)).length,0),
  more:!!state.running,results:state.results??{},lastRun:state.lastRun??null};
}

// Each service call performs a bounded unit of work. The caller follows "more"
// until the entire sweep completes. Conditional writes protect overlapping runs.
export async function sweep(bucket,clock=Date.now,scan=discover,check=checkGame){
 const stored=await bucket.get(stateKey),state=await stored?.json()??{groups:{}};
 const now=clock();
 if(!state.running){
  if(now-Date.parse(state.completedAt)<4*minute)return monitorSummary(state);
  state.running=true;state.startedAt=iso(now);state.results={};
 }
 const due=specs.filter(s=>{
  const last=state.groups[s.id];
  if(!last)return true;
  const age=now-Date.parse(last.attempt);
  return age>=(last.ok?60:15)*minute;
 });
 const waiting=Object.values(state.groups).flatMap(g=>g.games).filter(e=>{
  const t=Date.parse(e.start);
  return t>now&&t-now<=90*minute&&!(Date.parse(e.attempt)>=Date.parse(state.startedAt));
 }).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
 if(waiting.length){
  const e=waiting[0];
  let result;
  try{result=await check(e,bucket,clock)}catch{result='failed'}
  e.attempt=iso(now);
  state.results[result]=(state.results[result]??0)+1;
 }else if(due.length){
  await Promise.all(due.slice(0,4).map(async s=>{
   const old=state.groups[s.id];
   try{
    const games=await scan(s,now);
    for(const e of games)e.attempt=old?.games.find(p=>same(e,p))?.attempt;
    state.groups[s.id]={id:s.id,ok:true,attempt:iso(now),verified:iso(now),games};
   }catch{
    state.groups[s.id]={id:s.id,ok:false,attempt:iso(now),verified:old?.verified,
     games:(old?.games??[]).filter(e=>Date.parse(e.start)>now)};
   }
  }));
 }else{
  state.running=false;
  state.completedAt=iso(clock());
  state.lastRun={startedAt:state.startedAt,completedAt:state.completedAt,results:state.results};
 }
 if(!await write(bucket,stateKey,state,stored))throw Error('Concurrent sweep');
 return monitorSummary(state);
}

export async function monitorResponse(request,bucket,after){
 if(!bucket)return reply({error:'Shared storage unavailable'},503);
 const url=new URL(request.url);
 try{
  if(request.method==='GET'){
   const state=await (await bucket.get(stateKey))?.json();
   if(url.searchParams.has('league')){
    const {league,providerId,start,home,away}=Object.fromEntries(url.searchParams);
    if(![league,providerId,home,away].every(v=>v&&/^[a-zA-Z0-9_.-]{1,90}$/.test(v))||!Number.isFinite(Date.parse(start)))return reply({error:'Invalid reference'},400);
    const event={league,providerId,start,home:{id:home},away:{id:away},sport:'soccer'};
    const game=await savedGame(event,bucket);
    const group=state?.groups?.[specs.find(s=>leagueFor(s)===league)?.id];
    return reply({completedAt:state?.completedAt,verified:group?.verified,failed:group?.ok===false,game:game??null});
   }
   return reply(monitorSummary(state));
  }
  if(request.method!=='POST'||request.headers.get('X-Formline-Job')!=='pregame'||request.headers.has('Origin'))return reply({error:'Service request required'},403);
  const state=await sweep(bucket);
  return reply(after&&!state.more?await after(state):state);
 }catch{return reply({error:'Sweep unavailable'},503)}
}
