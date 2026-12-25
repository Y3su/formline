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
if(task==='plan'){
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

