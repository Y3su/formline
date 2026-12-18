import {dayKey} from './picks.mjs';
import {features} from './five-ml.mjs';
import {atTime} from './daily-five.mjs';
import {flags,labels} from './loss-factors.mjs';

export function lockedReviews(games,log,now){
 const byId=new Map(games.map(g=>[g.id,g])),seen=new Set(),rows=[];
 for(const [day,top] of Object.entries(log._daily??{})){
  const ids=new Set(top.map(x=>x.id));
  for(const slot of log._study?.[day]??top){
   const g=byId.get(slot.id),r=g?.result,lock=Date.parse(slot.at);
   if(!g||seen.has(g.id)||slot.reconstructed||dayKey(g.start)!==day||!(slot.p>0&&slot.p<1&&lock<Date.parse(g.start))||
    r?.status!=='Final'||!r.clock||typeof r.early!=='boolean'||!(Date.parse(r.at)>Date.parse(g.start)&&Date.parse(r.at)<=now)||
    (Number.isFinite(r.seconds)&&(r.seconds<0||(r.seconds<300)!==r.early)))continue;
   const v=slot.versionAt?g.history.find(h=>h.at===slot.versionAt&&h.early):atTime(g,slot.at);
   if(!v||!(Date.parse(v.at)<=lock)||!(Math.abs(1-v.early.yes-slot.p)<1e-7))continue;
   seen.add(g.id);
   const last=atTime(g,g.start)??v;
   const x=features(v.early);
   const codes=flags(x);
   const late=last.at>slot.at&&Date.parse(last.at)<Date.parse(g.start);
   const changes=[];
   if(late&&!v.confirmed&&last.confirmed)changes.push('Both lineups were confirmed after the lock.');
   if(late&&v.early.yes+0.005<=last.early.yes)changes.push('The final pregame no-goal probability fell by '+((last.early.yes-v.early.yes)*100).toFixed(2)+' pp.');
   const first=['home','away'].includes(r.first)?g[r.first]:null;
   const i=r.first==='home'?0:r.first==='away'?1:-1;
   const clubs=v.early.clubs;
   const context=i>=0&&clubs?.length===2?first+' scored first early in '+clubs[i].scoredFirst+' of '+clubs[i].n+' prior games. '+g[i?'home':'away']+' conceded first early in '+clubs[1-i].concededFirst+' of '+clubs[1-i].n+'.':null;
   rows.push({id:g.id,day,at:slot.at,rank:slot.rank,top:ids.has(g.id),p:slot.p,y:Number(!r.early),x,codes,
    home:g.home,away:g.away,competition:g.competition,start:g.start,first,context,changes,seconds:r.seconds,
    source:r.source,confirmed:!!v.confirmed,latest:late?1-last.early.yes:null,finalAt:late?last.at:null});
  }
 }
 return rows;
}
export function lossReport(rows,now){
 const top=rows.filter(r=>r.top),lost=top.filter(r=>!r.y);
 const stats=a=>({n:a.length,lost:a.filter(r=>!r.y).length,expected:a.reduce((s,r)=>s+1-r.p,0)});
 const factors=Object.keys(labels).flatMap(code=>{
  const withFlag=stats(top.filter(r=>r.codes.includes(code)));
  if(!withFlag.lost)return [];
  return [{code,...withFlag,without:stats(top.filter(r=>!r.codes.includes(code)))}];
 });
 return {at:new Date(now).toISOString(),...stats(top),factors,
  losses:lost.sort((a,b)=>b.start.localeCompare(a.start)).map(({x,...r})=>r)};
}
