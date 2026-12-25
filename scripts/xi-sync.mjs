import fs from 'node:fs';
const {SITE_ACCESS:token,FORMLINE_WORKER_ORIGIN:origin}=process.env;
if(!token||!/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(origin))throw Error('Missing private configuration');
async function request(task,body){
 const response=await fetch(origin+'/api/picks?xiTrial='+task,{method:body?'POST':'GET',
  headers:{Authorization:'Bearer '+token,'X-Formline-Job':'shot-relay','Content-Type':'application/json'},
  redirect:'error',signal:AbortSignal.timeout(45000),body});
 if(!response.ok)throw Error('HTTP '+response.status);
 return response.json();
}
const [task,path]=process.argv.slice(2);
if(task==='verify-impact'){
 const {verifyImpact}=await import('./verify-impact.mjs');
 const data=await request('verify');
 if(!data.at||!Array.isArray(data.records))throw Error('No audit response');
 const t=verifyImpact(data.records);
 const summary=['Lineup impact checks at '+data.at,'Confirmed panels checked '+t.verified,'Matching submitted XIs in published forecasts '+t.applied,'Incomplete comparisons '+t.missing,'Changed probability '+t.probability,'Changed fair odds '+t.odds,'Changed rank '+t.rank,'Changed Top 10 membership '+t.membership];
 if(!t.verified)summary.push('Waiting for the first confirmed lineup pair.');
 console.log(summary.join('\n'));
 if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,summary.join('  \n')+'\n');
}else if(task==='history-plan'){
 const plan=await request('history');
 if(!Array.isArray(plan.groups))throw Error('Invalid league plan');
 fs.writeFileSync(path,JSON.stringify(plan));
 console.log('Leagues awaiting history',plan.groups.length);
}else if(task==='history-save'){
 const batches=JSON.parse(fs.readFileSync(path));
 let errors=0;
 for(const batch of batches){
  try{
   const d=await request('history',JSON.stringify(batch));
   if(d.code!==batch.code||!Number.isInteger(d.count))throw Error('Invalid response');
   console.log(d.code,'saved reports',d.count,'linked fixtures',d.links);
  }catch(e){errors++;console.error(batch.code,'history storage unavailable',e.message.match(/^HTTP [0-9]+$/)?.[0]??'')}
 }
 for(let i=0;i<3;i++){
  try{
   const {at}=await request('save','[]');
   const saved=await request('report');
   if(!at||Date.parse(saved.at)<Date.parse(at))throw Error('Missing readback');
   console.log('Verified history comparison',saved.at,saved.scored,'usable out of',saved.fixtures.length);
   break;
  }catch(e){if(i===2||e.message!=='HTTP 409')throw e}
 }
 if(errors)throw Error('Some league imports failed');
}else if(task==='plan'){
 const plan=await request('plan');
 if(!Array.isArray(plan.games))throw Error('No plan');
 fs.writeFileSync(path,JSON.stringify(plan));
 console.log('Due fixtures',plan.games.length);
}else if(task==='save'){
 const {at}=await request('save',fs.readFileSync(path,'utf8'));
 const saved=await request('report');
 if(!at||at!==saved.at)throw Error('Trial readback failed');
 const {counts,conflicts,upcoming,failed,comparisons}=saved;
 console.log('Verified XI trial',JSON.stringify({at,counts,conflicts,upcoming,failed,comparisons}));
 if(failed)console.log('::warning::Some lineup checks were unavailable. Existing observations were preserved.');
}else throw Error('Invalid task');

