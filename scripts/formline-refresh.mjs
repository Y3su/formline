// Independent per-session runner. The detached worker has no listening port or AI dependencies.
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {mkdirSync,readFileSync,writeFileSync,renameSync,unlinkSync,existsSync} from 'node:fs';
import {setTimeout as sleep} from 'node:timers/promises';
import {credential,collectPrices} from './update-top-prices.mjs';
import {formline,refreshResults,refreshSoccer,nextCheck,minute} from './refresh-service.mjs';

const dir=new URL('../.cache/refresh/',import.meta.url);
const file=name=>new URL(name,dir);
const lock=file('owner'),status=file('status.json'),pending=file('pending');
const stopFlag=pid=>file('stop-'+pid);
const iso=(ms=Date.now())=>new Date(ms).toISOString();
function owner(){
 if(!existsSync(lock))return;
 const id=Number(readFileSync(lock,'utf8').trim());
 if(!Number.isSafeInteger(id)||id<=0)throw Error('Invalid lock');
 try{process.kill(id,0);return id}catch(e){if(e.code!=='ESRCH')throw e}
}
function report(){
 const id=owner();
 const state=existsSync(status)?JSON.parse(readFileSync(status,'utf8')):{};
 console.log(JSON.stringify({running:Boolean(id),...state},null,2));
}
function launch(token){
 const child=spawn(process.execPath,[fileURLToPath(import.meta.url),'worker'],{
  detached:true,windowsHide:true,stdio:['pipe','ignore','ignore','ipc']
 });
 const timeout=setTimeout(()=>process.exit(1),25000);
 child.once('message',message=>{
  clearTimeout(timeout);
  console.log(message==='ready'?'Formline refresh started':'Could not start. Check private access or existing worker.');
  child.disconnect();
  child.unref();
  process.exit(message==='ready'?0:1);
 });
 child.stdin.on('error',()=>{});
 child.stdin.end(token);
}
async function worker(){
 if(!process.send||process.stdin.isTTY)throw Error('Use start');
 let token='';
 for await(const bytes of process.stdin)token+=bytes;
 if(!token||owner())throw Error('Unavailable');
 const api=formline(token);
 await api.monitor();
 if(owner())throw Error('Already running');
 if(existsSync(lock))unlinkSync(lock);
 writeFileSync(lock,String(process.pid),{flag:'wx'});
 const stop=stopFlag(process.pid);
 if(existsSync(stop))unlinkSync(stop);
 const state={pid:process.pid,started:iso(),prices:{},soccer:{},results:{}};
 function save(){
  writeFileSync(pending,JSON.stringify(state));
  renameSync(pending,status);
 }
 process.on('exit',()=>{
  if(existsSync(stop))unlinkSync(stop);
  if(owner()===process.pid)unlinkSync(lock);
 });
 save();
 process.send('ready');
 let stopping=false;
 const closing=()=>stopping||existsSync(stop);
 async function loop(name,interval,run){
  const job=state[name];
  let failures=0;
  while(!closing()){
   const start=Date.now();
   Object.assign(job,{attempt:iso(start),phase:'checking',next:null,progress:null});
   save();
   let retryAt=0;
   try{
    const result=await run(info=>{
     if(closing())throw Error('Stopping');
     job.progress=info;save();
    });
    retryAt=result.retryAt;
    job.result=result;
    if(name==='prices'&&result.checked&&(!result.priced||result.verified!==result.checked)){
     job.phase='partial';
     failures=result.priced?0:failures+1;
    }else{
     job.phase=result.gaps?.length?'partial':'complete';
     failures=0;
    }
    job.error=null;
    if(name==='prices'&&result.priced)job.lastPriceReadback=iso();
    if(name!=='prices'||(result.checked&&result.verified===result.checked))job.lastVerified=iso();
   }catch(e){
    job.phase='failed';
    job.error=e.status?'HTTP '+e.status:'Check or readback failed';
    retryAt=e.retryAt;
    failures++;
    if([401,403].includes(e.status))stopping=true;
   }
   job.finished=iso();
   const due=nextCheck(start,Date.now(),interval,failures,retryAt);
   job.next=closing()?null:iso(due);
   save();
   while(!closing()&&Date.now()<due)await sleep(Math.min(5000,due-Date.now()));
  }
 }
 await Promise.all([
  loop('prices',5*minute,()=>collectPrices(api.prices)),
  loop('results',15*minute,()=>refreshResults(api.results)),
  (async()=>{while(!closing()&&!state.results.finished)await sleep(1000);
    await loop('soccer',60*minute,progress=>refreshSoccer(api.monitor,progress))})()
 ]);
 state.stopped=iso();save();
}
async function main(){
 mkdirSync(dir,{recursive:true});
 switch(process.argv[2]){
  case 'start':
   if(owner()){console.log('Formline refresh is already active');return}
   launch(await credential());break;
  case 'worker':await worker();break;
  case 'status':report();break;
  case 'stop':{
   const pid=owner();
   if(pid)writeFileSync(stopFlag(pid),'stop');
   console.log(pid?'Stopping after active requests':'Already stopped');break;
  }
  default:console.log('Use start, status or stop');
 }
}
main().catch(()=>{
 if(process.connected)process.send('failed');
 else console.error('Formline refresh could not run.');
 process.exitCode=1;
});
