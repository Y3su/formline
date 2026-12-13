// Display spelling only. No name discovered here enters the forecast model.
import {lineupName} from '../dist/core/opening-goal.mjs';
import {styleURL} from '../dist/core/opening-style.mjs';
import {setTimeout as pause} from 'node:timers/promises';
import fs from 'node:fs';
const cache='.cache/early-style/',out='dist/data/style-names.json';
const data=fs.existsSync(out)?JSON.parse(fs.readFileSync(out)):{};
const rows=fs.readdirSync(cache).map(f=>[f.split('-')[0],JSON.parse(fs.readFileSync(cache+f))]).filter(([,r])=>r);
const fixtures=new Map();
for(const [league,r] of rows.sort((a,b)=>b[1].start.localeCompare(a[1].start))){
 for(const team of [r.h,r.a])if(!fixtures.has(team))fixtures.set(team,{league,r});
}
const jobs=[...new Map([...fixtures.values()].map(x=>[x.r.id,x])).values()];
let stop=false;
async function next(){
 while(jobs.length&&!stop){
  const {league,r}=jobs.shift();
  try{
   const res=await fetch(styleURL(league,r.id),{signal:AbortSignal.timeout(10000)});
   if([403,429].includes(res.status)){stop=true;return}
   const d=await res.json();
   if(String(d.header?.competitions[0].id)!==r.id||d.header?.league?.slug!==league)continue;
   for(const t of d.rosters??[]){
    if(![r.h,r.a].includes(String(t.team.id)))continue;
    const team=data[t.team.id]??={};
    for(const p of t.roster){
     const name=p.athlete?.displayName;
     if(name)team[lineupName(name)]=name;
    }
   }
  }catch{}
  await pause(300);
 }
}
await Promise.all([next(),next()]);
fs.writeFileSync(out,JSON.stringify(data)+'\n');
console.log('Team spellings',Object.keys(data).length);
