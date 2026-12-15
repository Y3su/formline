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
