import fs from 'node:fs';
import {groups} from './history-collect.mjs';
const {SITE_ACCESS:token,FORMLINE_WORKER_ORIGIN:origin}=process.env;
if(!token||!/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(origin))throw Error('Missing private configuration');
const [task,path]=process.argv.slice(2);
if(!['plan','save'].includes(task))throw Error('Unknown task');
async function request(code,body){
 const url=origin+'/api/picks?teamHistory='+encodeURIComponent(code);
 const response=await fetch(url,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,
  'X-Formline-Job':'shot-relay','Content-Type':'application/json'},redirect:'error',
  signal:AbortSignal.timeout(25000),body:body?JSON.stringify(body):undefined});
 if(!response.ok)throw Error('HTTP '+response.status);
 return response.json();
}
const data=task==='plan'?{}:JSON.parse(fs.readFileSync(path));
let errors=0,added=0,partial=0,checked=0;
for(const code of groups){
 try{
  if(task==='plan'){
   const d=await request(code);
   if(d.code!==code||!Array.isArray(d.rows))throw Error('unexpected response');
   data[code]=d.rows.map(r=>r[0]);
  }else{
   if(!data[code])throw Error('missing check');
   const ack=await request(code,data[code]),saved=await request(code);
   if(ack.attempt!==saved.attempt||ack.count!==saved.rows.length)throw Error('readback failed');
   checked++;added+=ack.added;
   if(saved.failed||ack.conflicts)partial++;
   console.log(code,ack.added,'added,',ack.count,'saved,',ack.conflicts,'conflicts',saved.failed?'partial':'');
  }
 }catch(e){console.error(code,/^HTTP \d+$/.test(e.message)?e.message:'check failed');errors++}
}
if(task==='plan')fs.writeFileSync(path,JSON.stringify(data),{mode:0o600});
else{
 const summary=checked+' competitions checked, '+added+' additional history records, '+partial+' partial or conflicting checks, '+errors+' storage errors.';
 console.log(summary);
 if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,summary+'\n');
 if(partial)console.log('::warning::Some sources did not provide complete matching records.');
 if(checked===partial)process.exitCode=1;
}
if(errors)process.exitCode=1;
