import {compareXI,estimateXI,identity,reliability,validXI} from '../core/xi-trial.mjs';
import {sheets} from '../core/match-lab.mjs';
import {dayKey} from '../core/picks.mjs';
import {outcome} from '../core/history-trial.mjs';
import {savedGame} from './lineup-service.mjs';
import {sheetSource} from './soccer-sheets.mjs';
import styles from '../data/early-style.json' with {type:'json'};
import women from '../data/women-study.json' with {type:'json'};
import australian from '../data/aus-pressure.json' with {type:'json'};

const ms=Date.parse,min=60000;
export const xiKey='xi-shadow/v1/records';
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const stageNames=['predicted','reported','confirmed'];
const eligible=(g,now)=>!g.missing&&!g.result&&ms(g.start)>now&&ms(g.start)<=now+72*60*min&&g.history.at(-1)?.early;
export function plan(games,state,now){
 const due=g=>ms(state.checks[g.id]?.at)||0;
 return games.filter(g=>eligible(g,now)&&now-due(g)>=min*(ms(g.start)-now<=110*min?8:ms(g.start)-now<=360*min?45:180))
  .sort((a,b)=>Number(ms(b.start)-now<=110*min)-Number(ms(a.start)-now<=110*min)||due(a)-due(b)||ms(a.start)-ms(b.start))
  .slice(0,32).map(({id,code,start,home,away,teams})=>({id,code,start,home,away,teams}));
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
 return {at:new Date(now).toISOString(),counts,upcoming:checks.length,failed:checks.filter(x=>x.failed).length,
  conflicts:records.filter(x=>x.conflict).length,reliability:reliability(records),
  comparisons:stageNames.map(stage=>({stage,all:compareXI(records,stage),top:compareXI(records,stage,true)})),
  fixtures:visible.map(r=>{
   const x=r.confirmed??r.predicted??r.reported;
   return {name:r.name,code:r.code,start:r.start,kind:r.conflict?'conflict':x.kind,source:x.source,url:x.url,at:x.at,
    estimate:r.conflict?null:x.estimate,checked:state.checks[r.id]?.at,failed:state.checks[r.id]?.failed};
  })};
}
export async function xiResponse(request,bucket,ledger,labKey){
 if(request.headers.get('X-Formline-Job')!=='shot-relay'||request.headers.has('Origin'))return reply({},403);
 const action=new URL(request.url).searchParams.get('xiTrial');
 const entry=await bucket.get(xiKey),state=await entry?.json()??{records:{},checks:{}};
 if(action==='report')return reply(state.report??{});
 const {groups,ranking}=await ledger(),now=Date.now();
 const index=new Map(groups.flatMap(d=>[...(d.outlook??[]),...d.games]).map(g=>[g.id,g]));
 if(action==='plan'&&request.method==='GET')return reply({games:plan([...index.values()],state,now)});
 if(action!=='save'||request.method!=='POST')return reply({},405);
 const text=await request.text();
 if(text.length>250000)return reply({},413);
 const data=JSON.parse(text);
 if(!Array.isArray(data)||data.length>32||new Set(data.map(x=>x.id)).size!==data.length)return reply({},400);
 const extra=data.length?Object.values((await (await bucket.get(labKey))?.json())?.style??{}):[];
 for(const {id,report,failed} of data){
  const g=index.get(id);
  if(!g||!eligible(g,Date.now()))continue;
  const v=g.history.at(-1);
  const {official,conflict}=await corroborate(g,v,bucket,Date.now());
  const at=Date.now();
  if(ms(g.start)<=at+2000)continue;
  if(report&&(!sheetSource(g.code)||!validXI(report,g.start,at)))return reply({},400);
  state.checks[id]={at:new Date(at).toISOString(),start:g.start,failed:!!failed};
  const r=state.records[id]??{id,name:g.home+' vs '+g.away,start:g.start,code:g.code};
  const verified=report?.kind==='confirmed'?report:null;
  if(conflict||official&&verified&&identity(official.names)!==identity(verified.names)){
   r.conflict=true;state.records[id]=r;continue;
  }
  if(!official&&!report)continue;
  const history=[...new Map([...(g.code==='aus.1'?australian:[]),...(styles[g.code]??women.styles[g.code]??[]),
   ...extra.filter(s=>s.code===g.code)].map(x=>[x.id,x])).values()];
  const x=official??{...report,source:'FotMob'};
  if(x.kind==='confirmed'){
   if(!failed&&(!r.conflict||official&&verified))r.conflict=false;
   const reference=report?.roles?report:r.predicted;
   if(reference?.roles)x.roles=x.names.map((team,i)=>team.map(n=>reference.roles[i][reference.names[i].indexOf(n)]??'other'));
  }
  observe(r,g,v,x,history,at);
  if(r[x.kind])state.records[id]=r;
 }
 const end=Date.now();
 for(const [id,r] of Object.entries(state.records)){
  const g=index.get(id);
  if(ms(r.start)<end-180*86400000){delete state.records[id];continue}
  if(g?.result)r.y=outcome(g,end)??null;
  if(ranking._daily?.[dayKey(r.start)]?.some(t=>t.id===id&&!t.reconstructed&&ms(t.at)<ms(r.start)))r.top=true;
 }
 for(const [id,x] of Object.entries(state.checks))if(ms(x.start)<=end)delete state.checks[id];
 state.report=reportFor(state,end);
 const ok=await bucket.put(xiKey,JSON.stringify(state),{onlyIf:entry?{etagMatches:entry.etag}:{etagDoesNotMatch:'*'}});
 return ok?reply({at:state.report.at}):reply({},409);
}
