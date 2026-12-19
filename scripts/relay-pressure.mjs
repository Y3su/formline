import {page,reportURL} from '../dist/catalog/fotmob.mjs';
import {sheetSource} from '../dist/live/soccer-sheets.mjs';
import {directory,shotRow} from '../dist/live/shot-recovery.mjs';
import links from '../dist/data/shot-links.json' with {type:'json'};
import seed from '../dist/data/shot-history.json' with {type:'json'};
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function read(url){
 await pause(650);
 const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error('HTTP '+r.status);
 return page(await r.text());
}
async function site(body){
 if(!process.env.SITE_ACCESS)throw Error('Missing private access');
 const r=await fetch('https://formline-match-lab.yukiiithegreat.chatgpt.site/api/picks',{
  method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(45000),
  headers:{'OAI-Sites-Authorization':'Bearer '+process.env.SITE_ACCESS,'X-Formline-Job':'shot-relay'},
  body:body?JSON.stringify(body):undefined});
 if(!r.ok)throw Error('Relay HTTP '+r.status);
 return r.json();
}
export async function run(){
 const targets=await site(),now=Date.now(),out={};
 for(const [code,task] of Object.entries(targets)){
  if(!Object.hasOwn(links,code))continue;
  const known=new Set([...task.known,...seed[code].map(r=>r.id)]);
  try{
   const matches=directory(await read(sheetSource(code).url),code);
   const fixtures=matches.filter(m=>!m.status.started&&!m.status.finished&&!m.status.cancelled&&!m.status.awarded&&
    Date.parse(m.status.utcTime)>now&&Date.parse(m.status.utcTime)<now+9*86400000)
    .map(({home,away,status})=>({home,away,status:{utcTime:status.utcTime}}));
   const recent=matches.filter(m=>/^\d+$/.test(m.id)&&m.status.finished&&m.status.reason?.short==='FT'&&
    Date.parse(m.status.utcTime)<now-21600000&&Date.parse(m.status.utcTime)>now-180*86400000)
    .sort((a,b)=>Date.parse(b.status.utcTime)-Date.parse(a.status.utcTime)).slice(0,130).filter(m=>!known.has(m.id));
   const rows=[];
   // Rotate the scan past incomplete reports, including leagues with no maps today.
   const offset=recent.length?Math.floor(now/14400000)*8%recent.length:0;
   const work=[...new Set([...recent.slice(0,2),...recent.slice(offset),...recent])].slice(0,10);
   for(const m of work){
    const row=shotRow(await read(reportURL(m.id)),m,code,new Date().toISOString());
    if(row)rows.push(row);
   }
   out[code]={rows,fixtures};
   console.log(code,rows.length,'new reports from',work.length,'checks');
  }catch(err){
   console.log('::warning::Report check incomplete for '+code);
   if(/HTTP (429|403)/.test(err.message))break;
  }
 }
 const count=Object.keys(out).length;
 if(!count&&Object.keys(targets).length)throw Error('No completed directory checks');
 if(!count)return;
 const saved=await site(out),check=await site();
 if(saved.saved!==count||Object.entries(out).some(([code,b])=>!check[code]?.at||b.rows.some(r=>!check[code].known.includes(r.id))))throw Error('Could not verify shot maps');
 console.log('Verified pressure relay for',count,'competitions');
}
if(process.argv[1]?.endsWith('relay-pressure.mjs'))await run();
