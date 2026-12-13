import {writeFileSync} from 'node:fs';
import {clockData} from '../dist/core/clock-data.mjs';
import {indexHistory} from '../dist/core/early-matchup.mjs';
import {firstGoalPair} from '../dist/core/first-goal.mjs';
import {dayKey,groupBy,challenger} from '../dist/core/picks.mjs';
const events=[];
for(const [code,history] of Object.entries(indexHistory(clockData))){
 const phase=code.startsWith('uefa.')?'league-phase':'league';
 for(const [id,season,start,home,away,goals,stage] of history){
  if(season!==2026||phase!==stage)continue;
  const day=dayKey(start),at=new Date(Date.parse(day+'T00:00:00+08:00')-1).toISOString();
  const pair=firstGoalPair(history,{season,start,phase,home,away},at);
  if(pair)events.push({day,id,code,start,at,p:1-pair.yes,baseline:1-pair.average,hit:Number(!goals.length)});
 }
}
const qualified=groupBy(events,r=>r.day).filter(([,g])=>g.length>10);
const ordered=qualified.flatMap(([,g])=>g.sort((a,b)=>b.p-a.p||a.start.localeCompare(b.start)||a.id.localeCompare(b.id)).map((r,i)=>({...r,rank:i+1})));
function measure(a){
 const mean=f=>a.reduce((s,x)=>s+f(x),0)/a.length;
 return {n:a.length,hit:mean(x=>x.hit),mean:mean(x=>x.p),brier:mean(x=>(x.p-x.hit)**2),baseline:mean(x=>(x.baseline-x.hit)**2),logLoss:mean(x=>-Math.log(x.hit?x.p:1-x.p))};
}
const trial=challenger(ordered.map(x=>({g:{start:x.start,result:{status:'Final',score:[0,0],clock:true,early:!x.hit,at:new Date(Date.parse(x.start)+86400000).toISOString()}},m:{market:'five',side:'no',p:x.p},v:{at:x.at}})));
const report={days:qualified.length,from:ordered.map(x=>x.day).sort()[0],to:ordered.map(x=>x.day).sort().at(-1),all:measure(ordered),top:measure(ordered.filter(x=>x.rank<=10)),other:measure(ordered.filter(x=>x.rank>10)),trial};
console.log(report);
writeFileSync('dist/data/daily-replay.json',JSON.stringify(report)+'\n');
