// Reviewed match links for gaps outside current fixture directories.
// ESPN match -> FotMob report, home and away IDs, independently recorded FT.
import fs from 'node:fs';
import {clockData} from '../../dist/core/clock-data.mjs';
import {page,reportURL} from '../../dist/catalog/fotmob.mjs';
import {report} from '../../scripts/history-collect.mjs';
const links={
 744667:[5008942,8655,9902,'1 - 1'],
 744914:[4825357,9841,9850,'1 - 2'],
 744816:[5102917,8655,10163,'1 - 0'],
 745154:[4825039,8401,8283,'1 - 3'],
 754991:[4906257,6488,10168,'3 - 3'],
 754992:[4906256,9976,8534,'2 - 1'],
 754995:[4906263,8540,9889,'2 - 1'],
 747548:[4831953,8481,8587,'0 - 1'],
 741395:[4827974,681217,8525,'4 - 0'],
 741396:[4827973,6631,10219,'1 - 2'],
 741397:[4827976,9803,4116,'2 - 0'],
 741398:[4827975,455494,10217,'0 - 3'],
 401875907:[5832893,10219,6660,'1 - 1']
};
const [plan,path]=process.argv.slice(2);
const known=JSON.parse(fs.readFileSync(plan)),data=JSON.parse(fs.readFileSync(path));
let paused=false;
for(const [code,league] of Object.entries(clockData.competitions)){
 for(const row of league.rows){
  const [key,year,start,h,a,goals]=row;
  if(goals!==null||!links[key]||!data[code]||known[code].includes(key)||data[code].rows.some(r=>r[0]===key))continue;
  const [id,home,away,scoreStr]=links[key].map(String);
  const m={id,home:{id:home},away:{id:away},status:{utcTime:start,finished:true,scoreStr,reason:{short:'FT'}}};
  try{
   if(paused)throw Error();
   await new Promise(resolve=>setTimeout(resolve,1000));
   const url=reportURL(id),res=await fetch(url,{signal:AbortSignal.timeout(12000)});
   if([403,429].includes(res.status))paused=true;
   if(!res.ok||new URL(res.url).origin!=='https://www.fotmob.com')throw Error();
   const evidence=report(page(await res.text()),m,code,[h,a]);
   data[code].rows.push([key,year,start,h,a,evidence.goals,'competition',url,null,evidence.minute,clockData.names[h],clockData.names[a]]);
   console.log(code,key,'verified archived report',id);
  }catch{
   console.log(code,key,'archive unavailable');
   data[code].failed=true;
  }
 }
}
fs.writeFileSync(path,JSON.stringify(data));
