import {dayKey} from '../../dist/core/picks.mjs';

// Do not wait for the independent grading schedule to capture a new board.
export function needsLock(report,now){
 return report.today!==dayKey(now)||report.phase!=='Locked before kickoff';
}
export async function capture(){
 const {SITE_ACCESS:token,FORMLINE_WORKER_ORIGIN:origin}=process.env;
 if(!token||!/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(origin))throw Error('Missing private configuration');
 const report=async()=>{
  const r=await fetch(origin+'/api/picks?historyTrial=report',{headers:{
   Authorization:'Bearer '+token,'X-Formline-Job':'shot-relay'},redirect:'error',
   signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('Trial status HTTP '+r.status);
  return r.json();
 };
 if(!needsLock(await report(),Date.now())){
  console.log('Today’s history comparison is already locked.');return;
 }
 try{await import('../../scripts/history-trial.mjs')}
 catch(error){
  if(error.message!=='HTTP 409'||needsLock(await report(),Date.now()))throw error;
  console.log('The scheduled comparison already captured this board.');
 }
}
