import {freezeTrial,summarize} from '../dist/core/history-trial.mjs';
import {clockData} from '../dist/core/clock-data.mjs';
import extra from '../dist/data/additional-clocks.json' with {type:'json'};
import archive from '../dist/data/verified-clocks.json' with {type:'json'};
import minute from '../dist/data/minute-archive.json' with {type:'json'};
const {SITE_ACCESS:token,FORMLINE_WORKER_ORIGIN:origin}=process.env;
if(!token||!/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(origin))throw Error('Missing private configuration');
async function request(task,body){
 const response=await fetch(origin+'/api/picks?historyTrial='+task,{method:body?'POST':'GET',
  headers:{Authorization:'Bearer '+token,'X-Formline-Job':'shot-relay','Content-Type':'application/json'},
  redirect:'error',signal:AbortSignal.timeout(45000),body:body?JSON.stringify(body):undefined});
 if(!response.ok)throw Error('HTTP '+response.status);
 return response.json();
}
const {today,now,days,results,field,top,sources,revision}=await request('field');
for(const [code,s] of Object.entries(sources)){
 // Minute archives use a separate team ID namespace.
 if(minute[code])s.rows=[];
 s.primary.push(...clockData.competitions[code]?.rows??[],...extra[code]?.rows??[],
  ...Object.values(archive[code]?.months??{}).flatMap(m=>m.rows??[]));
}
const frozen=freezeTrial(field,top,sources,now);
if(frozen)days[today]=frozen;
const board=days[today];
const report={...summarize(days,results),today,candidates:board?.length??field.length,
 adjusted:board?.filter(g=>g.n).length??0,
 phase:board?'Locked before kickoff':!field.length?'Waiting for daily picks':
 field.some(g=>Date.parse(g.start)<=now)?'Skipped · first kickoff passed':'Skipped · incomplete lock'};
const {checked}=await request('save',{revision,field:frozen,report,results});
const saved=await request('report');
if(saved.checked!==checked||saved.locked!==report.locked)throw Error('Trial readback failed');
console.log('Verified isolated trial',JSON.stringify(saved));
