import {mergeHistory} from './history-backfill.mjs';
import extra from '../data/additional-clocks.json' with {type:'json'};
import {sampleFor,covered} from './verified-clocks.mjs';
import {minuteLeague,minuteRows,minuteHistory} from './minute-goals.mjs';
import {reportURL} from '../catalog/fotmob.mjs';

const date=Date.parse;
export function teamClocks(event,id,previous,cutoff,history=[]){
 const wsl=id==='eng.w.2'&&Array.isArray(event.wslReports);
 const minute=wsl||minuteLeague(event,id);
 if(!minute&&!covered(id)&&!Object.hasOwn(extra,id))return;
 const names=new Map([event.home,event.away].map(t=>[String(t.id),t.name]));
 for(const match of history)for(const t of [match.home,match.away])if(t?.name)names.set(String(t.id),t.name);
 let rows,source,asOf,ids;
 if(wsl){
  source='FotMob';
  ids=[event.home.id,event.away.id];
  rows=event.wslReports.flatMap(r=>{
   if(!(date(r.checked)<=date(cutoff))||!(date(r.start)+21600000<=date(cutoff)))return [];
   r.teams.forEach((t,i)=>names.set(t,r.names[i]));
   const d=new Date(r.start);
   return [[r.id,d.getUTCFullYear()-Number(d.getUTCMonth()<6),r.start,...r.teams,r.early,'league',reportURL(r.id),r.checked,true]];
  });
 }else if(minute){
  const data=minuteHistory(id,event,previous,cutoff);
  ids=data.clubs.map(c=>c.team);
  for(const [key,name] of Object.entries(data.names))names.set(key,name);
  source='FotMob';
  rows=minuteRows(id,cutoff).map(r=>[r[0],parseInt(r[1]),r[2],r[3],r[4],r[8]??r[6],'league',reportURL(r[0]),r[7],!Array.isArray(r[8])]);
 }else{
  ids=[event.home,event.away].map(t=>String(t.id??''));
  source='ESPN';
  if(covered(id)){
   const sample=sampleFor(id,cutoff);
   rows=sample.rows.map(r=>r.slice(0,9));asOf=sample.asOf;
  }else{
   const data=extra[id],months=new Map(data.sources.map(s=>[new URL(s.url).searchParams.get('dates'),s]));
   rows=data.rows.flatMap(r=>{
    const proof=months.get(r[2].slice(0,7).replace('-',''));
    return proof&&date(proof.checkedAt)<=date(cutoff)&&date(r[2])+21600000<=date(cutoff)?
      [[...r.slice(0,7),proof.url,proof.checkedAt]]:[];
   });
  }
 }
 if(!wsl)rows=mergeHistory(rows,id,cutoff,names);
 asOf=[asOf,...rows.filter(r=>!r[9]).map(r=>r[8])].filter(Boolean).sort().at(-1)??rows.map(r=>r[8]).sort().at(-1);
 const games=(side,season)=>{
  const team=ids[side];
  if(!team||ids[0]===ids[1])return null;
  const group=rows.filter(r=>r[1]===season&&(r[3]===team||r[4]===team));
  const matches=group.filter(r=>Array.isArray(r[5])&&r[5].every(g=>(g[0]===r[3]||g[0]===r[4])&&Number.isFinite(g[1]))).map(([key,,start,h,a,goals,,url,checkedAt,minutes])=>{
   const home=h===team,opponent=home?a:h;
   const early=goals.filter(g=>g[1]>=0&&(minutes?g[1]<=5:g[1]<300));
   return {id:key,start,side:home?'Home':'Away',opponent:names.get(opponent)??'Opponent #'+opponent,
    link:minute||minutes?url:undefined,source:url,checkedAt,minutes,
    for:early.filter(g=>g[0]===team).map(g=>g[1]),against:early.filter(g=>g[0]===opponent).map(g=>g[1])};
  }).sort((a,b)=>date(b.start)-date(a.start));
  return {matches,through:matches[0]?.start,missing:group.length-matches.length,
   goalsFor:matches.reduce((n,g)=>n+g.for.length,0),goalsAgainst:matches.reduce((n,g)=>n+g.against.length,0)};
 };
 return {games,source,asOf,minute:minute||rows.some(r=>r[9]===true)};
}
