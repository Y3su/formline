import fs from 'node:fs';
import {competitions,scheduleURL,reportURL,page,schedule,minutes} from '../dist/catalog/fotmob.mjs';
import {setTimeout as sleep} from 'node:timers/promises';
const folder='.cache/early-minutes/',out='dist/data/minute-archive.json';
fs.mkdirSync(folder,{recursive:true});
const groups={},jobs=[],saved=fs.existsSync(out)?JSON.parse(fs.readFileSync(out)):{};
const cached=process.argv.includes('--cached');
async function fetchPage(url){
 const r=await fetch(url,{signal:AbortSignal.timeout(18000)});
 if(!r.ok) throw Error('HTTP '+r.status);
 return page(await r.text());
}
for(const [i,key] of [...Object.keys(competitions),'por.3'].entries()){
 const old=i===7, path='.cache/probe-'+['fmita','fmfra','fmnet','fmger','fmesp','fmpor','fmpor2','oldpor'][i]+'.html';
 const data=cached?page(fs.readFileSync(path,'utf8')):await fetchPage(scheduleURL(key)+(old?'?season=2025-2026':''));
 const checked=cached?fs.statSync(path).mtime.toISOString():new Date().toISOString(),season=old?'2025/2026':'2026/2027';
 for(const [id,matches] of Object.entries(schedule(data,key,season))){
  const group=groups[id]??={teams:{},rows:[],checked};
  for(const m of matches){
   if(!m.status.finished||Date.parse(m.status.utcTime)>=Date.parse(checked))continue;
   for(const team of [m.home,m.away])group.teams[team.id]=team.name;
   const row=[m.id,season,m.status.utcTime,m.home.id,m.away.id,m.status.scoreStr,null,checked];
   const prev=saved[id]?.rows.find(x=>x[0]===m.id&&x.slice(0,6).join()===row.slice(0,6).join()&&x[6]);
   group.rows.push(row);
   if(prev){row[6]=prev[6];row[7]=prev[7]}
   else if(m.status.scoreStr==='0 - 0')row[6]=[];
   else jobs.push({m,row,id});
  }
 }
}
const errors={};let done=0,stop=false;
console.log('Queued',jobs.length,Object.keys(groups));
async function worker(){
 while(jobs.length&&!stop){
  const {m,row,id}=jobs.shift(),file=folder+m.id+'.json';
  try{
   const old=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):null;
   if(old&&old.slice(0,6).join()===row.slice(0,6).join()){row[6]=old[6];row[7]=old[7];continue}
   row[6]=minutes(await fetchPage(reportURL(m.id)),m,id);
   row[7]=new Date().toISOString();fs.writeFileSync(file,JSON.stringify(row));
  }catch(e){
   errors[e.message]=(errors[e.message]||0)+1;
   if(/HTTP (403|429)/.test(e.message))stop=true;
  }
  if(++done%100===0)console.log(done,errors);
  await sleep(220);
 }
}
await Promise.all(Array.from({length:4},worker));
for(const [id,g] of Object.entries(groups)){
 g.rows.sort((a,b)=>a[2].localeCompare(b[2]));
 console.log(id,g.rows.filter(x=>x[6]).length,g.rows.length);
 if(g.rows.filter(x=>x[6]).length<Math.max(100,g.rows.length*.90,saved[id]?.rows.filter(x=>x[6]).length||0))stop=true;
}
console.log(errors);
if(stop)throw Error('Incomplete collection, preserving previous snapshot');
fs.writeFileSync(out,JSON.stringify(groups));
