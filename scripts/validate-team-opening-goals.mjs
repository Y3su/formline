import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { openingCompetitions } from '../dist/core/opening-goal.mjs';
import { teamOpeningInputs, teamOpeningProbability, competitionOpeningRate } from '../dist/core/team-opening-goal.mjs';
import { DAYS, iso, ms } from '../dist/core/math.mjs';

export const protocol={ testFrom:'2025-08-01', minutesBefore:90, warmup:100, minimumMatches:100,
  minimumEarlyGoals:10, minimumWeeks:12, bootstrapDraws:5000, regularization:0.025, confidence:0.95 };
const mean = rows=>rows.length?rows.reduce((a,b)=>a+b,0)/rows.length:null;
const brier = (p,y)=>(p-y)**2;

export function fit(rows, offset, predictor) {
  const weights=[0,0];
  if(!rows.length)return weights;
  for(let step=0;step<220;step++){
    const errors=rows.map(row=>teamOpeningProbability(offset(row),predictor(row),weights)-row.observed);
    for(let i=0;i<weights.length;i++){
      const gradient=mean(rows.map((row,j)=>errors[j]*predictor(row)[i]));
      weights[i]=Math.max(0,weights[i]-0.5*(gradient+protocol.regularization*weights[i]));
    }
  }
  return weights;
}

export function metric(rows,key) {
  const eligible=rows.filter(row=>Number.isFinite(row[key]));
  const groups=Map.groupBy(eligible,row=>Math.min(9,Math.floor(row[key]*10)));
  return { n:eligible.length, early:eligible.filter(row=>row.observed).length,
    brier:mean(eligible.map(row=>brier(row[key],row.observed))), bins:[...groups].sort(([a],[b])=>a-b)
    .map(([i,group])=>({ from:i/10,to:(i+1)/10,n:group.length,forecast:mean(group.map(row=>row[key])),observed:mean(group.map(row=>row.observed)) })) };
}

export function paired(rows,candidate,reference) {
  const eligible=rows.filter(row=>Number.isFinite(row[candidate])&&Number.isFinite(row[reference]));
  const weeks=[...Map.groupBy(eligible,row=>Math.floor((ms(row.start)+3*DAYS)/(7*DAYS))).values()].map(group=>({
    n:group.length,delta:group.reduce((total,row)=>total+brier(row[candidate],row.observed)-brier(row[reference],row.observed),0) }));
  const early=eligible.filter(row=>row.observed).length;
  if(weeks.length<2)return { n:eligible.length,early,weeks:weeks.length,delta:null,low:null,high:null,improves:false };
  let seed=47791;
  const values=Array.from({length:protocol.bootstrapDraws},()=>{
    let delta=0,n=0;
    for(const _ of weeks){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const draw=weeks[Math.floor(seed/2**32*weeks.length)];
      delta+=draw.delta; n+=draw.n;
    }
    return delta/n;
  }).sort((a,b)=>a-b);
  const tail=(1-protocol.confidence)/2;
  const low=values[Math.floor(values.length*tail)], high=values[Math.floor(values.length*(1-tail))];
  return { n:eligible.length,early,weeks:weeks.length,delta:weeks.reduce((n,w)=>n+w.delta,0)/eligible.length,low,high,
    improves:eligible.length>=protocol.minimumMatches&&early>=protocol.minimumEarlyGoals&&weeks.length>=protocol.minimumWeeks&&high<0 };
}

async function run() {
const history=JSON.parse(await readFile('.cache/opening-team-history.json','utf8'));
const comparisons={}, snapshotRows=[];
for(const [league,name] of Object.entries(openingCompetitions)){
  const source=history.competitions[league];
  const fixtures=source.rows.filter(row=>Array.isArray(row[5])).toSorted((a,b)=>ms(a[2])-ms(b[2]));
  const rows=fixtures.flatMap(([id,,start,home,away,goals])=>{
    const at=iso(ms(start)-protocol.minutesBefore*60000);
    const {n,rate}=competitionOpeningRate(history,league,at);
    if(n<protocol.warmup)return [];
    const inputs=teamOpeningInputs(history,league,{start,home,away},at);
    return [{id,league,home,away,start,at,observed:Number(Boolean(goals.length)),average:rate,inputs}];
  });
  const training=rows.filter(row=>row.start<protocol.testFrom&&row.inputs);
  const teamWeights=fit(training,row=>row.average,row=>row.inputs.features);
  const teamForecast=row=>teamOpeningProbability(row.average,row.inputs.features,teamWeights);
  const trainedWithDomestic=training.filter(row=>row.inputs.domestic.teams.some(Boolean));
  const domesticWeights=fit(trainedWithDomestic,teamForecast,row=>row.inputs.domestic.features);
  const holdout=rows.filter(row=>row.start>=protocol.testFrom).map(row=>{
    const team=row.inputs?teamForecast(row):null;
    const domestic=team!==null&&row.inputs.domestic.teams.some(Boolean)?teamOpeningProbability(team,row.inputs.domestic.features,domesticWeights):null;
    return {...row,team,domestic};
  });
  const eligible=holdout.filter(row=>row.team!==null), matched=eligible.filter(row=>row.domestic!==null);
  const teamVsAverage=paired(holdout,'team','average'), domesticVsAverage=paired(holdout,'domestic','average');
  const domesticVsTeam=paired(holdout,'domestic','team');
  const selected=domesticVsAverage.improves&&domesticVsTeam.improves?'domestic':teamVsAverage.improves?'team':'average';
  comparisons[league]={ name,asOf:source.through, audited:fixtures.length, clockGaps:source.rows.length-fixtures.length,
    training:training.length, domesticTraining:trainedWithDomestic.length, selected,
    weights:selected==='average'?null:{team:teamWeights,domestic:selected==='domestic'?domesticWeights:null},
    metrics:{ average:metric(eligible,'average'),team:metric(eligible,'team'),domestic:metric(matched,'domestic'),
      domesticAverage:metric(matched,'average'),domesticTeam:metric(matched,'team') },
    comparisons:{ teamVsAverage,domesticVsAverage,domesticVsTeam },
    domesticBoth:matched.filter(row=>row.inputs.domestic.teams.every(Boolean)).length };
  snapshotRows.push(...holdout);
  console.log(JSON.stringify({league,training:training.length,selected,teamWeights,domesticWeights,teamVsAverage,domesticVsAverage,domesticVsTeam}));
}
await mkdir('output',{recursive:true});
const report={protocol,leagues:comparisons,notes:'Before-05:00 probabilities reconstructed 90 minutes before kickoff. Candidate comparisons use the same matches as their benchmark. The test uses team histories available by each cutoff.'};
await writeFile('output/team-opening-validation.json',JSON.stringify(report,null,2)+'\n');
await writeFile('output/team-opening-predictions.jsonl',snapshotRows.map(row=>JSON.stringify(row)).join('\n')+'\n');
if(process.argv.includes('--publish-report'))await writeFile('dist/data/team-opening-validation.json',JSON.stringify(report)+'\n');
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await run();
