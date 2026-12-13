import archive from '../data/minute-archive.json' with {type:'json'};
import {getBoard,minutes,page,reportURL} from '../catalog/fotmob.mjs';
import {openingSeason} from '../core/opening-competition.mjs';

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
   if(row[5]==='0 - 0')row[6]=[];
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
    row[6]=minutes(page(await r.text()),m,id);
   }catch(e){failed++;if(/HTTP (403|429)/.test(e.message))break}
  }
  if(!failed)next.lastSuccess=attemptedAt;
  next.error=failed?'Some goal reports could not be verified.':null;
  return next;
 }catch {return {...previous,attemptedAt,error:'FotMob schedule check failed.'}}
}
