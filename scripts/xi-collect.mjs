import {ninja} from './xi-ninja.mjs';
import {totalOver} from './xi-totalover.mjs';
import {australian,espn} from './xi-official.mjs';
import {scouting} from '../dist/live/xi-scout.mjs';
import {moreXI} from './xi-more.mjs';
import fs from 'node:fs';
import {readSupplement,sheetSource} from '../dist/live/soccer-sheets.mjs';
import {alternatives,secondary} from './xi-sources.mjs';
import {validXI,identity} from '../dist/core/xi-trial.mjs';
const [input,output]=process.argv.slice(2);
const {games}=JSON.parse(fs.readFileSync(input)),rows=[],cache=new Map();
const limited=new Set(),hosts=['ninjascore.com','totalover.com','site.api.espn.com','aleagues.com.au','match.api.aleagues.football','scoutingstats.ai','www.sportsgambler.com','nerdytips.com','mediapronos.com','www.fotmob.com','www.thestatszone.com','www.sportsmole.co.uk','www.fiuh.it'];
const start=Date.now();
async function get(url){
 if(!cache.has(url))cache.set(url,(async()=>{
  const {hostname,protocol}=new URL(url);
  if(limited.has(hostname)||protocol!=='https:'||!hosts.includes(hostname)||Date.now()-start>360000)throw Error('Unavailable');
  await new Promise(r=>setTimeout(r,600));
  const res=await fetch(url,{signal:AbortSignal.timeout(9500),redirect:hostname==='www.fotmob.com'?'follow':'error'});
  if(!res.ok)console.log('Source HTTP',hostname,res.status);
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
 const evidence=[];let disputed=false;
 if(fixture&&!primaryFailed)evidence.push({name:'FotMob',url:'https://www.fotmob.com/match/'+fixture,at:(await get('https://www.fotmob.com/match/'+fixture)).at,status:report?.kind??'pending'});
 if(['aus.w.1','afc.champions','por.1'].includes(g.code)){
  for(const [name,check] of [['ESPN',espn],...(g.code==='aus.w.1'?[['A-Leagues',australian]]:[])]){
   try{
    const d=await check(g,get);
    evidence.push({name,url:d.url,at:d.at,status:d.report?.kind??'pending'});
    if(d.report?.kind==='confirmed'&&report?.kind==='confirmed'&&identity(report.names)!==identity(d.report.names))disputed=true;
    if(d.report&&(!report||report.kind==='predicted'||d.report.kind==='confirmed'))report=d.report;
   }catch{evidence.push({name,status:'failed',at:new Date().toISOString()})}
  }
 }
 if(!report)try{report=await secondary(g,get)}catch{fallbackFailed=true}
 if(!report)try{
  const d=await totalOver(g,get);
  if(d){
   evidence.push({name:'TotalOver',url:d.url,at:d.at,status:d.report?.kind??'pending'});
   report=d.report;
  }
 }catch{fallbackFailed=true}
 if(!report)try{report=await ninja(g,get)}catch{fallbackFailed=true}
 if(!report)try{report=await scouting(g,get)}catch(error){fallbackFailed=true;console.log('Preview unavailable',g.code,error.name,error.cause?.code??'')}
 if(!report&&!primaryFailed)try{report=await moreXI(g,fixture,get)}catch{fallbackFailed=true}
 if(report&&!validXI(report,g.start,Date.now(),g.code)){report=null;fallbackFailed=true}
 rows.push({id:g.id,report,disputed,evidence,failed:!report&&(primaryFailed||fallbackFailed),primaryFailed});
}
for(const name of ['ESPN','A-Leagues','FotMob','TotalOver']){
 const checked=rows.flatMap(r=>r.evidence).filter(e=>e.name===name);
 if(checked.length)console.log(name,'verified fixtures',checked.filter(e=>e.status!=='failed').length,'of',checked.length);
}
fs.writeFileSync(output,JSON.stringify(rows));
console.log('Checked',rows.length,'fixtures. Unavailable',rows.filter(x=>x.failed).length,'Previous XI or no XI',rows.filter(x=>!x.failed&&!x.report).length,'Additional previews',rows.filter(x=>x.report&&!x.report.url.startsWith('https://www.fotmob.com/')).length);

