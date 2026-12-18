import {activeClocks,sampleFor} from './verified-clocks.mjs';
import {historyIndex,openingArchive} from './opening-archive.mjs';
import {extraHistory,extraAsOf} from './extra-clocks.mjs';
import {women} from '../core/womens-soccer.mjs';
import {lineupName} from '../core/opening-goal.mjs';

import {dayKey} from '../core/picks.mjs';
import styles from '../data/early-style.json' with {type:'json'};
import seed from '../data/women-study.json' with {type:'json'};
import extra from '../data/additional-clocks.json' with {type:'json'};

const ms=Date.parse,dayMs=86400000;
const codes=[...new Set([...Object.keys(historyIndex),...Object.keys(extra)])];
const sides=['home','away'];
const valid=p=>Number.isFinite(p)&&p>0&&p<1;
const clamp=p=>Math.min(.995,Math.max(.005,p));
function sheet(v,start){
 const raw=v?.confirmed?v.xi:v?.trialXI;
 if(raw?.length!==2||!(ms(v.at)<ms(start)))return;
 const teams=sides.map(s=>raw.find(x=>x.side===s));
 if(!teams.every(x=>x?.players?.length===11&&/^https:\/\//.test(x.url)&&(!x.observedAt||ms(x.observedAt)<=ms(v.at))))return;
 const names=teams.map(x=>x.players.map(lineupName));
 if(names.every(ns=>ns.every(Boolean)&&new Set(ns).size===11))return names;
}
function grade(g,now){
 const r=g.result;
 if(r?.status!=='Final'||!r.clock||typeof r.early!=='boolean'||!(ms(g.start)<ms(r.at)&&ms(r.at)<=now))return null;
 if(Number.isFinite(r.seconds)&&(r.seconds<0||r.early!==(r.seconds<300)))return null;
 return +!r.early;
}
// Provider team IDs are scoped by gender. No name-only joins or minute-only data.
export function teamIndex(games,now){
 const index=new Map(),seen=new Set();
 function add(code,start,teams,y,available,xi,xiAt){
  const time=ms(start),key=[time,...teams].join('/');
  if(!Number.isFinite(time)||!(available<=now)||!teams.every(t=>/^\d+$/.test(t))||teams[0]===teams[1]||seen.has(key))return;
  seen.add(key);
  teams.forEach((team,i)=>{
   const id=Number(!!women[code])+'/'+team;
   if(!index.has(id))index.set(id,[]);
   index.get(id).push({code,time,y,available,xi:xi?.[i],xiAt});
  });
 }
 const eligible=[...codes,...activeClocks()];
 for(const code of eligible){
  const match=new Map((styles[code]??seed.styles[code]??[]).map(r=>[String(r.id),r]));
  const checked=extraAsOf(code)??openingArchive.competitions[code]?.boardCheckedAt;
  for(const r of sampleFor(code)?.rows??historyIndex[code]??extraHistory(code)??[]){
   if(!Array.isArray(r[5]))continue;
   const style=match.get(String(r[0]));
   const ok=style&&style.h===r[3]&&style.a===r[4]&&ms(style.start)===ms(r[2]);
   add(code,r[2],r.slice(3,5),+!r[5].length,ms(r[9]??r[8]??checked),ok?style.stats.map(x=>x.xi):null,ms(style?.seen));
  }
 }
 for(const g of games){
  const y=grade(g,now);
  if(y===null||!eligible.includes(g.code))continue;
  const v=g.history.findLast(x=>x.early&&ms(x.at)<ms(g.start)&&sheet(x,g.start));
  add(g.code,g.start,g.teams,y,ms(g.result.at),sheet(v,g.start),ms(v?.at));
 }
 for(const rows of index.values())rows.sort((a,b)=>b.time-a.time);
 return index;
}
export function estimate(g,v,index,at,p){
 const now=ms(at),kick=ms(g.start),xi=sheet(v,g.start);
 if(!valid(p)||!(ms(v.at)<=now&&now<kick))return;
 let history=0,personnel=0,extraN=0,usable=0;
 const clubs=g.teams.map((id,i)=>{
  const rows=(index.get(Number(!!women[g.code])+'/'+id)??[]).filter(r=>r.available<=now&&r.time+21600000<=now&&kick-r.time<=540*dayMs);
  // Exclude earlier Spanish league evidence already used in a cup probability.
  const qualifiers=g.code==='uefa.europa.conf'?[]:(g.trialQualifiers??[]).filter(r=>ms(r[9])<=now&&ms(r[2])+21600000<=now&&r.slice(3,5).includes(id)).map(r=>({time:ms(r[2]),y:+!r[5].length}));
  const added=rows.filter(r=>r.code!==g.code?
    !(g.code==='esp.copa_del_rey'&&v.early.clubs?.some(c=>c.supplemental)&&['esp.1','esp.2'].includes(r.code)):
    r.time>ms(extraAsOf(g.code))).concat(qualifiers).sort((a,b)=>b.time-a.time).slice(0,20);
  if(added.length>=4){
   let delta=0,w=0;
   for(const r of added){
    const weight=.5*2**(-(kick-r.time)/(180*dayMs));
    delta+=weight*(r.y-p);w+=weight;
   }
   history+=delta/(36+w)/2;extraN+=added.length;
  }
  if(!xi)return 0;
  const prior=rows.filter(r=>r.xiAt<=now&&r.xi?.length===11).slice(0,20);
  const known=new Set(prior.flatMap(r=>r.xi));
  const matched=xi[i].filter(n=>known.has(n)).length;
  if(prior.length>=4&&matched>=7){
   usable++;
   const overlap=prior.map(r=>xi[i].filter(n=>r.xi.includes(n)).length/11);
   const mean=overlap.reduce((s,n)=>s+n,0)/overlap.length;
   personnel+=prior.reduce((s,r,j)=>s+(overlap[j]-mean)*(r.y-p),0)/(24+prior.length)/2;
  }
  return matched;
 });
 const h=clamp(p+history);
 const shift=usable===2?Math.max(-.02,Math.min(.02,personnel)):0;
 return {h,both:clamp(h+shift),extraN,confirmed:!!xi,usable:usable===2,matched:clubs};
}
function metrics(rows,column){
 const n=rows.length;
 const mean=f=>n?rows.reduce((s,x)=>s+f(x),0)/n:null;
 return {n,w:rows.filter(r=>r.y).length,brier:mean(r=>(r[column]-r.y)**2),log:mean(r=>-Math.log(r.y?r[column]:1-r[column]))};
}
function paired(rows,base,test){
 const days=Object.values(Object.groupBy(rows,r=>r.day)),n=days.length;
 const current=metrics(rows,base),candidate=metrics(rows,test);
 const gain=current.brier-candidate.brier;
 const se=n>1?Math.sqrt(days.reduce((s,d)=>s+d.reduce((a,r)=>a+(r[base]-r.y)**2-(r[test]-r.y)**2-gain,0)**2,0)*n/(n-1))/rows.length:null;
 return {current,candidate,days:n,changed:rows.filter(r=>Math.abs(r[base]-r[test])>1e-9).length,
  clear:n>=30&&rows.length>=200&&gain>2.58*se&&candidate.log<=current.log};
}
export function sourceTrial(games,log,now){
 const index=teamIndex(games,now),byId=new Map(games.map(g=>[g.id,g]));
 const rows=[],reranked=[],original=[];
 let complete=0,swaps=0,pending=0;
 for(const [day,top] of Object.entries(log._daily??{})){
  const field=log._study?.[day]??(day==='2026-12-15'?top:null);
  if(!field?.length||!top.length||top.some(t=>t.reconstructed)||new Set(field.map(f=>f.id)).size!==field.length)continue;
  const daily=[];
  for(const slot of field){
   const g=byId.get(slot.id);
   if(!g||slot.reconstructed||dayKey(g.start)!==day||!valid(slot.p)||slot.at!==top[0].at||ms(slot.at)>now)continue;
   const v=g.history.find(v=>v.at===slot.versionAt&&v.early);
   if(!v||!valid(v.early.yes)||Math.abs(1-v.early.yes-slot.p)>1e-7)continue;
   const trial=v.sourceTest??estimate(g,v,index,slot.at,slot.p);
   if(!trial||!valid(trial.h)||!valid(trial.both)||!(ms(v.at)<=ms(slot.at)&&ms(slot.at)<ms(g.start)))continue;
   const y=grade(g,now);
   const row={id:g.id,code:g.code,name:g.competition,day,p:slot.p,y,...trial,live:!!v.sourceTest};
   daily.push(row);
   if(!top.some(t=>t.id===slot.id))continue;
   if(y===null){pending++;continue}
   const last=g.history.findLast(x=>x.early&&ms(x.at)<ms(g.start)&&ms(x.at)>=ms(v.at)&&sheet(x,g.start));
   // Freeze team evidence at lock. Only the confirmed personnel delta can move.
   const late=last&&(last.sourceTest??estimate(g,last,index,last.at,slot.p));
   rows.push({...row,xi:!!late?.confirmed,used:!!late?.usable,final:clamp(row.h+(late?late.both-late.h:0)),forward:row.live&&(!last||!!last.sourceTest)});
  }
  if(daily.length!==field.length||daily.some(r=>r.y===null)||top.length!==Math.min(10,field.length))continue;
  const old=daily.filter(r=>top.some(t=>t.id===r.id));
  if(old.length!==top.length)continue;
  const next=daily.sort((a,b)=>b.both-a.both||a.id.localeCompare(b.id)).slice(0,old.length);
  complete++;swaps+=next.filter(r=>!old.includes(r)).length;original.push(...old);reranked.push(...next);
 }
 return {at:new Date(now).toISOString(),leagues:codes.length+activeClocks().length,pending,complete,swaps,original:metrics(original,'p'),reranked:metrics(reranked,'both'),
  extra:rows.filter(r=>r.extraN).length,confirmed:rows.filter(r=>r.xi).length,usable:rows.filter(r=>r.used).length,
  history:paired(rows,'p','h'),lineups:paired(rows.filter(r=>r.used),'h','final'),combined:paired(rows,'p','final'),
  prospective:paired(rows.filter(r=>r.forward),'p','final'),byLeague:Object.entries(Object.groupBy(rows,r=>r.code)).map(([code,a])=>({code,name:a[0].name??code,n:a.length,history:a.filter(r=>r.extraN).length,xi:a.filter(r=>r.used).length,...paired(a,'p','final')}))};
}
