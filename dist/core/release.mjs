import {measure} from './winner-trial.mjs';
import {gate,gateDetails} from './five-ml.mjs';

import {pace} from './release-eta.mjs';
function checks(m,initial){
 if(!m.n)return [];
 return [{ref:'current',delta:m.delta,clear:initial?m.se!=null&&m.delta>2.58*m.se:m.delta>0,
  lossOK:m.trial.loss<=m.base.loss,hitOK:m.trial.hit>=m.base.hit}];
}

// Only paired, pregame forecasts enter a decision. A rollback starts a new
// evidence epoch so old successes cannot immediately reactivate the candidate.
export function decide(previous,groups,at,healthy=true){
 const old={...(previous??{stage:'testing',events:[]}),initial:groups.map(g=>({
  name:g.name,pace:pace(g.rows,at),checks:g.checks,n:g.rows.length,days:new Set(g.rows.map(r=>new Date(Date.parse(r.start)+28800000).toISOString().slice(0,10))).size,pass:g.pass
 }))};
 const transition=(stage,reason)=>{
  const event={at,stage,reason,from:old.stage};
  return {...old,...event,progress:[],initial:stage==='reverted'?old.initial.map(g=>({name:g.name,n:0,days:0,pass:false})):old.initial,events:[...old.events,event],since:stage==='reverted'?at:old.since};
 };
 if(!healthy||!groups.length)return old;
 const testing=groups.every(g=>g.pass);
 if(old.stage!=='active'&&old.stage!=='confirming')
  return testing?transition('confirming','Initial tests passed. Collecting fresh results.'):old;
 const windows=groups.map(g=>{
  const sorted=g.rows.filter(r=>Date.parse(r.at)>Date.parse(old.at))
   .sort((a,b)=>Date.parse(b.start)-Date.parse(a.start));
  const dates=new Set();
  for(let i=0;i<sorted.length;i++){
   dates.add(new Date(Date.parse(sorted[i].start)+28800000).toISOString().slice(0,10));
   if(i>=49&&dates.size>=7)return sorted.slice(0,i+1);
  }
  return sorted;
 });
 const results=windows.map(rows=>measure(rows));
 const enough=r=>r.n>=50&&r.days>=7;
 const worse=r=>r.delta<0||r.trial.loss>r.base.loss||r.trial.hit<r.base.hit;
 const bad=results.findIndex(r=>enough(r)&&worse(r));
 if(bad>=0)return transition('reverted',groups[bad].name+' declined against the prior model.');
 if(old.stage==='confirming'&&testing&&results.every(r=>enough(r)&&r.delta>0))
  return transition('active','Fresh comparisons confirmed lower Brier scores with no loss in hit rate or log loss.');
 return {...old,progress:results.map((r,i)=>({name:groups[i].name,checks:checks(r,false),n:r.n,days:r.days,gain:r.delta,decline:enough(r)&&worse(r),pass:enough(r)&&!worse(r)&&r.delta>0}))};
}
export function winnerRelease(doc,at){
 const groups=['first','latest'].map(name=>{
  const rows=Object.values(doc.rows).filter(r=>r.final&&r[name].enough&&r[name].at>(doc.release?.since??'')&&
    Date.parse(r[name].at)<Date.parse(r.start)&&Date.parse(r.final.at)<=Date.parse(at)&&Date.parse(r.start)<Date.parse(r.final.at))
   .map(r=>({...r[name],start:r.start,settled:r.final.at,y:r.final.y}));
  const metric=measure(rows);
  return {name,rows,checks:checks(metric,true),pass:metric.review};
 });
 return decide(doc.release,groups,at,!doc.failed);
}
export function fiveRelease(previous,sets,at){
 const pair=p=>({home:p,away:1-p});
 const groups=Object.entries(sets).filter(([name,a])=>name!=='shots'||a.length).map(([name,a])=>{
  const sample=a.filter(r=>r.at>(previous?.since??'')&&Date.parse(r.at)<Date.parse(r.start)&&Date.parse(r.start)<Date.parse(at));
  const rows=sample.map(r=>({at:r.at,start:r.start,settled:r.settled,enough:true,base:pair(r.current),trial:pair(r.enhanced),y:r.y?'home':'away'}));
  return {name,rows,checks:gateDetails(sample,'enhanced'),pass:gate(sample,'enhanced')};
 });
 return decide(previous,groups,at);
}
export function releaseLabel(r){
 return ({active:'Enhanced active',confirming:'Checking fresh results',reverted:'Previous model restored'})[r?.stage]??'Testing';
}
