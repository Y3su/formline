import {dayKey,latest} from './picks.mjs';
// Keep the scored daily ledger authoritative when just one chunk has rolled over.
export function upcomingFive(games,outlook=[],now=Date.now()){
 const end=Date.parse(dayKey(now)+'T00:00:00+08:00')+8*86400000;
 const map=new Map();
 for(const g of [...outlook,...games]){
  if(!g.provider||!g.code)continue;
  const key=g.code+'/'+g.provider;
  if(g.result||g.missing||!(Date.parse(g.start)>now&&Date.parse(g.start)<end))continue;
  if(latest(g)?.early?.yes>0&&latest(g).early.yes<1)map.set(key,g);
 }
 return [...map.values()];
}

// Shortcuts roll with Manila midnight. A selected calendar date stays absolute.
export function homeDates(now=Date.now()){
 const today=dayKey(now),tomorrow=dayKey(now+86400000);
 const dates=Array.from({length:8},(_,i)=>dayKey(now+i*86400000));
 return {today,tomorrow,dates};
}
export function homeWindow(games,outlook=[],range='week',now=Date.now()){
 const {today,tomorrow,dates}=homeDates(now);
 const day=range==='week'?null:range==='1'?tomorrow:dates.includes(range)?range:today;
 const fixtures=new Map();
 for(const g of [...outlook,...games]){
  const id=g.provider&&g.code?g.code+'/'+g.provider:g.id;
  if(!fixtures.has(id)||!g.missing&&Date.parse(g.start)>now||fixtures.get(id).id===g.id)fixtures.set(id,g);
 }
 const pool=[...fixtures.values()].filter(g=>!g.result&&!g.missing&&Date.parse(g.start)>now&&
  (day?dayKey(g.start)===day:dates.includes(dayKey(g.start))));
 return {day,pool};
}

// Preserve the original Top 10 numbers after earlier kickoffs. Extras are
// ranked separately and are never written into the locked results ledger.
export function homeRanks(list,limit,locked=false){
 const fixed=locked?list.filter(r=>r.g.fixed).sort((a,b)=>a.g.fixed.rank-b.g.fixed.rank):[];
 const rest=locked?list.filter(r=>!r.g.fixed):list;
 const start=locked?11:1;
 const size=locked&&!fixed.length?limit:limit-start+1;
 const shown=[...fixed.map(r=>({...r,position:r.g.fixed.rank})),
  ...rest.slice(0,size).map((r,i)=>({...r,position:start+i}))];
 const next=size<rest.length?[start+size,start+Math.min(size+10,rest.length)-1]:null;
 return {shown,next};
}
