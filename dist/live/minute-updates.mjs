import archive from '../data/minute-archive.json' with {type:'json'};
import {getBoard,minutes,page,reportURL} from '../catalog/fotmob.mjs';
import {openingSeason} from '../core/opening-competition.mjs';

// Require two explicit elapsed-time representations that also agree with
// the ordinal minute. Never multiply a reported minute by 60.
export function exactGoals(events,m){
 const early=[];
 for(const g of events){
  if(g.type!=='Goal'||g.isPenaltyShootoutEvent)continue;
  const sec=g.elapsedSeconds,clock=/^(\d{1,3}):([0-5]\d)$/.exec(g.timeStr);
  if(!clock||!Number.isInteger(sec)||sec<0||sec!==Number(clock[1])*60+Number(clock[2])||
    Math.floor(sec/60)+1!==g.time||typeof g.isHome!=='boolean')return null;
  if(sec<300)early.push([g.isHome?m.home.id:m.away.id,sec]);
 }
 return early.sort((a,b)=>a[1]-b[1]);
}

// Called through the same 30-minute shared cache as the second-precision feed.
// Never replace a known result with a blank row on a failed report request.
export async function checkMinuteResults(id,previous={},now=Date.now(),load=getBoard,read=fetch){
 const attemptedAt=new Date(now).toISOString(),year=openingSeason(attemptedAt),season=year+'/'+(year+1);
 const next={...previous,attemptedAt,records:{...previous.records},names:{...previous.names}};
 try{
  const games=(await load(id,year))[id];
  const known=new Map(archive[id].rows.map(r=>[r[0],r]));
  const todo=[];
  for(const m of games){
   if(!m.status.finished||Date.parse(m.status.utcTime)+21600000>now)continue;
   const saved=next.records[m.id]??known.get(m.id);
   if(saved?.[6]&&Date.parse(saved[2])===Date.parse(m.status.utcTime)&&saved[3]===m.home.id&&saved[4]===m.away.id&&saved[5]===m.status.scoreStr)continue;
   for(const t of [m.home,m.away])next.names[t.id]=t.name;
   const row=[m.id,season,m.status.utcTime,m.home.id,m.away.id,m.status.scoreStr,null,attemptedAt];
   next.records[m.id]=row;
   if(row[5]==='0 - 0'){row[6]=[];row[8]=[]}
   else {
    const last=saved?.[7]??'';
    if(last)row[7]=last;
    todo.push({m,row,last});
   }
  }
  todo.sort((a,b)=>a.last.localeCompare(b.last)||b.row[2].localeCompare(a.row[2]));
  let failed=0;
  for(const {m,row} of todo.slice(0,4)){
   try{
    row[7]=attemptedAt;
    const r=await read(reportURL(m.id),{signal:AbortSignal.timeout(4500)});
    if(!r.ok)throw Error('Report HTTP '+r.status);
    const report=page(await r.text());
    row[6]=minutes(report,m,id);
    row[8]=exactGoals(report.content.matchFacts.events.events,m);
   }catch(e){failed++;if(/HTTP (403|429)/.test(e.message))break}
  }
  if(!failed)next.lastSuccess=attemptedAt;
  next.error=failed?'Some goal reports could not be verified.':null;
  return next;
 }catch {return {...previous,attemptedAt,error:'FotMob schedule check failed.'}}
}
