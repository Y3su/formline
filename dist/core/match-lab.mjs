import {dayKey} from './picks.mjs';
import {lineupName} from './opening-goal.mjs';
import {formation} from './opening-style.mjs';
import {gate,clamp} from './five-ml.mjs';

const ms=Date.parse,minute=60000;
const sum=a=>a.reduce((s,x)=>s+x,0);
const avg=a=>a.length?sum(a)/a.length:null;
const bound=(x,n)=>Math.min(n,Math.max(-n,x));
const pressure=x=>x.shots+.5*x.box+.25*x.corners;
const valid=p=>Number.isFinite(p)&&p>0&&p<1;
const sides=['home','away'];

export function sheets(v,doc,now,kick){
 const inputs=[v.confirmed?v.xi:null,v.trialXI];
 for(const report of [doc?.series?.at(-1),doc?.announcement]){
  if(report?.status==='confirmed'&&ms(report.at)<=now)inputs.push(report.players.map(x=>({...x,url:x.source?.url,players:x.names,observedAt:x.observedAt??report.at})));
 }
 const pairs=inputs.filter(Boolean).map(list=>sides.map(side=>list.find(t=>t.side===side))).filter(pair=>pair.every(t=>{
  const time=ms(t?.observedAt??v.at);
  return time<=now&&time<kick&&time>=kick-100*minute&&/^https:\/\//.test(t?.url)&&t.players?.length===11&&
   t.players.every(lineupName)&&new Set(t.players.map(lineupName)).size===11;
 }));
 const conflict=pairs.some(p=>p.some((t,i)=>{
  const names=new Set(pairs[0][i].players.map(lineupName));
  return t.players.some(n=>!names.has(lineupName(n)));
 }));
 return {conflict,xi:conflict?null:pairs[0],sources:[...new Set(pairs.flat().map(x=>x.url))]};
}

