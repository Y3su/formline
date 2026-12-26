import {dayKey} from './picks.mjs';
import {clamp,gate} from './five-ml.mjs';

const keys=['current','attack','reliable'];
const sum=a=>a.reduce((s,n)=>s+n,0);
const limit=(x,b)=>Math.max(-b,Math.min(b,x));
const valid=x=>Number.isFinite(x)&&x>0&&x<1;

// Centered rates are shrunk to the competition mean before matching opponents.
// Weight historical box attempts more than shots outside the area.
export function exposure(rows,ids,now,kick,shotsOnly=false){
 const prior=rows.filter(r=>Date.parse(r.seen)<=now&&(!r.available||Date.parse(r.available)<=now)&&
  Date.parse(r.start)+21600000<=now&&kick-Date.parse(r.start)<=365*86400000)
  .sort((a,b)=>Date.parse(b.start)-Date.parse(a.start));
 if(prior.length<30||!ids||ids.length!==2)return null;
 const danger=t=>t.shots+.8*t.box+(shotsOnly?0:.2*t.corners);
 const mean=sum(prior.flatMap(r=>r.stats.map(danger)))/(2*prior.length);
 if(!(mean>0))return null;
 const teams=ids.map((id,i)=>{
  const sample=prior.filter(r=>r.h===id||r.a===id).slice(0,20);
  if(sample.length<4)return;
  let attack=0,allowed=0,total=0;
  for(const r of sample){
   const j=Number(r.a===id);
   const weight=(i===j?1:.6)*2**(-(kick-Date.parse(r.start))/(100*86400000));
   attack+=weight*danger(r.stats[j]);
   allowed+=weight*danger(r.stats[1-j]);
   total+=weight;
  }
  const ratio=x=>Math.log((x/mean+12)/(total+12));
  return {n:sample.length,for:ratio(attack),against:ratio(allowed),last:sample[0].id,seen:sample[0].seen};
 });
 if(!teams.every(Boolean))return null;
 const sides=teams.map((t,i)=>limit(t.for+teams[1-i].against,.9));
 const relative=sum(sides.map(x=>Math.exp(.4*x)))/2;
 return {teams,sides,relative,shotsOnly};
}

export function candidate(r,x){
 const base=x?r.historyP:r.enhanced;
 const adjusted=x?base**x.relative+(r.tactics-r.pace)+(r.enhanced-r.tactics):base;
 const attack=clamp(r.current+limit(adjusted-r.current,.04));
 const confidence=Math.min(1,r.score/100);
 const reliable=clamp(r.league+(attack-r.league)*confidence);
 const penalty=.025*(1-confidence)+Math.min(.02,r.disagreement/2)+(r.conflict ? .025 : 0);
 return {attack,reliable,priority:reliable-penalty};
}

const sorted=(rows,k)=>rows.slice().sort((a,b)=>b[k]-a[k]||a.start.localeCompare(b.start)||a.id.localeCompare(b.id));
function summary(rows,k){
 const graded=rows.filter(r=>r.y!=null),n=graded.length;
 const avg=fn=>n?sum(graded.map(fn))/n:null;
 return {total:rows.length,n,days:new Set(graded.map(r=>r.day)).size,w:sum(graded.map(r=>r.y)),
  mean:avg(r=>r[k]),brier:avg(r=>(r[k]-r.y)**2),loss:avg(r=>-Math.log(clamp(r.y?r[k]:1-r[k])))};
}
export function riskReport(state,current,games,now){
 const day=dayKey(now),at=new Date(now).toISOString();
 const byId=new Map(games.map(g=>[g.id,g]));
 const field=current.filter(r=>r.day===day&&Date.parse(r.start)>now+5000&&Date.parse(r.at)<=now&&
  Date.parse(r.versionAt)<=now&&keys.every(k=>valid(r[k])));
 if(field.length&&!state[day]){
  const rows=field.map(r=>{
   const {id,home,away,start,code,original,league,current,attack,reliable,priority,confirmed,score,versionAt}=r;
   return {id,day,home,away,start,code,original,league,current,attack,reliable,priority,confirmed,score,versionAt,pressure:!!r.exposure};
  });
  state[day]={at,rows};
 }
 const days=Object.values(state);
 for(const d of days)for(const r of d.rows){
  const g=byId.get(r.id),f=g?.result;
  if(!g)continue;
  delete r.y;
  if(g.code!==r.code||g.start!==r.start||r.home!==g.home||r.away!==g.away||g.missing||
    !(Date.parse(d.at)<Date.parse(r.start)&&Date.parse(r.start)<Date.parse(f?.at)&&Date.parse(f.at)<=now)||
    f.status!=='Final'||!f.clock||typeof f.early!=='boolean'||
    (Number.isFinite(f.seconds)&&(f.seconds<0||f.early!==(f.seconds<300))))continue;
  r.y=Number(!f.early);
 }
 const all=days.flatMap(d=>d.rows),settled=all.filter(r=>r.y!=null);
 const groups=keys.map(k=>{
  const order=k==='reliable'?'priority':k;
  const lists=days.map(d=>sorted(d.rows,order));
  const bands=[3,5,10].map(n=>summary(lists.flatMap(list=>list.slice(0,n)),k));
  const today=sorted(state[day]?.rows??[],order).slice(0,10);
  return {k,bands,all:summary(all,k),today:today.map(r=>({id:r.id,home:r.home,away:r.away,p:r[k],y:r.y,score:r.score})),
   review:k!=='current'&&gate(settled,k)&&gate(days.flatMap(d=>sorted(d.rows,'current').slice(0,10)).filter(r=>r.y!=null),k)};
 });
 return {day,at:state[day]?.at,days:days.length,groups,pressure:field.filter(x=>x.exposure).length,field:field.length};
}
