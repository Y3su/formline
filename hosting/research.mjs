import {freezeTrial,summarize} from '../dist/core/history-trial.mjs';
import {clockData} from '../dist/core/clock-data.mjs';
import extra from '../dist/data/additional-clocks.json' with {type:'json'};
import archive from '../dist/data/verified-clocks.json' with {type:'json'};
import minuteArchive from '../dist/data/minute-archive.json' with {type:'json'};

const minute=60000;
const leagues=['NBA','NFL','EPL','ATP','WTA'];
const fresh=(stamp,now,minutes=35)=>Date.parse(stamp)<=now&&Date.parse(stamp)>now-minutes*minute;
export const soccerCron='3-58/5 * * * *',mainCron='4-59/5 * * * *';
export function client(service,env){
 return async (path,body)=>{
  const job=/^(schedule|context)\//.test(path)?'news-archive':/^picks\?(xi|history)Trial=/.test(path)?'shot-relay':'results';
  const res=await service.fetch(new Request(env.APP_ORIGIN+'/api/'+path,{
   method:body?'POST':'GET',redirect:'manual',headers:{Authorization:'Bearer '+env.JOB_KEY,'X-Formline-Job':job,'Content-Type':'application/json'},
   body:body&&body!==true?JSON.stringify(body):undefined
  }));
  if(!res.ok){await res.body?.cancel();throw Error('Research HTTP '+res.status)}
  return res.json();
 };
}
async function history(request){
 const {today,now,days,results,field,top,sources,revision}=await request('field');
 for(const [code,s] of Object.entries(sources)){
  // Minute archives use a separate team ID namespace.
  if(minuteArchive[code])s.rows=[];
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
}
async function batch(tasks,width){
 const missed=[];
 await Promise.all(Array.from({length:width},async()=>{
  while(tasks.length){
   const [name,fn]=tasks.shift();
   try{await fn()}catch{missed.push(name)}
  }
 }));
 return missed;
}
export async function soccer(call,now){
 const root='picks?winnerTrial=';
 const codes=await call(root+'catalog');
 if(!codes.length||!codes.every(c=>/^[a-z0-9._]+$/.test(c)))throw Error('Invalid research catalog');
 // Rotate one partition each tick. The winner endpoint enforces its own
 // 20-minute active / 3-hour idle cooldown even when GitHub also runs.
 const page=Math.floor(now/(5*minute))%Math.ceil(codes.length/20);
 const saved=await call(root+'soccer-'+page);
 const due=codes.slice(page*20,page*20+20).filter(c=>!fresh(saved[c]?.checked,now,25));
 const missed=await batch(due.map(c=>[c,async()=>{
  const r=await call(root+c,true);
  if(r.failed||!Number.isInteger(r.records)||!fresh(r.checked,Date.now(),181))throw Error('Unverified profile');
 }]),2);
 return {page,checked:due.length-missed.length,missed};
}
export async function core(call,now,labAt,shortlistOpen=false){
 const root='picks?winnerTrial=';
 const reports=await call(root+'report');
 const tasks=[],fixtures=[],failures=[];
 if(!fresh(labAt,now,shortlistOpen?10:35))tasks.push(['lab',async()=>{
  const r=await call('picks?lab=1',true);
  if(!fresh(r.at,Date.now())||!Number.isInteger(r.riskDays))throw Error('Missing lab readback');
 }]);
 tasks.push(['history',async()=>{
  const request=(task,body)=>call('picks?historyTrial='+task,body);
  const saved=await request('report');
  if(!fresh(saved.checked,now))await history(request);
 }]);
 tasks.push(['lineup-grade',async()=>{
  const request=(task,body)=>call('picks?xiTrial='+task,body);
  if(!fresh((await request('report')).at,now,18)){
   // Grade existing evidence only. New third-party previews require the GitHub collector.
   const {at}=await request('save',[]);
   if(!at||(await request('report')).at!==at)throw Error('Missing XI readback');
  }
 }]);
 for(const l of leagues){
  const d=reports[l];
  if(!d)throw Error('Missing research report');
  if(!fresh(d.checked,now)||d.failed)tasks.push([l+'-grade',async()=>{
   const r=await call(root+l,true);
   if(!fresh(r.checked,Date.now())||r.failed)throw Error('Unverified finals');
  }]);
  // Grading and pregame snapshots have independent timestamps.
  tasks.push([l+'-schedule',async()=>{
   const {events}=await call('schedule/'+l);
   for(const g of events){
    const lead=Date.parse(g.start)-now;
    if(!/^\d{1,12}$/.test(g.providerId)||!(lead>0&&lead<=1440*minute))continue;
    const old=d.upcoming.find(r=>r.provider===g.providerId&&r.start===g.start&&
     r.teams.every((id,i)=>id===g[i?'away':'home'].id));
    if(fresh(old?.latest.at,now,lead<=180*minute?35:360))continue;
    fixtures.push({l,g,lead,last:Date.parse(old?.latest.at)||0});
   }
  }]);
 }
 failures.push(...await batch(tasks,2));
 fixtures.sort((a,b)=>Number(b.lead<180*minute)-Number(a.lead<180*minute)||a.last-b.last||a.lead-b.lead);
 const due=fixtures.slice(0,14);
 const missed=await batch(due.map(({l,g})=>[l+'-snapshot',async()=>{
  if(Date.parse(g.start)<=Date.now())throw Error('Kickoff passed');
  const d=await call('context/'+l+'/'+g.providerId);
  if(!d.winnerSaved||d.event?.start!==g.start||d.event.providerId!==g.providerId||
    !(Date.parse(d.checkedAt)<Date.parse(g.start)))throw Error('Missing winner snapshot');
 }]),2);
 return {saved:due.length-missed.length,deferred:fixtures.length-due.length,missed:[...failures,...missed]};
}
export async function recoverResearch(service,env,store,cron,now=Date.now()){
 const key='monitor/research/'+(cron===mainCron?'main':'soccer');
 const old=await store.get(key);
 if((await old?.json())?.until>now)return 'already running';
 const lease=await store.put(key,JSON.stringify({until:now+4*minute}),{onlyIf:old?{etagMatches:old.etag}:{etagDoesNotMatch:'*'}});
 if(!lease)return 'already running';
 const call=client(service,env);
 const lab=cron===mainCron?(await (await store.get('soccer-picks/v1/shadow-v1'))?.json())?.report:null;
 const today=new Date(now+8*3600000).toISOString().slice(0,10);
 const open=lab?.collection?.day!==today||lab.collection.locked<10;
 const result=cron===soccerCron?await soccer(call,now):await core(call,now,lab?.at,open);
 await store.put(key,JSON.stringify({...result,at:new Date().toISOString(),until:now+4*minute}),{onlyIf:{etagMatches:lease.etag}});
 if(result.missed.length)console.warn('Research incomplete',result.missed);
 return result;
}
