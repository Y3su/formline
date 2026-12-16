import {openingPressure} from './pressure.mjs';
import {firstGoalPair} from './first-goal.mjs';
import {lineupName} from './opening-goal.mjs';
import {dayKey} from './picks.mjs';

const valid=p=>Number.isFinite(p)&&p>0&&p<1;
const sides=['home','away'];
export function confirmedSheet(series,start,at){
 const row=series?.filter(x=>Date.parse(x.at)<=Date.parse(at)&&Date.parse(x.at)<Date.parse(start)).at(-1);
 if(!row||row.status!=='confirmed'||row.players?.length!==2)return null;
 const players=sides.map(s=>row.players.find(x=>x.side===s));
 if(!players.every(x=>x?.confirmed&&x.names?.length===11&&x.names.every(lineupName)&&new Set(x.names.map(lineupName)).size===11&&
  /^https:\/\//.test(x.source?.url)&&[x.observedAt,x.sourceUpdatedAt].every(t=>!t||Date.parse(t)<=Date.parse(row.at))))return null;
 return players.map(x=>({type:'lineup',side:x.side,confirmed:true,source:x.source,at:row.at,observedAt:x.observedAt??row.at,sourceUpdatedAt:x.sourceUpdatedAt,players:x.names.map(name=>({name,starter:true}))}));
}

// The published prediction is a read-only comparator. No trial value enters the ledger.
export function compareGame(g,clocks,style,series,at){
 const t=Date.parse(at);
 const v=g.history.filter(x=>Date.parse(x.at)<=t).at(-1);
 if(g.result||g.missing||!(t<Date.parse(g.start))||!valid(v?.early?.yes)||!valid(v.early.average))return;
 const [home,away]=g.teams,season=g.openingSeason??clocks[0]?.[1];
 const fixture={season,start:g.start,home,away,phase:'competition',neutral:g.neutral===true};
 const pair=firstGoalPair(clocks,fixture,at);
 const sheet=confirmedSheet(series,g.start,at);
 const base=openingPressure(style,fixture,at,pair);
 const actual=sheet&&base&&openingPressure(style,fixture,at,pair,sheet);
 const use=actual?.clubs.every(c=>c.xi==='Confirmed'&&c.matched>=7);
 const chosen=use?actual:base;
 const risk=chosen?.yes;
 const change=risk-v.early.average;
 const flags=[];
 if(chosen){
  if(chosen.pace>pair.yes+.002)flags.push('Opening shots and corners');
  if(chosen.tactics>chosen.pace+.001)flags.push('Prior formation');
  if(use&&risk>base.yes+.001)flags.push('Starting XI');
 }
 return {at,referenceAt:v.at,current:v.early.yes,average:v.early.average,team:pair?.yes,pace:base?.pace,tactics:base?.tactics,previous:base?.yes,
  confirmed:use?risk:undefined,confidence:use?'Confirmed XI':sheet?'Limited XI history':base?'Previous XI':'Limited data',
  risk,flags,level:!chosen?'Insufficient history':change>=.01?'Elevated':change<=-.01?'Lower':'Near average',
  clubs:chosen?.clubs.map(c=>({matches:c.n,shots:c.shots,allowed:c.allowed,shape:c.shape,matched:c.matched})),
  sheet:sheet?.map(x=>({side:x.side,at:x.at,observedAt:x.observedAt,sourceUpdatedAt:x.sourceUpdatedAt,url:x.source.url,names:x.players.map(p=>p.name)}))};
}
const mean=a=>a.reduce((n,x)=>n+x,0)/a.length;
const brier=(x,k)=>(x[k]-x.y)**2;
const log=(x,k)=>-Math.log(x.y?x[k]:1-x[k]);
export function evaluate(records){
 const keys=['average','current','team','pace','tactics','previous','confirmed'];
 const rows=records.flatMap(r=>{
  const a=r.versions.at(-1);
  if(!a||!keys.every(k=>valid(a[k]))||typeof r.early!=='boolean'||!(Date.parse(a.at)<Date.parse(r.start)))return [];
  return [{...a,day:dayKey(Date.parse(r.start)),y:Number(r.early)}];
 });
 const n=rows.length,groups=Object.values(Object.groupBy(rows,r=>r.day)),days=groups.length;
 const scores=n?Object.fromEntries(keys.map(k=>[k,mean(rows.map(x=>brier(x,k)))])):{};
 const clear=(k,ref)=>{
  const diff=x=>brier(x,ref)-brier(x,k),gain=scores[ref]-scores[k];
  const se=Math.sqrt(groups.reduce((s,g)=>s+g.reduce((z,x)=>z+diff(x)-gain,0)**2,0)*days/(days-1))/n;
  return gain>2.58*se&&mean(rows.map(x=>log(x,k)-log(x,ref)))<=0;
 };
 const eligible=n>=200&&days>=30?['pace','tactics','previous','confirmed'].filter(k=>
  ['average','current','team',...(k==='confirmed'?['previous']:[])].every(ref=>clear(k,ref))).sort((a,b)=>scores[a]-scores[b]):[];
 return {n,days,scores,selected:eligible[0]??'current',ready:!!eligible.length};
}