// Each ablation adds one signal. All deltas refer to P(no goal).
export function signals(rows,g,xi,now,measurePressure=pressure){
 const kick=ms(g.start);
 const prior=rows.filter(r=>ms(r.seen)<=now&&(!r.available||ms(r.available)<=now)&&ms(r.start)+21600000<=now&&kick-ms(r.start)<=365*86400000)
  .sort((a,b)=>ms(b.start)-ms(a.start));
 const mean=avg(prior.flatMap(r=>r.stats.map(measurePressure)));
 if(prior.length<30||!mean)return null;
 const teams=g.teams.map((id,i)=>{
  const games=prior.filter(r=>r.h===id||r.a===id).slice(0,12).map(r=>{
   const side=Number(r.a===id),t=r.stats[side],opp=r.stats[1-side];
   return {...t,against:measurePressure(opp),attack:measurePressure(t),weight:(side===i?1:.65)*2**(-(kick-ms(r.start))/(120*86400000))};
  });
  if(games.length<4)return;
  const w=sum(games.map(x=>x.weight));
  const rate=key=>sum(games.map(x=>x.weight*(x[key]-mean)))/(w+8);
  const shape=formation(xi?.[i].formation)??games.find(x=>x.shape)?.shape;
  const same=games.filter(x=>shape&&x.shape===shape);
  const tactical=same.length<2?0:sum(same.map(x=>x.attack+x.against-2*mean-rate('attack')-rate('against')))/(same.length+12);
  const full=games.filter(x=>x.xi.length===11);
  const names=xi?.[i].players.map(lineupName)??[];
  const known=names.filter(n=>full.some(x=>x.xi.includes(n)));
  let player=null;
  if(full.length>=4&&known.length>=7){
   const baseline=sum(full.map(x=>x.shooters.length))/(full.length*11);
   const shooting=sum(known.map(n=>{
    const starts=full.filter(x=>x.xi.includes(n));
    return (sum(starts.map(x=>x.shooters.filter(s=>s===n).length))-starts.length*baseline)/(starts.length+10);
   }));
   const overlap=full.map(x=>known.filter(n=>x.xi.includes(n)).length/11),center=avg(overlap);
   player=shooting+sum(full.map((x,j)=>(overlap[j]-center)*(x.against-mean)))/(full.length+10);
  }
  return {n:games.length,aggression:rate('attack')+rate('against'),tactical,shape,reported:!!formation(xi?.[i].formation),similar:same.length,
   player,matched:known.length,shots:sum(games.map(x=>x.shots)),box:sum(games.map(x=>x.box)),corners:sum(games.map(x=>x.corners))};
 });
 if(!teams.every(Boolean))return null;
 return {teams,pace:bound(-.024*avg(teams.map(x=>x.aggression)),.02),
  tactics:bound(-.014*avg(teams.map(x=>x.tactical)),.012),
  player:teams.every(t=>t.player!==null)?bound(-.03*avg(teams.map(t=>t.player)),.015):null};
}
// Minute buckets 1–5 are a proxy feature, never a settlement clock.
export function shotSignals(input,g,now){
 if(!input||!(now<ms(g.start)))return null;
 const rows=input.rows.filter(r=>ms(r.seen)<=now&&ms(r.start)+21600000<=now&&ms(g.start)-ms(r.start)<=365*86400000)
  .sort((a,b)=>ms(b.start)-ms(a.start));
 if(rows.length<30)return null;
 const rate=x=>x.shots+.5*x.box;
 const mean=avg(rows.map(r=>sum(r.stats.map(rate))));
 if(!mean)return null;
 const teams=input.teams.map(id=>{
  const games=rows.filter(r=>r.h===id||r.a===id).slice(0,12);
  if(games.length<4)return;
  const own=games.map(r=>r.stats[Number(r.a===id)]);
  const against=games.map(r=>r.stats[Number(r.h===id)]);
  return {n:games.length,shots:sum(own.map(x=>x.shots)),box:sum(own.map(x=>x.box)),
   allowed:sum(against.map(x=>x.shots)),latest:games[0].id,seen:games[0].seen,
   aggression:sum(games.map(r=>sum(r.stats.map(rate))-mean))/(games.length+8)};
 });
 if(!teams.every(Boolean))return null;
 return {kind:'shots',teams,pace:bound(-.024*avg(teams.map(t=>t.aggression)),.02),tactics:0,player:null};
}
export function evaluate(g,group,history,doc,prior,now,input){
 const kick=ms(g.start),v=g.history.at(-1),e=v?.early;
 if(g.result||g.missing||!valid(e?.yes)||!valid(e.average)||!(ms(v.at)<=now&&now<kick))return;
 const current=1-e.yes,league=1-e.average;
 const {xi,conflict,sources}=sheets(v,doc,now,kick);
 const model=signals(history,g,xi,now)??shotSignals(input,g,now);
 const n=e.clubs?.length===2?Math.min(...e.clubs.map(t=>t.n)):0;
 const gap=prior.length>=20?Math.abs(avg(prior.map(r=>r.current-r.y))):null;
 const spread=[current,...Object.values(v.ml?.estimates??{}).filter(valid)];
 const disagreement=Math.max(...spread)-Math.min(...spread);
 const age=now-ms(g.checked);
 const fresh=age>=0&&age<=45*minute&&!group.failed;
 const clockOK=!group.clockInfo||group.clockInfo.ready&&!group.clockInfo.error;
 const near=kick-now<=75*minute;
 const parts={history:Math.round(25*Math.min(1,n/20)),clock:clockOK?15:0,fresh:fresh?15:0,
  lineup:xi?15:0,pressure:model?.kind==='shots'?5:model?10:0,agreement:spread.length>1&&disagreement<=.04?10:0,calibration:gap!==null&&gap<=.05?10:0};
 const score=sum(Object.values(parts));
 const warnings=[];
 if(!fresh)warnings.push('Schedule stale or failed');
 if(!clockOK)warnings.push('Goal clock check incomplete');
 if(n<12)warnings.push('Limited team history');
 if(!xi)warnings.push(conflict?'Starting lists disagree':'Lineups unconfirmed');
 if(model?.kind==='shots')warnings.push('FotMob minutes 1–5 only · corners, tactics and player effects unavailable');
 if(!model)warnings.push('Opening pressure unavailable');
 if(spread.length===1)warnings.push('No model comparison');
 if(disagreement>.04)warnings.push('Models differ by over 4 pp');
 if(gap===null)warnings.push('Under 20 prior league trials');
 else if(gap>.05)warnings.push('Calibration gap over 5 pp');
 const original=v.ml?.original??current;
 const historyP=clamp((v.sourceTest?.h??current)-bound((e.context?.[5]&&valid(e.base)?original-(1-e.base):0),.04));
 const pace=clamp(historyP+(model?.pace??0)),tactics=clamp(pace+(model?.tactics??0));
 const enhanced=clamp(tactics+(model?.player??0));
 const qualified=score>=75&&enhanced>=.90&&fresh&&clockOK&&n>=12&&!conflict&&(!near||!!xi)&&disagreement<=.04;
 return {id:g.id,day:dayKey(g.start),code:g.code,home:g.home,away:g.away,competition:g.competition,start:g.start,
  checked:g.checked,at:new Date(now).toISOString(),versionAt:v.at,current,league,original,historyP,pace,tactics,enhanced,
  model,score,parts,qualified,warnings,sources,conflict,confirmed:!!xi,n,disagreement};
}
const ordered=(a,b)=>b.score-a.score||b.enhanced-a.enhanced||a.id.localeCompare(b.id);
const matchKey=r=>r.id.split(':').slice(0,2).join(':');
export function shortlist(rows,locked=[]){
 const counts=new Map(),out=locked.slice(),seen=new Set(locked.map(matchKey));
 for(const r of locked)counts.set(r.code,(counts.get(r.code)??0)+1);
 for(const r of rows.filter(x=>x.qualified).sort(ordered)){
  if(out.length>=10)break;
  const n=counts.get(r.code)??0;
  if(n>=3||seen.has(matchKey(r)))continue;
  seen.add(matchKey(r));
  counts.set(r.code,n+1);out.push(r);
 }
 return out;
}
// A new snapshot can claim a vacant slot only at its own pregame cutoff.
export function collectShortlist(current,lists,log,groups,now){
 const day=dayKey(now),existing=lists[day]??[];
 const candidates=current.filter(r=>r.day===day&&dayKey(r.start)===day&&ms(r.start)>now+5000&&
  ms(r.at)<=now&&dayKey(r.at)===day&&ms(r.checked)<=now&&now-ms(r.checked)<=45*minute&&
  (ms(r.start)>now+75*minute||r.confirmed));
 const paused=!log?._daily?.[day]?.length?'Awaiting the daily lock':groups.some(g=>g.failed)?'Waiting for a complete schedule check':null;
 const next=paused?existing:shortlist(candidates,existing);
 const added=next.slice(existing.length);
 if(added.length)lists[day]=next;
 const qualified=candidates.filter(r=>r.qualified);
 const excluded=qualified.filter(r=>!next.some(x=>matchKey(x)===matchKey(r)));
 const first=next[0]?.at;
 return {day,paused,checked:candidates.length,qualified:qualified.length,locked:next.length,
  added:added.length,later:next.filter(r=>r.at!==first).length,
  capped:paused?0:excluded.filter(r=>next.filter(x=>x.code===r.code).length>=3).length,
  lowScore:candidates.filter(r=>r.score<75).length,lowProbability:candidates.filter(r=>r.enhanced<.90).length};
}
export function measure(rows){
 const n=rows.length,days=new Set(rows.map(r=>r.day)).size;
 const brier=key=>avg(rows.map(r=>(r[key]-r.y)**2));
 return {n,days,w:sum(rows.map(r=>r.y)),scores:Object.fromEntries(['current','league','historyP','pace','tactics','enhanced'].map(k=>[k,brier(k)])),
  lineups:rows.filter(r=>r.model?.player!=null).length,pressure:rows.filter(r=>r.model).length,
  clear:gate(rows,'enhanced')};
}
