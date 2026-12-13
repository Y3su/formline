// Only accept a unique team mapping confirmed by at least three different results.
import {resultFeeds,alternateResults} from '../dist/catalog/lower-results.mjs';
import {page,schedule,scheduleURL} from '../dist/catalog/fotmob.mjs';
import fs from 'node:fs';
const output='dist/data/minute-links.json';
const links=fs.existsSync(output)?JSON.parse(fs.readFileSync(output)):{};
const cached={};
for(const id in resultFeeds){
 const key=id.slice(0,5);
 try{
  const raw=cached[key]??=schedule(page(await (await fetch(scheduleURL(id))).text()),key,'2026/2027');
  const existing=await alternateResults(id,Date.now(),async u=>await (await fetch(u)).json());
  const votes={},names={};
  for(const m of raw[id].filter(m=>m.status.finished)){
   const hits=existing.filter(r=>r.scores?.join(' - ')===m.status.scoreStr&&Math.abs(Date.parse(r.start)-Date.parse(m.status.utcTime))<=3600000);
   if(hits.length!==1)continue;
   for(const side of ['home','away']){
    const team=hits[0][side],target=m[side].id;
    const count=votes[team.id]??={};
    names[team.id]=[team.name,...(team.aliases||[])];
    count[target]=(count[target]||0)+1;
   }
  }
  const verified={};
  for(const [source,counts] of Object.entries(votes)){
   const matches=Object.keys(counts).filter(k=>counts[k]>=3);
   if(matches.length!==1||Object.values(verified).some(x=>x[0]===matches[0]))continue;
   verified[source]=[matches[0],...names[source]];
  }
  const required=new Set(raw[id].flatMap(m=>[m.home.id,m.away.id])).size;
  console.log(id,Object.keys(verified).length,required);
  if(Object.keys(verified).length===required)links[id]=verified;
 }catch(e){console.log(id,e.message)}
}
fs.writeFileSync(output,JSON.stringify(links));
