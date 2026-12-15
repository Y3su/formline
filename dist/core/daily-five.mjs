import {dayKey,latest} from './picks.mjs';
import {features,policy} from './five-ml.mjs';
export const atTime=(g,at)=>g.history.findLast(v=>v.at<=at&&Date.parse(v.at)<Date.parse(g.start)&&v.early);
export function freeze(games,at,filter=false,limit=10){
 return games.filter(g=>dayKey(g.start)===dayKey(at)&&!g.missing&&!g.result&&Date.parse(g.start)>Date.parse(at))
 .flatMap(g=>{
  const v=atTime(g,at);
  if(!v||!(v.early.yes>0&&v.early.yes<1))return [];
  const p=1-v.early.yes,tier=policy(features(v.early),p);
  return filter&&tier!=='Qualified'?[]:[{id:g.id,p,tier,at,versionAt:v.at}];
 }).sort((a,b)=>b.p-a.p||a.id.localeCompare(b.id)).slice(0,limit).map((r,i)=>({...r,rank:i+1}));
}
// The old ledger saved only rank changes. Reconstruct the earliest visible
// board of that date. Never mix later replacement games into the same list.
export function attachDaily(games,log,now=Date.now()){
 const today=dayKey(now);
 for(const [day,group] of Object.entries(Object.groupBy(games,g=>dayKey(g.start)))){
  if(day>today)continue;
  let entries=log._daily?.[day];
  if(!entries&&(day<today||group.every(g=>Date.parse(g.start)<=now))){
   const midnight=new Date(day+'T00:00:00+08:00').toISOString();
   const visible=group.flatMap(g=>(log[g.id]??[]).filter(r=>r.positions['five//no']&&Date.parse(r.at)<Date.parse(g.start)));
   const first=visible.map(r=>r.at).sort()[0];
   if(!first)continue;
   const at=first<midnight?midnight:first;
   entries=group.flatMap(g=>{
    const rank=log[g.id]?.findLast(r=>r.at<=at)?.positions['five//no'],v=atTime(g,at);
    return v&&rank<=10&&Date.parse(g.start)>Date.parse(at)?[{id:g.id,rank,p:1-v.early.yes,versionAt:v.at,at,reconstructed:true}]:[];
   }).sort((a,b)=>a.rank-b.rank).filter((r,i,a)=>a.findIndex(x=>x.rank===r.rank)===i);
  }
  if(entries)for(const g of group){
   g.dayLocked=true;
   g.fixed=entries.find(x=>x.id===g.id);
  }
 }
 return games;
}
export function auditRows(games,cutoff){
 return games.flatMap(g=>{
  const v=latest(g),r=g.result;
  if(r?.status!=='Final'||!r.clock||typeof r.early!=='boolean'||!(Date.parse(r.at)<=cutoff&&Date.parse(r.at)>Date.parse(g.start))||
   !(Date.parse(v?.at)<Date.parse(g.start))||!v.early)return [];
  const x=features(v.early);
  if(!x)return [];
  return [{key:g.code+':'+g.provider,day:dayKey(g.start),start:g.start,available:Date.parse(r.at),x,y:Number(!r.early),
   league:x[0],original:v.ml?.original??1-v.early.yes,current:1-v.early.yes,at:v.at,
   ...(v.ml&&v.ml.run<=v.at?{...v.ml.estimates,run:v.ml.run}:{}),
   fixed:!g.fixed?.reconstructed&&!!g.fixed,confirmed:v.confirmed}];
 });
}
