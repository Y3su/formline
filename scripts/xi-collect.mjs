import fs from 'node:fs';
import {readSupplement,sheetSource} from '../dist/live/soccer-sheets.mjs';
const [input,output]=process.argv.slice(2);
const {games}=JSON.parse(fs.readFileSync(input)),rows=[],cache=new Map();
let limited=false;
async function get(url){
 if(!cache.has(url))cache.set(url,(async()=>{
  if(limited||!url.startsWith('https://www.fotmob.com/'))throw Error('Unavailable');
  await new Promise(r=>setTimeout(r,550));
  const res=await fetch(url,{signal:AbortSignal.timeout(9500),redirect:'follow'});
  if(res.status===429)limited=true;
  if(!res.ok||new URL(res.url).hostname!=='www.fotmob.com')throw Error('Unavailable');
  const value=await res.text();
  return {value,at:new Date().toISOString()};
 })());
 return cache.get(url);
}
for(const g of games){
 if(Date.parse(g.start)<=Date.now())continue;
 const event={start:g.start,home:{id:g.teams[0],name:g.home},away:{id:g.teams[1],name:g.away}};
 try{
  if(!sheetSource(g.code)||limited)throw Error();
  const report=await readSupplement(event,g.code,get,true);
  rows.push({id:g.id,report});
 }catch{rows.push({id:g.id,failed:true})}
}
fs.writeFileSync(output,JSON.stringify(rows));
console.log('Checked',rows.length,'fixtures. Unavailable',rows.filter(x=>x.failed).length,'Previous XI or no XI',rows.filter(x=>!x.failed&&!x.report).length);

