import {box,combinedTeamForecast} from './team.mjs';
import {scoreTable} from './soccer.mjs';
import {tennisDistribution} from './tennis.mjs';
import {clamp,opposite} from './math.mjs';

export const version='winner-v1';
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
 tennis:'Surface serve and return results, recent set margin and short recovery'};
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
function tennis(c,f){
 const form=both(k=>{
  const all=c[k].recent.slice(0,20);
  const same=all.filter(g=>c.event.surface&&c.event.surface!=='Unreported'&&g.event.surface===c.event.surface);
  const points=weight(same,g=>{
   const b=box(g);
   return b.servePoints&&b.returnPoints?b.serveWon/b.servePoints+b.returnWon/b.returnPoints-1:null;
  },7);
  const fatigue=all.filter(g=>Date.parse(c.event.start)-Date.parse(g.event.start)<48*3600000)
   .reduce((n,g)=>n+(g.event.result.totalGames??0),0);
  return .1*points+.006*weight(same.length>=4?same:all,g=>g.own-g.against)-.00018*Math.max(0,fatigue-25);
 });
 const serve=both(k=>clamp(f.detail.serve[k]+clamp(form[k]-.5*form[opposite(k)],-.018,.018),.4,.81));
 return tennisDistribution(serve.home,serve.away,f.detail.bestOf,c.event.decidingBreaker??7).probability;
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
