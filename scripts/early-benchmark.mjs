import {mkdir,writeFile} from 'node:fs/promises';
import {clockData} from '../dist/core/clock-data.mjs';
import {openingExpansion} from '../dist/core/opening-competition.mjs';
import {estimateEarly,indexHistory} from '../dist/core/early-matchup.mjs';
import {protocol,metric,paired} from './validate-team-opening-goals.mjs';

const index=indexHistory(clockData),predictions=[],leagues={};
const groupKey=row=>row.moves[0].group;
const transfers=rows=>rows.filter(r=>r.transfer!==null&&new Set(r.moves.map(m=>m.group)).size===1);
const compare=rows=>({n:rows.length,adjusted:metric(rows,'transfer'),ordinary:metric(rows,'ordinary'),
  average:metric(rows,'average'),vsOrdinary:paired(rows,'transfer','ordinary'),vsAverage:paired(rows,'transfer','average')});
const groupTests=rows=>Object.fromEntries([...Map.groupBy(transfers(rows),groupKey)].map(([key,group])=>[key,compare(group)]));
for(const [id,rows] of Object.entries(index)){
  const spec=openingExpansion[id],source=clockData.competitions[id];
  const phase=id.startsWith('uefa.')?'league-phase':'league';
  // Older app versions already evaluated this season in the original ten leagues.
  const from=spec.lower?'2026-07-01':'2026-12-10';
  const replay=rows.filter(r=>r[6]===phase&&r[2]>='2026-07-01').reverse().flatMap(([fixture,season,start,home,away,goals])=>{
    const at=new Date(Date.parse(start)-protocol.minutesBefore*60000).toISOString();
    const result=estimateEarly(index,id,{season,phase,start,home,away},at);
    if(!result)return [];
    return [{id,fixture,start,home,away,at,...result,observed:Number(!!goals.length),ordinary:result.team??result.average}];
  });
  const examples=replay.filter(r=>r.start>=from);
  const earlier=replay.filter(r=>r.start<from&&r.team!==null);
  const eligible=examples.filter(r=>r.team!==null);
  predictions.push(...examples);
  const teamVsAverage=paired(eligible,'team','average');
  leagues[id]={name:spec.name,phase,from,through:source.through,verified:rows.length,total:source.rows.length,
    scheduled:source.rows.filter(r=>r[2]>=from&&r[6]===phase).length,eligible:examples.length,
    diagnostic:earlier.length?{average:metric(earlier,'average'),team:metric(earlier,'team'),groups:groupTests(earlier)}:null,
    team:metric(eligible,'team'),average:metric(eligible,'average'),teamVsAverage,
    groups:groupTests(examples),allowed:[],selected:teamVsAverage.improves?'team':'average'};
}
const groups=groupTests(predictions);
for(const [id,test] of Object.entries(leagues)){
  for(const [key,check] of Object.entries(test.groups)){
    const pool=groups[key],local=check.vsOrdinary;
    // A local check must rule out a Brier loss of 0.002 or larger.
    const countries=new Set(transfers(predictions).filter(r=>groupKey(r)===key).map(r=>r.id.split('.')[0]));
    if(countries.size>=2&&pool.vsOrdinary.improves&&pool.vsAverage.improves&&local.n>=30&&local.weeks>=6&&local.early>=3&&
      local.delta<=0&&local.high<0.002&&check.vsAverage.delta<=0)test.allowed.push(key);
  }
  if(test.allowed.length){
    const rows=predictions.filter(r=>r.id===id).map(r=>({...r,candidate:r.transfer!=null&&
      r.moves.every(m=>m.group===groupKey(r))&&test.allowed.includes(groupKey(r))?r.transfer:test.teamVsAverage.improves?r.ordinary:r.average}));
    test.adjustedVsAverage=paired(rows,'candidate','average');
    if(test.adjustedVsAverage.improves)test.selected='adjusted';
  }
  console.log(id,test.verified+'/'+test.total,'paired',test.team.n,'early',test.team.early,
    test.average.brier?.toFixed(5),test.team.brier?.toFixed(5),test.selected);
}
const report={version:'paired-attack-v1',protocol:{...protocol,testFrom:'See each league',resultDelayHours:6,
  localCheck:'30 matches, 6 weeks, 3 early goals. No measured loss vs ordinary or average, upper bound below +0.002 vs ordinary.'},leagues,groups};
await mkdir('output',{recursive:true});
await writeFile('output/early-predictions.jsonl',predictions.map(r=>JSON.stringify(r)).join('\n')+'\n');
await writeFile('dist/data/early-validation.json',JSON.stringify(report)+'\n');
console.log('Comparable moves',Object.fromEntries(Object.entries(groups).map(([k,g])=>[k,g.n])));
