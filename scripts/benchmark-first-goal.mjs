import {writeFileSync,mkdirSync} from 'node:fs';
import {clockData} from '../dist/core/clock-data.mjs';
import {indexHistory,estimateEarly} from '../dist/core/early-matchup.mjs';
import {firstGoalPair,firstGoalVersion,settings,minuteIndex} from '../dist/core/first-goal.mjs';
import {openingExpansion} from '../dist/core/opening-competition.mjs';
import {resultFeeds} from '../dist/catalog/lower-results.mjs';
import archive from '../dist/data/minute-archive.json' with {type:'json'};
import {metric,paired} from './validate-team-opening-goals.mjs';

const matches=[],leagues={};
function summary(rows){
 return {average:metric(rows,'average'),original:metric(rows,'original'),team:metric(rows,'team'),
  vsAverage:paired(rows,'team','average'),vsOriginal:paired(rows,'team','original')};
}
function replay(id,history,timing){
 const phase=id.startsWith('uefa.')?'league-phase':'league';
 const rows=[];
 for(const [key,season,start,home,away,goals,stage] of history){
  if(season!==2026||stage!==phase)continue;
  const at=new Date(Date.parse(start)-90*60000).toISOString();
  const fixture={home,away,start,phase,season};
  const f=firstGoalPair(history,fixture,at);
  if(!f)continue;
  const old=estimateEarly({[id]:history},id,fixture,at);
  if(old?.team==null)continue;
  rows.push({id,timing,key,start,at,home,away,average:f.average,original:old.team,team:f.yes,observed:Number(goals.length>0)});
 }
 matches.push(...rows);
 return summary(rows);
}
for(const [id,history] of Object.entries(indexHistory(clockData))){
 leagues[id]={name:openingExpansion[id].name,timing:'seconds',...replay(id,history,'seconds')};
}
for(const [id,g] of Object.entries(archive)){
 const sorted=[...g.rows].sort((a,b)=>b[2].localeCompare(a[2]));
 leagues[id]={name:resultFeeds[id].name,timing:'minutes',...replay(id,minuteIndex(sorted),'minutes'),
  excludingFifth:replay(id,minuteIndex(sorted,4),'minutes4')};
}
const groups={};
for(const timing of ['seconds','minutes','minutes4']){
 const group=summary(matches.filter(r=>r.timing===timing));
 groups[timing]=group;
 console.log(timing,group.team.n,group.average.brier,group.original.brier,group.team.brier,group.vsAverage.low,group.vsAverage.high);
}
const report={version:firstGoalVersion,settings,season:2026,minutesBefore:90,groups,leagues};
mkdirSync('output',{recursive:true});
writeFileSync('output/first-goal-pairs.jsonl',matches.sort((a,b)=>a.start.localeCompare(b.start)).map(r=>JSON.stringify(r)).join('\n')+'\n');
writeFileSync('dist/data/first-goal-validation.json',JSON.stringify(report)+'\n');
