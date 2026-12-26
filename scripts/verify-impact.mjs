import {matchEvidence} from '../dist/live/xi-evidence.mjs';
import {impact} from '../dist/live/lineup-impact.mjs';
import {lineupName} from '../dist/core/opening-goal.mjs';
export function verifyImpact(rows){
 const totals={verified:0,applied:0,missing:0,probability:0,odds:0,rank:0,membership:0};
 for(const r of rows){
  const [code,providerId,h,b,kick]=r.id.split(':');
  const event={sport:'soccer',providerFeed:'soccer/'+code,providerId,home:{id:h},away:{id:b},start:r.start};
  const lineupEvidence=matchEvidence(event,{records:{[r.id]:r}});
  const a=lineupEvidence?.audit;
  if(!a||Number(kick)!==Date.parse(r.start)||a.saved!==r.confirmed.saved||
   !(Date.parse(a.confirmation)<=Date.parse(a.saved)&&Date.parse(a.saved)<=Date.parse(a.latest.at)&&Date.parse(a.latest.at)<Number(kick))||
   a.before&&!(Date.parse(a.before.at)<Date.parse(a.confirmation)))throw Error('Invalid pregame comparison');
  const html=impact(event,{lineupEvidence},[]);
  if(!html.includes('Starting lineups confirmed')||!html.includes('Automatic lineup check')||
    !r.confirmed.names.every(t=>new Set(t.map(lineupName)).size===11))throw Error('Confirmation missing from panel');
  totals.verified++;
  if(a.applied&&a.currentMatch!==false)totals.applied++;
  if(!a.before||a.latest.p==null||!a.latest.rank||!a.before.rank)totals.missing++;
  for(const [field,key,format] of [['probability','p',n=>(n*100).toFixed(2)+'%'],['odds','p',n=>(1/n).toFixed(2)],['rank','rank',n=>'#'+n],['membership','rank',n=>n<=10?'In':'Out']]){
   const render=x=>x?.[key]==null?'Unavailable':format(x[key]);
   const left=render(a.before),right=render(a.latest);
   const status=[left,right].includes('Unavailable')?'Incomplete':left===right?'Unchanged':'Changed';
   if(!html.includes(status+'</small></th><td>'+left+'</td><td>'+right+'</td>'))throw Error('Panel mismatch for '+field);
   if(status==='Changed')totals[field]++;
  }
  if(a.before?.lock!=null&&a.latest.lock!=null&&a.before.lock!==a.latest.lock)throw Error('Locked Top 10 changed');
 }
 return totals;
}
