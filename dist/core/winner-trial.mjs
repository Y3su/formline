import {box,combinedTeamForecast} from './team.mjs';
import {scoreTable} from './soccer.mjs';

import {clamp,opposite} from './math.mjs';

export const version='winner-v2';
export const archiveVersion=l=>['NBA','NFL','EPL'].includes(l)?'winner-v1':version;
export const leagues=['NBA','NFL','ATP','WTA','EPL'];
const sides=['home','away'];
const sum=a=>a.reduce((s,x)=>s+x,0);
const weight=(a,fn,prior=5,half=6)=>{
 let n=prior,total=0;
 a.forEach((g,i)=>{const x=fn(g);if(Number.isFinite(x)){const w=2**(-i/half);total+=x*w;n+=w}});
 return total/n;
};
const both=fn=>Object.fromEntries(sides.map(k=>[k,fn(k)]));
const notes={basketball:'Recent net scoring per 100 possessions and starting-unit continuity',
 nfl:'Recent margin, passing efficiency and quarterback availability',
 soccer:'Recent attack against opposing defense, using xG where available and adjusting low scores',
 tennis:'Surface serve and return, workload and ratings with less confidence on thin surface records'};
function basketball(c,f){
 const form=both(k=>{
  const recent=c[k].recent.slice(0,15);
  const starters=new Set((box(recent[0]??{event:{result:{}}}).players??[]).filter(p=>p.starter).map(p=>p.id));
  return weight(recent,g=>{
   const b=box(g),pace=b.pace>50?b.pace:c.profile.pace;
   const overlap=(b.players??[]).filter(p=>p.starter&&starters.has(p.id)).length;
   const continuity=starters.size===5&&overlap>0 ? .75+.05*overlap:1;
   return continuity*clamp((g.own-g.against)*100/pace,-28,28);
  });
 });
 return team(c,f,.22*(form.home-form.away));
}
function football(c,f){
 const form=both(k=>{
  const a=c[k].recent.slice(0,10);
  const passing=weight(a,g=>{
   const qb=box(g).players?.filter(p=>p.role==='QB'&&p.attempts>=10&&Number.isFinite(p.passing))
    .sort((x,y)=>y.attempts-x.attempts)[0];
   return qb?clamp(qb.passing/qb.attempts-6.7,-3,3):null;
  },4,4);
  const uncertain=c.availability.some(u=>u.side===k&&u.role==='QB'&&u.playChance<1);
  return weight(a,g=>clamp(g.own-g.against,-21,21),4,4)+(uncertain?0:2*passing);
 });
 return team(c,f,.27*(form.home-form.away));
}
function team(c,f,delta){
 const expected=both(k=>f.expected[k]+(k==='home'?1:-1)*clamp(delta,-4,4)/2);
 return combinedTeamForecast(expected,c.profile,c.event.sport==='nfl'&&c.event.phase!=='postseason').probability;
}
function soccer(c,f){
 const rate=both(k=>{
  const signal=(s,own)=>weight(c[s].recent.slice(0,16),g=>{
   const x=box(g,own?g.side:opposite(g.side)).xg;
   const value=own?g.own:g.against;
   return Math.min(4,Number.isFinite(x) ? .8*x+.2*value:value)-c.profile.base;
  },6,5);
  return clamp(f.expected[k]+.18*(signal(k,true)+signal(opposite(k),false)),.2,5);
 });
 return scoreTable(rate.home,rate.away,-.045).probability;
}
export function soccerPair(profile,g,at){
 const now=Date.parse(at),p=g.projection;
 const prior=profile.input.filter(x=>x.scores?.length===2&&x.scores.every(v=>Number.isInteger(v)&&v>=0)&&
  Date.parse(x.start)+86400000<now&&(!x.resultAvailableBy||Date.parse(x.resultAvailableBy)<now))
  .sort((a,b)=>Date.parse(b.start)-Date.parse(a.start));
 const form=both(k=>prior.filter(x=>sides.some(side=>x[side].id===g[k].id)).slice(0,16)
  .map(x=>x.home.id===g[k].id?x.scores:[x.scores[1],x.scores[0]]));
 const history=both(k=>form[k].length),enough=Math.min(history.home,history.away)>=3;
 const signal=(side,i)=>weight(form[side],scores=>Math.min(4,scores[i])-profile.goalPrior,6,5);
 const rate=both(k=>clamp(p.expected[k]+.18*(signal(k,0)+signal(opposite(k),1)),.2,5));
 return {at,history,enough,news:0,base:p.probability,
  trial:enough?scoreTable(rate.home,rate.away,-.045).probability:p.probability,
  model:profile.id,reason:enough?'Recent goals scored and conceded, weighted by recency with a low-score adjustment.':'Fewer than three prior games per side. Current forecast retained.'};
}
function tennis(c,f){
 // Preserve the production ordering and best-of format. Reduce extreme odds
 // more when either player has few matches on this surface.
 const n=Math.min(...sides.map(k=>f.detail.records[k].record.matches));
 const reliability=n/(n+10);
 const power=(c.event.league==='WTA' ? .68 : .72)+.16*reliability;
 const p=clamp(f.probability.home,1e-8,1-1e-8);
 const home=1/(1+Math.exp(power*Math.log((1-p)/p)));
 return {home,away:1-home};
}
export function compare(engine,event,at){
 const c=engine.context(event,at),f=engine.forecast(event,at);
 const history=both(k=>c[k].recent.length);
 const enough=Math.min(...Object.values(history))>=3;
 const trial=enough?({basketball,nfl:football,soccer,tennis})[event.sport](c,f):f.probability;
 for(const p of [f.probability,trial]){
  if(!Object.values(p).every(x=>Number.isFinite(x)&&x>=0&&x<=1)||Math.abs(sum(Object.values(p))-1)>1e-5)throw Error('Invalid winner distribution');
 }
 return {at,history,enough,news:c.updates.length,base:f.probability,trial,model:f.version,
  reason:enough?notes[event.sport]:'Fewer than three prior games per side. Current forecast retained.'};
}

const top=p=>Object.keys(p).sort((a,b)=>p[b]-p[a])[0];
function metric(p,y){
 const best=top(p);
 return {brier:sum(Object.entries(p).map(([k,v])=>(v-Number(k===y))**2)),
  loss:-Math.log(Math.max(1e-9,p[y])),hit:Number(best===y),chance:p[best]};
}
export function measure(rows){
 const a=rows.filter(r=>r.enough&&Object.hasOwn(r.base,r.y)&&Object.hasOwn(r.trial,r.y))
   .map(r=>({day:new Date(Date.parse(r.start)+28800000).toISOString().slice(0,10),base:metric(r.base,r.y),trial:metric(r.trial,r.y)}));
 const n=a.length,days=Object.values(Object.groupBy(a,r=>r.day));
 const mean=fn=>n?sum(a.map(fn))/n:null;
 const stats=k=>Object.fromEntries(['brier','loss','hit','chance'].map(m=>[m,mean(r=>r[k][m])]));
 const base=stats('base'),trial=stats('trial');
 const gain=r=>r.base.brier-r.trial.brier,delta=mean(gain);
 const se=days.length>1?Math.sqrt(sum(days.map(d=>sum(d.map(r=>gain(r)-delta))**2))*days.length/(days.length-1))/n:null;
 return {n,days:days.length,base,trial,delta,se,review:n>=200&&days.length>=30&&delta>2.58*se&&trial.loss<=base.loss&&trial.hit>=base.hit};
}
