import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
const root='.cache/uefa-sheets/';
fs.mkdirSync(root,{recursive:true});
const groups={
 'uefa.champions':[1,'UCL',['2026-01-20','2026-01-28','2026-11-24','2026-12-08']],
 'uefa.europa':[14,'uefacup',['2026-01-22','2026-01-29','2026-11-26','2026-12-10']],
 'uefa.europa.conf':[2019,'uefaeuropaconferenceleague',['2026-12-10']]
};
const jobs=[];
for(const [league,[competition,folder,dates]] of Object.entries(groups)){
 for(const day of dates){
  const year=day.startsWith('2026-01')?2026:2027;
  const end=league==='uefa.champions'&&day!=='2026-01-28'?new Date(Date.parse(day)+86400000).toISOString().slice(0,10):day;
  const url='https://match.uefa.com/v5/matches?competitionId='+competition+'&seasonYear='+year+'&limit=100&offset=0&fromDate='+day+'&toDate='+end;
  const cache=root+league+'-'+day+'.json';
  if(!fs.existsSync(cache)){
   const r=await fetch(url);
   if(!r.ok)throw Error('Directory '+r.status);
   fs.writeFileSync(cache,JSON.stringify(await r.json()));
  }
  const games=JSON.parse(fs.readFileSync(cache));
  console.log(league,day,games.length);
  if(games.length>=100)throw Error('Incomplete directory');
  for(const m of games){
   if(Number(m.competition.id)!==competition||Number(m.seasonYear)!==year||!/^\d+$/.test(m.id))throw Error('Directory identity');
   const id=String(m.id);
   jobs.push({league,id,year:year-1,start:m.kickOffTime.dateTime,teams:[m.homeTeam,m.awayTeam].map(t=>({id:t.id,
     name:t.internationalName,short:t.translations?.name?.EN})),url:'https://www.uefa.com/newsfiles/'+folder+'/'+year+'/'+id+'_LU.pdf',directory:url});
  }
 }
}
let stopped=false;
async function worker(){
 while(jobs.length&&!stopped){
  const m=jobs.shift(),file=root+m.id;
  if(fs.existsSync(file+'.json'))continue;
  try{
   const r=await fetch(m.url,{signal:AbortSignal.timeout(15000)});
   if([429,403].includes(r.status))stopped=true;
   if(!r.ok||!r.headers.get('content-type')?.includes('pdf'))throw Error('sheet HTTP '+r.status);
   const bytes=Buffer.from(await r.arrayBuffer());
   const stamp=r.headers.get('last-modified');
   fs.writeFileSync(file+'.pdf',bytes);
   fs.writeFileSync(file+'.json',JSON.stringify({...m,modified:stamp?new Date(stamp).toISOString():null,
     checked:new Date().toISOString(),sha256:createHash('sha256').update(bytes).digest('hex')}));
  }catch(e){console.log(m.id,e.message)}
  await sleep(250);
 }
}
await Promise.all([worker(),worker(),worker()]);
if(stopped)throw Error('Source rate limited');
