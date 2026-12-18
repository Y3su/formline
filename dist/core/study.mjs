import {dayKey,quoteFor} from './picks.mjs';
import {atTime} from './daily-five.mjs';
import {policy,features} from './five-ml.mjs';
export const firstDay='2026-12-15',lastDay='2027-01-13';
export const dates=Array.from({length:30},(_,i)=>dayKey(Date.parse(firstDay)+i*86400000));
const m={market:'five',side:'no'};
const ph='1xBet Philippines';
function price(g,lock,now){
 const kick=Date.parse(g.start);
 // A quote must be fresh at lock or first observed between publication and kickoff.
 let exact,observed;
 for(const v of g.history){
  const at=Date.parse(v.at);
  if(!(at<kick&&at<=now))continue;
  const seen=v.observedFive;
  const fresh=t=>Date.parse(t)<=at&&Date.parse(t)>=Math.max(at,lock)-600000;
  if(at<=lock&&seen?.status==='suspended')observed=undefined;
  if((!observed||at<=lock)&&seen?.bookmaker===ph&&seen.source&&fresh(seen.at)&&seen.status!=='suspended'&&
     [seen.no,seen.yes].every(n=>Number.isFinite(n)&&n>1))observed=seen.no;
  const q=v.quotes?.find(q=>q.market==='five'&&q.line===undefined&&q.rule==='elapsed_lt_300');
  if(at<=lock&&q?.status==='suspended')exact=undefined;
  if((!exact||at<=lock)&&q?.bookmaker===ph&&q.sourceUrl&&fresh(q.observedAt)&&quoteFor(v,m,Math.max(at,lock))?.status==='active')exact=q.prices.no;
 }
 return {exact,observed:exact?undefined:observed};
}
function stats(rows){
 const done=rows.filter(x=>x.y!=null),n=done.length;
 const sum=f=>done.reduce((a,r)=>a+f(r),0);
 const returns=k=>{
  const count=sum(r=>Number(!!r[k]));
  const net=sum(r=>r[k]?r.y*r[k]-1:0);
  return {count,net,roi:count?net/count:null};
 };
 return {total:rows.length,n,w:sum(r=>r.y),mean:n?sum(r=>r.p)/n:null,brier:n?sum(r=>(r.p-r.y)**2)/n:null,
  exact:returns('exact'),observed:returns('observed')};
}
export function study(games,log,now){
 const today=dayKey(now),byId=new Map(games.map(g=>[g.id,g]));
 const rows=[],days=[];
 for(const day of dates){
  if(day>today)break;
  const top=log._daily?.[day]??[],at=top[0]?.at;
  const daily=[];
  // On the first day the existing daily list contained all nine eligible matches.
  const field=log._study?.[day]??(day===firstDay?top:[]);
  if(at&&Date.parse(at)<=now)for(const slot of field){
   const g=byId.get(slot.id);
   if(!g||dayKey(g.start)!==day||Date.parse(g.start)<=Date.parse(at))continue;
   const v=atTime(g,at);
   if(!v)continue;
   const r=g.result;
   const y=r?.clock&&r.status==='Final'&&Date.parse(r.at)<=now&&Date.parse(r.at)>Date.parse(g.start)&&typeof r.early==='boolean'?Number(!r.early):null;
   daily.push({id:g.id,rank:slot.rank,home:g.home,away:g.away,competition:g.competition,start:g.start,
    score:y==null?null:r.score,seconds:y==null?null:r.seconds,p:slot.p,y,tier:slot.tier??policy(features(v.early),slot.p),top:top.some(t=>t.id===g.id),...price(g,Date.parse(at),now)});
  }
  rows.push(...daily);
  days.push({day,at,n:daily.length,matches:daily,top:stats(daily.filter(x=>x.top)),all:stats(daily)});
 }
 const groups={'Top 10':rows.filter(r=>r.top),'All eligible':rows,'Outside Top 10':rows.filter(r=>!r.top)};
 for(const tier of ['Qualified','Watchlist','Excluded'])groups[tier]=rows.filter(r=>r.tier===tier);
 const bands={};
 for(const [lo,hi] of [[0,80],[80,85],[85,90],[90,95],[95,100]])bands[lo+'–'+hi+'%']=rows.filter(r=>r.p>=lo/100&&r.p<hi/100);
 const summarize=obj=>Object.fromEntries(Object.entries(obj).map(([k,a])=>[k,stats(a)]));
 return {at:new Date(now).toISOString(),days,groups:summarize(groups),bands:summarize(bands)};
}
