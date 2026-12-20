import {appendFileSync,readFileSync,writeFileSync} from 'node:fs';
import {formline,refreshSoccer} from '../../scripts/refresh-service.mjs';

const task=process.argv[2],token=process.env.SITE_ACCESS;
delete process.env.SITE_ACCESS;
// A sweep resumes from its persisted cursor. Never replay a price write.
async function send(url,init){
 const resumable=init.method==='GET'||new URL(url).pathname==='/api/lineup-monitor';
 for(let attempt=0;;attempt++){
  const target=new URL(url);
  if(init.method==='GET')target.searchParams.set('check',Date.now());
  const response=await fetch(target,init);
  if(![502,503,504].includes(response.status))return response;
  const detail=await response.clone().text();
  const code=detail.match(/(?:error code: |Error )(1[01]\d\d)/i)?.[1]??'unavailable';
  console.log('Worker',target.pathname,response.status,code);
  if(!resumable||attempt>=3)return response;
  await response.body?.cancel();
  await new Promise(resolve=>setTimeout(resolve,2000*2**attempt));
 }
}
const api=formline(token,send);
const local=name=>process.env.RUNNER_TEMP+'/formline-'+name+'.json';
const read=name=>JSON.parse(readFileSync(local(name),'utf8'));
const save=(name,data)=>writeFileSync(local(name),JSON.stringify(data),{mode:0o600});
const info=text=>{
 console.log(text);
 if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,text+'\n');
};
async function main(){
 if(task!=='collect'&&!token)throw Error('Missing Site access');
 if(task==='lineups'){
  const state=await api.monitor();
  const interval=state.fixtures?4:14;
  if(!state.more&&Date.now()-Date.parse(state.completedAt)<interval*60000&&process.env.GITHUB_EVENT_NAME!=='workflow_dispatch'){
   info('Recent sweep still current.');return;
  }
  const run=await refreshSoccer(api.monitor);
  info('Verified '+run.verified+'/'+run.checked+' competitions. Upcoming fixtures in scan: '+run.fixtures+'. Confirmed: '+(run.results?.confirmed??0)+'. Sweep saved '+new Date(run.completedAt).toISOString());
  // The lab API reads back its isolated store before returning aggregate counts.
  for(let attempt=0;attempt<2;attempt++){
   try{
    const lab=await api.results('?lab=1','POST');
    if(!Number.isFinite(Date.parse(lab.at))||!Number.isInteger(lab.games)||!Number.isInteger(lab.qualified))throw Error('Unverified lab report');
    console.log('Verified separate lab run',lab.at,'evaluated',lab.games,'qualified',lab.qualified);
    if(lab.issues)console.log('::warning::Some schedule or goal-clock checks need attention.');
    if(!(Date.now()-Date.parse(lab.monitor)<2700000))console.log('::warning::Pregame sweep overdue. Check Data health.');
    break;
   }catch{
    if(attempt)throw Error('Five-minute lab failed after retry');
    await new Promise(resolve=>setTimeout(resolve,8000));
   }
  }
  if(!run.verified)throw Error('No schedules verified');
  if(run.gaps?.length||run.results?.failed)console.log('::warning::Some pregame sources were unavailable.');
  return;
 }
 if(task==='targets'){
  const {targets}=await api.prices();
  if(!Array.isArray(targets)||targets.length>10)throw Error('Invalid targets');
  const due=targets.filter(({last})=>{
   if(!last)return true;
   const delay=last.status==='rate limited'?15:process.env.GITHUB_EVENT_NAME==='workflow_dispatch'?0:
    last.status==='redirect'?30:4;
   return Date.now()-Date.parse(last.at)>=delay*60000;
  });
  save('targets',due);
  appendFileSync(process.env.GITHUB_OUTPUT,'ready='+Boolean(due.length)+'\n');
  info('Due checks: '+due.length+' of '+targets.length);
  return;
 }
 if(task==='collect'){
  if(token)throw Error('Unexpected credential');
  const {collectPrices}=await import('../../scripts/update-top-prices.mjs');
  const targets=read('targets');
  // Diagnose directory redirects without fetching an untrusted destination.
  let unavailable=false;
  const example=targets.find(t=>t.league?.startsWith('https://1xbet-ph-mobi.com/en/line/football/'));
  if(example){
   const probe=await fetch(example.league,{redirect:'manual',signal:AbortSignal.timeout(10000)}).catch(()=>null);
   if(probe){
    const loc=probe.headers.get('location');
    await probe.body?.cancel();
    if(loc){
     const dest=new URL(loc,example.league);
     const same=dest.pathname.replace(/\/$/,'')===new URL(example.league).pathname.replace(/\/$/,'');
     const label=/^\/(?:[a-z]{2}\/)?[a-z-]{0,25}\/?$/.test(dest.pathname)?dest.pathname:'[other path]';
     info('Directory HTTP '+probe.status+' to '+dest.hostname+' '+label+' (same path: '+same+')');
     unavailable=!same&&!dest.pathname.startsWith('/en/line/football/');
    }else info('Directory HTTP '+probe.status);
    if(probe.status===429)throw Error('Rate limited');
   }
  }
  if(unavailable){
   info('Directory redirected outside the competition. Skipped further requests to this board.');
   save('observations',[]);
   console.log('::warning::No Philippine odds available from this runner.');
   return;
  }
  let items=[];
  // Stage only public observations. The separate publishing step verifies actual storage.
  await collectPrices(async batch=>{
   if(batch){items=batch;return {saved:[]}}
   return {targets:targets.map(t=>({...t,last:undefined}))};
  });
  save('observations',items);
  info('Collected '+items.length+' board checks.');
  return;
 }
 if(task!=='publish')throw Error('Unknown task');
 const batch=read('observations');
 const current=await api.prices();
 const items=batch.filter(item=>{
  const t=current.targets.find(g=>g.id===item.id);
  if(!t||t.last?.at>=item.at)return false;
  if(!t.last||['observed','suspended','no market'].includes(item.status))return true;
  return !['observed','suspended'].includes(t.last.status)||Date.now()-Date.parse(t.last.at)>600000;
 });
 if(batch.length!==items.length)info('Preserved fresher observations or skipped changed targets: '+(batch.length-items.length));
 if(batch.length&&batch.every(i=>i.status==='redirect'))console.log('::warning::Philippine board redirected every cloud check.');
 if(!items.length){info('No publishable observations. Previous prices retain their original timestamps.');return}
 const result=await api.prices(items);
 const {targets}=await api.prices();
 const confirmed=items.filter(i=>result.saved.includes(i.id)&&targets.some(t=>t.id===i.id&&t.last?.at===i.at&&t.last.status===i.status&&t.last.yes===i.yes&&t.last.no===i.no));
 const priced=confirmed.filter(i=>i.status==='observed').length;
 info('Read back '+confirmed.length+'/'+items.length+' attempts, including '+priced+' PH prices.');
 for(const status of ['no link','no market','suspended','redirect','read failed','rate limited','ambiguous','unavailable']){
  const n=confirmed.filter(i=>i.status===status).length;
  if(n)info(status+' — '+n);
 }
 if(confirmed.length!==items.length)throw Error('Incomplete readback');
 if(!priced)console.log('::warning::No current Philippine price verified.');
}
main().catch(e=>{console.error('Pregame check failed:',e.status?'HTTP '+e.status:e.name);process.exitCode=1});

