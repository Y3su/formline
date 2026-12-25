import {signals} from './match-lab.mjs';
import {lineupName} from './opening-goal.mjs';
import {dayKey} from './picks.mjs';
import {gate} from './five-ml.mjs';

const ms=Date.parse,sum=a=>a.reduce((s,x)=>s+x,0);
const limit=(x,n)=>Math.max(-n,Math.min(n,x));
export const identity=names=>JSON.stringify(names.map(team=>team.map(lineupName).sort()));
export function provider(x,code){
 if(/^https:\/\/www\.fotmob\.com\/match\/\d+$/.test(x.url))return 'FotMob';
 if(code==='aus.w.1'&&x.kind==='confirmed'&&/^https:\/\/aleagues\.com\.au\/match\/a-league-women\/[a-z0-9-]+\/$/.test(x.url)&&ms(x.updated)<=ms(x.at)&&ms(x.at)-ms(x.updated)<=110*60000)return 'A-Leagues';
 if(x.kind==='reported'&&/^https:\/\/www\.espn\.com\/soccer\/match\/_\/gameId\/\d+$/.test(x.url))return 'ESPN';
 if(x.kind!=='predicted')return;
 if(['afc.champions','aus.w.1'].includes(code)&&/^https:\/\/totalover\.com\/football\/match\/[a-z0-9-]+-\d{4}-\d\d-\d\d-\d+$/.test(x.url))return 'TotalOver';
 if(code==='aus.w.1'&&/^https:\/\/ninjascore\.com\/match\/[a-z0-9-]+-\d+$/.test(x.url))return 'NinjaScore';
 const scout={'aus.w.1':'a-league-women','afc.champions':'afc-champions-league-elite'}[code];
 if(scout&&/^https:\/\/scoutingstats\.ai\/[a-z0-9-]+\/[a-z0-9-]+\/\d+$/.test(x.url)&&x.url.split('/')[3]===scout)return 'ScoutingStats';
 const slug={'bel.1':'belgium-first-division-a','por.1':'portugal-primeira-liga','afc.champions':'afc-champions-league'}[code];
 if(slug&&x.url?.startsWith('https://www.sportsgambler.com/lineups/football/'+slug+'/#lineup')&&/#lineup\d+$/.test(x.url))return 'SportsGambler';
 if(code==='ita.2'&&x.url==='https://www.fiuh.it/probabili-formazioni/serie-b/')return 'FIUH!';
 if(!x.updated||!(ms(x.updated)<=ms(x.at)&&ms(x.updated)>ms(x.at)-7*86400000))return;
 if(code==='por.1'&&/^https:\/\/nerdytips\.com\/match-details\/[a-z0-9-]+-prediction-\d+$/.test(x.url))return 'NerdyTips';
 if(code==='bel.1'&&/^https:\/\/mediapronos\.com\/pronostic-[a-z0-9-]+-compo-probable-\d\d-\d\d\/$/.test(x.url))return 'MédiaPronos';
 if(/^https:\/\/www\.thestatszone\.com\/[a-z0-9-]+-preview-[a-z0-9-]+-\d+$/.test(x.url))return 'The Stats Zone';
 if(/^https:\/\/www\.sportsmole\.co\.uk\/football\/[a-z0-9-]+\/preview\/[a-z0-9-]+_\d+\.html$/.test(x.url))return 'Sports Mole';
}
export function validXI(x,start,now,code){
 return ['confirmed','predicted','reported'].includes(x?.kind)&&ms(x.at)<=now&&now<ms(start)&&
  ms(x.at)>=now-15*60000&&!!provider(x,code)&&
  Array.isArray(x.names)&&x.names.length===2&&x.names.every(t=>Array.isArray(t)&&t.length===11&&new Set(t.map(lineupName)).size===11&&
    t.every(n=>typeof n==='string'&&n.length<=100&&lineupName(n)));
}
// Measure joint starts and early pressure with the actual personnel in each unit.
// A missing position or an unseen player contributes no adjustment.
function units(rows,id,names,roles){
 const games=rows.filter(r=>r.h===id||r.a===id).slice(0,12).map(r=>{
  const side=Number(r.a===id),own=r.stats[side],other=r.stats[1-side];
  return {xi:own.xi,shots:own.shots,allowed:other.shots};
 }).filter(r=>r.xi.length===11);
 if(games.length<4||roles?.length!==11)return {};
 const known=new Set(games.flatMap(r=>r.xi));
 const group=key=>names.map(lineupName).filter((n,i)=>roles[i]===key&&known.has(n));
 const attack=group('attack'),defence=group('defence'),keeper=group('keeper');
 const unit=(members,key)=>{
  if(members.length<2)return null;
  const pairs=members.flatMap((a,i)=>members.slice(i+1).map(b=>[a,b]));
  const counts=games.map(r=>pairs.filter(p=>p.every(n=>r.xi.includes(n))).length/pairs.length);
  const shared=sum(counts)/games.length;
  return {shared,effect:sum(games.map((r,i)=>(counts[i]-shared)*r[key]))/(games.length+12)};
 };
 const back=unit([...keeper,...defence],'allowed'),front=unit(attack,'shots');
 const keeperChanged=keeper.length===1?!games[0].xi.includes(keeper[0]):null;
 return {back,front,keeperChanged,defendersChanged:defence.length?defence.filter(n=>!games[0].xi.includes(n)).length:null};
}
export function estimateXI(g,v,x,history,now,minuteShots=false){
 const p=1-v.early.yes;
 if(!(p>0&&p<1&&ms(v.at)<=now&&now<ms(g.start)))return null;
 const prior=history.filter(r=>ms(r.seen)<=now&&(!r.available||ms(r.available)<=now)&&ms(r.start)+21600000<=now&&
  ms(g.start)-ms(r.start)<=365*86400000).sort((a,b)=>ms(b.start)-ms(a.start));
 const xi=x.names.map((players,i)=>({players,formation:x.formations?.[i]}));
 const measure=minuteShots?s=>s.shots+.5*s.box:undefined;
 const model=signals(prior,g,xi,now,measure);
 if(model?.player==null)return null;
 const groups=g.teams.map((id,i)=>units(prior,id,x.names[i],x.roles?.[i]));
 const joint=sum(groups.map(t=>(t.back?.effect??0)+(t.front?.effect??0)));
 const weight=x.kind==='confirmed'?1:.5;
 const shift=weight*limit(model.player-.01*joint+model.tactics-signals(prior,g,null,now,measure).tactics,.02);
 return {p,q:Math.max(.001,Math.min(.999,p+shift)),groups,matched:model.teams.map(t=>t.matched),player:model.player,joint};
}
export function compareXI(records,stage,topOnly=false){
 const rows=records.flatMap(r=>{
  const x=r[stage],a=x?.estimate;
  if(!a||![0,1].includes(r.y)||topOnly&&!r.top||stage==='confirmed'&&r.conflict||!(ms(a.historyAt??x.saved)<ms(r.start)))return [];
  return [{day:dayKey(r.start),current:a.p,original:a.p,league:a.p,test:a.q,y:r.y}];
 });
 const score=k=>rows.length?sum(rows.map(r=>(r[k]-r.y)**2))/rows.length:null;
 return {n:rows.length,days:new Set(rows.map(r=>r.day)).size,changed:rows.filter(r=>r.current!==r.test).length,
  live:score('current'),test:score('test'),review:gate(rows,'test')};
}
export function reliability(records){
 const sources=new Map();
 for(const r of records){
  const c=r.confirmed;
  if(!c||r.conflict)continue;
  for(const x of [r.predicted,r.reported]){
   if(!x||ms(x.saved)>=ms(c.saved))continue;
   const key=x.source+' · '+x.kind;
   const s=sources.get(key)??{source:key,n:0,matched:0,independent:0};
   s.n++;if(c.source!==x.source)s.independent++;
   x.names.forEach((team,i)=>{
    const actual=new Set(c.names[i].map(lineupName));
    s.matched+=team.filter(n=>actual.has(lineupName(n))).length;
   });
   sources.set(key,s);
  }
 }
 return [...sources.values()];
}
