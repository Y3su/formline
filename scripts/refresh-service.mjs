// Only these requests can receive the private Site credential.
const worker=process.env.FORMLINE_WORKER_ORIGIN;
if(worker!==undefined&&!/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(worker))throw Error('Invalid Worker origin');
export const base=(worker||'https://formline-match-lab.yukiiithegreat.chatgpt.site')+'/api/';
export const authHeader=(worker?'':'OAI-Sites-')+'Authorization';
export const minute=60_000;
export function retryAfter(value,now=Date.now()){
 return /^\d+$/.test(value??'')?now+Number(value)*1000:Date.parse(value)||now+15*minute;
}
export function formline(token,send=fetch){
 async function request(path,job,method,body){
  const response=await send(base+path,{method,redirect:'error',signal:AbortSignal.timeout(60000),
   headers:{[authHeader]:'Bearer '+token,'X-Formline-Job':job,'Content-Type':'application/json'},
   body:body===undefined?undefined:JSON.stringify(body)});
  if(!response.ok){
   const e=Error('Private site HTTP '+response.status);
   e.status=response.status;
   if(response.status===429)e.retryAt=retryAfter(response.headers.get('Retry-After'));
   throw e;
  }
  return response.json();
 }
 return {
  women:(id,body)=>request('picks?women='+encodeURIComponent(id),'women-study','POST',body),
  training:body=>request('picks','training',body?'POST':'GET',body),
  results:(path='',method='GET')=>request('picks'+path,'results',method),
  prices:items=>request('top-prices','ph-prices',items?'POST':'GET',items),
  monitor:(method='GET')=>request('lineup-monitor','pregame',method)
 };
}

export async function refreshSoccer(monitor,progress=()=>{}){
 let batches=0;
 for(let calls=1;calls<=200;calls++){
  const state=await monitor('POST');
  if(typeof state.more!=='boolean')throw Error('Invalid sweep');
  batches=state.pickGroups??batches;
  progress({calls,batches});
  if(state.more)continue;
  const saved=await monitor();
  if(!Number.isFinite(Date.parse(state.completedAt))||saved.completedAt!==state.completedAt||saved.more!==false)
   throw Error('Unverified sweep');
  const {completedAt,checked,verified,fixtures,results,gaps}=saved;
  return {calls,batches,completedAt,checked,verified,fixtures,results,gaps};
 }
 throw Error('Sweep exceeded 200 calls');
}

export function priceSummary(items,result,check,retryAt){
 const verified=check.targets.filter(t=>result.saved.includes(t.id)&&items.some(i=>
  i.id===t.id&&i.at===t.last?.at&&i.status===t.last?.status&&i.no===t.last?.no&&i.yes===t.last?.yes));
 const priced=verified.filter(t=>t.last.status==='observed').length;
 const counts={};
 for(const {last} of verified)counts[last.status]=(counts[last.status]??0)+1;
 return {checked:items.length,saved:result.saved.length,verified:verified.length,priced,counts,retryAt};
}

// Fixed cadence, no burst of missed calls after sleep. Honor longer provider pauses.
export function nextCheck(start,now,interval,failures,retryAt=0){
 const due=failures?now+Math.min(60,5*2**(failures-1))*minute:Math.max(start+interval,now+minute);
 return Math.max(due,retryAt||0);
}

export async function refreshResults(request){
 const {pending}=await request();
 let checked=0;
 for(const i of pending){
  if(!Number.isInteger(i)||i<0)throw Error('Invalid group');
  for(let n=0;n<10;n++){
   const batch=await request('?batch='+i,'POST');
   checked+=batch.checked;
   if(!batch.more)break;
   if(n===9)throw Error('Result backlog');
  }
 }
 const {last}=await request('?complete=1','POST');
 if(!last||(await request()).last!==last)throw Error('Results readback failed');
 return {checked,last};
}
