import {captureImpact} from '../core/impact-audit.mjs';
import {scouting,previewReader} from './xi-scout.mjs';
import {historyPlan,saveHistory,retryRoster,applyHistory} from './xi-history.mjs';
import labels from '../data/style-names.json' with {type:'json'};
import {lineupName} from '../core/opening-goal.mjs';
import {compareXI,estimateXI,identity,reliability,validXI,provider} from '../core/xi-trial.mjs';
import {sheets} from '../core/match-lab.mjs';
import {dayKey} from '../core/picks.mjs';
import {outcome} from '../core/history-trial.mjs';
import {savedGame} from './lineup-service.mjs';

import styles from '../data/early-style.json' with {type:'json'};
import women from '../data/women-study.json' with {type:'json'};
import australian from '../data/aus-pressure.json' with {type:'json'};

const ms=Date.parse,min=60000;
export const xiKey='xi-shadow/v1/records';
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const stageNames=['predicted','reported','confirmed'];
const eligible=(g,now)=>!g.missing&&!g.result&&ms(g.start)>now&&ms(g.start)<=now+72*60*min&&g.history.at(-1)?.early;
export function plan(games,state,now){
 const due=g=>{
  const check=state.checks[g.id];
  if(state.records){
   if(g.code==='aus.w.1'&&!check?.womenPreview)return 0;
   if(['aus.w.1','afc.champions'].includes(g.code)&&!check?.directoryV2)return 0;
   if(g.code==='por.1'&&!check?.evidence)return 0;
   if(!state.records[g.id]&&(check?.previews===undefined||g.code==='bel.1'&&!check.expanded))return 0;
  }
  return ms(check?.at)||0;
 };
 return games.filter(g=>eligible(g,now)&&now-due(g)>=min*(ms(g.start)-now<=110*min?8:ms(g.start)-now<=360*min?45:180))
  .sort((a,b)=>Number(ms(b.start)-now<=110*min)-Number(ms(a.start)-now<=110*min)||due(a)-due(b)||ms(a.start)-ms(b.start))
  .slice(0,32).map(({id,code,start,home,away,teams})=>({id,code,start,home,away,teams,
   savedPreview:state.records?.[id]?.predicted?.source==='ScoutingStats'?state.records[id].predicted.url:undefined}));
}
export function observe(record,g,v,x,history,now){
 if(!eligible(g,now)||ms(x.at)>now||!stageNames.includes(x.kind))return;
 const prior=record[x.kind];
 if(record.confirmed&&x.kind!=='confirmed')return;
 const previous=record.latest?.kind===x.kind?record.latest:prior;
 if(previous&&identity(previous.names)===identity(x.names)&&previous.source===x.source)return;
 const saved=new Date(now).toISOString();
 const snapshot={...x,saved,baselineAt:v.at,estimate:estimateXI(g,v,x,history,now)};
 // First prediction is immutable. Confirmed corrections replace only the final comparator.
 if(!prior||x.kind==='confirmed')record[x.kind]=snapshot;
 else record.latest=snapshot;
 (record.revisions??=[]).push({kind:x.kind,at:x.at,saved,source:x.source,url:x.url,names:x.names,p:snapshot.estimate?.q});
 record.revisions=record.revisions.slice(-8);
}
async function corroborate(g,v,bucket,now){
 if(ms(g.start)-now>110*min)return {};
 const doc=await savedGame({sport:'soccer',league:g.league,providerFeed:'soccer/'+g.code,providerId:g.provider,start:g.start,
  home:{id:g.teams[0]},away:{id:g.teams[1]}},bucket);
 const {conflict,xi}=sheets(v,doc,now,ms(g.start));
 if(!xi)return {conflict};
 const url=xi[0].url;
 return {conflict,official:{kind:'confirmed',names:xi.map(x=>x.players),formations:xi.map(x=>x.formation),
  at:xi.map(x=>x.observedAt??v.at).sort().at(-1),url,urls:xi.map(x=>x.url),
  source:new URL(url).hostname.endsWith('fotmob.com')?'FotMob':new URL(url).hostname}};
}
export function reportFor(state,now){
 const records=Object.values(state.records);
 const counts=Object.fromEntries(stageNames.map(k=>[k,records.filter(r=>r[k]).length]));
 const visible=records.filter(r=>ms(r.start)>now&&stageNames.some(k=>r[k])).sort((a,b)=>ms(a.start)-ms(b.start));
 const checks=Object.values(state.checks).filter(x=>ms(x.start)>now);
 return {at:new Date(now).toISOString(),counts,scored:visible.filter(r=>!r.conflict&&(r.confirmed??r.predicted??r.reported).estimate).length,sources:Object.entries(Object.groupBy(visible,r=>(r.confirmed??r.predicted??r.reported).source)).map(([name,items])=>({name,n:items.length})),upcoming:checks.length,failed:checks.filter(x=>x.failed).length,
  conflicts:records.filter(x=>x.conflict).length,reliability:reliability(records),
  comparisons:stageNames.map(stage=>({stage,all:compareXI(records,stage),top:compareXI(records,stage,true)})),
  fixtures:visible.map(r=>{
   const x=r.confirmed??r.predicted??r.reported;
   return {name:r.name,code:r.code,start:r.start,kind:r.conflict?'conflict':x.kind,source:x.source,url:x.url,at:x.at,updated:x.updated,
    estimate:r.conflict?null:x.estimate,checked:state.checks[r.id]?.at,failed:state.checks[r.id]?.failed};
  })};
}
export async function xiResponse(request,bucket,ledger,labKey){
 if(request.headers.get('X-Formline-Job')!=='shot-relay'||request.headers.has('Origin'))return reply({},403);
 const action=new URL(request.url).searchParams.get('xiTrial');
 const entry=await bucket.get(xiKey),state=await entry?.json()??{records:{},checks:{}};
 if(action==='verify'&&request.method==='GET'){
  return reply({at:state.report?.at,records:Object.values(state.records).filter(r=>r.confirmed&&!r.conflict&&r.audits?.length)
   .sort((a,b)=>ms(b.start)-ms(a.start)).slice(0,100).map(r=>({id:r.id,start:r.start,confirmed:r.confirmed,standing:r.standing,audits:[r.audits.at(-1)]}))});
 }
 if(action==='report')return reply(state.report??{});
 const {groups,ranking}=await ledger(),now=Date.now();
 const index=new Map(groups.flatMap(d=>[...(d.outlook??[]),...d.games]).map(g=>[g.id,g]));
 if(action==='history'&&request.method==='GET')return reply(await historyPlan(bucket,index,state.records,now));
 if(action==='history'&&request.method==='POST'){
  const text=await request.text();
  if(text.length>400000)return reply({},413);
  try{
   const result=await saveHistory(bucket,index,JSON.parse(text));
   return result?reply(result):reply({},409);
  }catch{return reply({},400)}
 }
 if(action==='plan'&&request.method==='GET')return reply({games:plan([...index.values()],state,now)});
 if(action!=='save'||request.method!=='POST')return reply({},405);
 const text=await request.text();
 if(text.length>250000)return reply({},413);
 const data=JSON.parse(text);
 if(!Array.isArray(data)||data.length>32||new Set(data.map(x=>x.id)).size!==data.length)return reply({},400);
 const extra=data.length?Object.values((await (await bucket.get(labKey))?.json())?.style??{}):[];
 const getPreview=previewReader();
 for(let {id,report,failed,primaryFailed,disputed,evidence=[]} of data){
  const g=index.get(id);
  if(!g||!eligible(g,Date.now()))continue;
  if(!report&&['aus.w.1','afc.champions'].includes(g.code)){
   try{report=await scouting({...g,savedPreview:state.records[id]?.predicted?.url},getPreview);if(report)failed=false}catch{failed=true}
  }
  const v=g.history.at(-1);
  const {official,conflict}=await corroborate(g,v,bucket,Date.now());
  const at=Date.now();
  if(ms(g.start)<=at+2000)continue;
  if(report&&(!validXI(report,g.start,at,g.code)))return reply({},400);
  const checked=Array.isArray(evidence)?evidence.filter(e=>e&&['pending','reported','predicted','confirmed','failed'].includes(e.status)&&ms(e.at)<=at&&ms(e.at)>=at-15*min&&
   ['ESPN','FotMob','A-Leagues','TotalOver'].includes(e.name)&&(e.status==='failed'&&!e.url||
    e.name==='TotalOver'&&provider({kind:'predicted',url:e.url},g.code)==='TotalOver'||
    e.name==='ESPN'&&e.url==='https://www.espn.com/soccer/match/_/gameId/'+g.provider||
    e.name==='FotMob'&&/^https:\/\/www\.fotmob\.com\/match\/\d+$/.test(e.url)||
    g.code==='aus.w.1'&&e.name==='A-Leagues'&&/^https:\/\/aleagues\.com\.au\/match\/a-league-women\/[a-z0-9-]+\/$/.test(e.url))).slice(0,4):[];
  if(report?.kind==='reported'&&provider(report,g.code)==='ESPN'&&report.url!=='https://www.espn.com/soccer/match/_/gameId/'+g.provider)return reply({},400);
  if(report)checked.push({name:provider(report,g.code),url:report.url,at:report.at,status:report.kind});
  state.checks[id]={womenPreview:true,directoryV2:true,evidence:checked,at:new Date(at).toISOString(),start:g.start,previews:true,scouting:true,previewFallback:true,expanded:true,primaryFailed:!!primaryFailed,failed:!!failed};
  const r=state.records[id]??{id,name:g.home+' vs '+g.away,start:g.start,code:g.code};
  const verified=report?.kind==='confirmed'?report:null;
  if(disputed||conflict||official&&verified&&identity(official.names)!==identity(verified.names)){
   r.conflict=true;state.records[id]=r;continue;
  }
  if(!official&&!report)continue;
  const history=[...new Map([...(g.code==='aus.1'?australian:[]),...(styles[g.code]??women.styles[g.code]??[]),
   ...extra.filter(s=>s.code===g.code)].map(x=>[x.id,x])).values()];
  const x=official??{...report,source:provider(report,g.code)};
  if(['The Stats Zone','Sports Mole','NerdyTips'].includes(x.source)){
   x.printed=x.names; x.names=resolvePreview(g,x.names,history,at);
  }
  if(x.kind==='confirmed'){
   if(!failed&&(!r.conflict||official&&verified))r.conflict=false;
   const reference=report?.roles?report:r.predicted;
   if(reference?.roles)x.roles=x.names.map((team,i)=>team.map(n=>reference.roles[i][reference.names[i].indexOf(n)]??'other'));
  }
  observe(r,g,v,x,history,at);
  if(r[x.kind])state.records[id]=r;
 }
 for(const r of Object.values(state.records)){
  const game=index.get(r.id);
  if(game?.code==='aus.w.1')retryRoster(game,r,women.styles[game.code]??[],Date.now());
 }
 await applyHistory(bucket,state,index);
 const end=Date.now();
 for(const [id,r] of Object.entries(state.records)){
  const g=index.get(id);
  if(ms(r.start)<end-180*86400000){delete state.records[id];continue}
  if(g?.result)r.y=outcome(g,end)??null;
  if(ranking._daily?.[dayKey(r.start)]?.some(t=>t.id===id&&!t.reconstructed&&ms(t.at)<ms(r.start)))r.top=true;
  if(ms(r.start)<=end)continue;
  const daily=ranking._daily?.[dayKey(r.start)];
  const positions=(ranking[id]??[]).filter(x=>x.positions?.['five//no']&&ms(x.at)<ms(r.start));
  const current=positions.at(-1);
  const previous=r.confirmed&&positions.filter(x=>ms(x.at)<ms(r.confirmed.saved)).at(-1);
  r.standing={rank:current?.positions['five//no'],changed:current?.at,prior:previous?.positions['five//no'],
   locked:daily?.some(t=>t.id===id&&!t.reconstructed&&ms(t.at)<ms(r.start)),checked:new Date(end).toISOString()};
 }
 for(const [id,x] of Object.entries(state.checks))if(ms(x.start)<=end)delete state.checks[id];
 captureImpact(state,index,groups.flatMap(d=>d.games),ranking,end);
 state.report=reportFor(state,end);
 state.report.audits=Object.values(state.records).filter(r=>r.audits?.length&&!r.conflict)
  .sort((a,b)=>ms(b.start)-ms(a.start)).slice(0,100).map(r=>({name:r.name,start:r.start,audit:r.audits.at(-1)}));
 state.report.tracked=Object.keys(state.impactCache).length;
 const ok=await bucket.put(xiKey,JSON.stringify(state),{onlyIf:entry?{etagMatches:entry.etag}:{etagDoesNotMatch:'*'}});
 return ok?reply({at:state.report.at}):reply({},409);
}

export function resolvePreview(g,lists,history,now){
 return lists.map((team,i)=>{
  const id=g.teams[i],pool=new Set(history.filter(r=>(r.h===id||r.a===id)&&ms(r.seen)<=now&&
   (!r.available||ms(r.available)<=now)&&ms(r.start)+21600000<=now&&now-ms(r.start)<365*86400000)
   .flatMap(r=>r.stats[Number(r.a===id)].xi));
  const chosen=team.map(raw=>{
   const name=lineupName(raw);
   if(pool.has(name))return raw;
   const candidates=[...pool].filter(key=>{
    const parts=labels[id]?.[key]?.split(' ')??[];
    return parts.some((_,j)=>j>0&&lineupName(parts.slice(j).join(' '))===name);
   });
   return candidates.length===1?labels[id][candidates[0]]:raw;
  });
  return new Set(chosen.map(lineupName)).size===11?chosen:team;
 });
}