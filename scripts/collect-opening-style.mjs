import {clockData} from '../dist/core/clock-data.mjs';
import {indexHistory} from '../dist/core/early-matchup.mjs';
import {readStyle,styleURL} from '../dist/core/opening-style.mjs';
import {setTimeout as sleep} from 'node:timers/promises';
import fs from 'node:fs';
const previous=process.argv.includes('--uefa-previous');
const dir='.cache/early-style/',out=previous?'dist/data/uefa-previous-style.json':'dist/data/early-style.json';
fs.mkdirSync(dir,{recursive:true});
const data=fs.existsSync(out)?JSON.parse(fs.readFileSync(out)):{};
const jobs=[],errors={};
for(const [league,rows] of Object.entries(indexHistory(clockData))){
 if(previous&&!['uefa.champions','uefa.europa'].includes(league))continue;
 const known=new Map((data[league]??[]).map(r=>[r.id,r]));
 data[league]=[];
 for(const r of rows.filter(r=>r[1]===(previous?2025:2026)&&['league','league-phase'].includes(r[6]))){
  const file=dir+league+'-'+r[0]+'.json';
  const saved=known.get(r[0])??(fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):undefined);
  if(saved&&saved.start===r[2]&&saved.h===r[3]&&saved.a===r[4]){
   data[league].push(saved);
  }else jobs.push({league,r,file});
 }
}
jobs.sort((a,b)=>b.r[2].localeCompare(a.r[2]));
console.log('Requests',jobs.length);
let done=0,stop=false;
async function worker(){
 while(jobs.length&&!stop){
  const {league,r,file}=jobs.shift();
  try{
   const res=await fetch(styleURL(league,r[0]),{signal:AbortSignal.timeout(14000)});
   if(!res.ok)throw Error('HTTP '+res.status);
   const row=readStyle(await res.json(),league,r,new Date().toISOString());
   fs.writeFileSync(file,JSON.stringify(row));
   if(row)data[league].push(row);
  }catch(e){
   errors[e.message]=(errors[e.message]??0)+1;
   if(/HTTP (429|403)/.test(e.message))stop=true;
  }
  if(++done%250===0)console.log(done,errors);
  await sleep(175);
 }
}
if(!process.argv.includes('--offline')) await Promise.all(Array.from({length:5},worker));
for(const [league,rows] of Object.entries(data)){
 rows.sort((a,b)=>a.start.localeCompare(b.start));
 console.log(league,rows.length,rows.filter(x=>x.stats.every(s=>s.shape&&s.xi.length===11)).length);
}
console.log(errors);
if(stop)throw Error('Provider limited requests, preserving archive');
fs.writeFileSync(out,JSON.stringify(data)+'\n');
