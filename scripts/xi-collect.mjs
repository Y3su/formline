import {scouting} from '../dist/live/xi-scout.mjs';
import {moreXI} from './xi-more.mjs';
import fs from 'node:fs';
import {readSupplement,sheetSource} from '../dist/live/soccer-sheets.mjs';
import {alternatives,secondary} from './xi-sources.mjs';
import {validXI} from '../dist/core/xi-trial.mjs';
const [input,output]=process.argv.slice(2);
const {games}=JSON.parse(fs.readFileSync(input)),rows=[],cache=new Map();
const limited=new Set(),hosts=['scoutingstats.ai','www.sportsgambler.com','nerdytips.com','mediapronos.com','www.fotmob.com','www.thestatszone.com','www.sportsmole.co.uk','www.fiuh.it'];
const start=Date.now();
async function get(url){
 if(!cache.has(url))cache.set(url,(async()=>{
  const {hostname,protocol}=new URL(url);
  if(limited.has(hostname)||protocol!=='https:'||!hosts.includes(hostname)||Date.now()-start>360000)throw Error('Unavailable');
  await new Promise(r=>setTimeout(r,600));
  const res=await fetch(url,{signal:AbortSignal.timeout(9500),redirect:hostname==='www.fotmob.com'?'follow':'error'});
  if([403,429].includes(res.status))limited.add(hostname);
  if(!res.ok||new URL(res.url).hostname!==hostname)throw Error('Unavailable');
  const value=await res.text();
  return {value,at:new Date().toISOString()};
 })());
 return cache.get(url);
}
for(const g of games){
 if(Date.parse(g.start)<=Date.now())continue;
 const team=(side,i)=>({id:g.teams[i],name:g[side],aliases:alternatives(g,side)});
 const event={start:g.start,home:team('home',0),away:team('away',1)};
 let fixture,report,primaryFailed=false,fallbackFailed=false;
 try{
  if(!sheetSource(g.code)||limited.has('www.fotmob.com'))throw Error();
  report=await readSupplement(event,g.code,url=>{if(url.startsWith('https://www.fotmob.com/match/'))fixture=url.split('/').at(-1);return get(url)},true);
 }catch{primaryFailed=true}
 if(!report)try{report=await secondary(g,get)}catch{fallbackFailed=true}
 if(!report)try{report=await scouting(g,get)}catch{fallbackFailed=true;console.log('Preview unavailable',g.code)}
 if(!report&&!primaryFailed)try{report=await moreXI(g,fixture,get)}catch{fallbackFailed=true}
 if(report&&!validXI(report,g.start,Date.now(),g.code)){report=null;fallbackFailed=true}
 rows.push({id:g.id,report,failed:!report&&(primaryFailed||fallbackFailed),primaryFailed});
}
fs.writeFileSync(output,JSON.stringify(rows));
console.log('Checked',rows.length,'fixtures. Unavailable',rows.filter(x=>x.failed).length,'Previous XI or no XI',rows.filter(x=>!x.failed&&!x.report).length,'Additional previews',rows.filter(x=>x.report&&!x.report.url.startsWith('https://www.fotmob.com/')).length);

