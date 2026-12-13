import {writeFileSync} from 'node:fs';
import archive from '../dist/data/minute-archive.json' with {type:'json'};
import {estimateEarly} from '../dist/core/early-matchup.mjs';
import {metric,paired} from './validate-team-opening-goals.mjs';

function replay(id,rows,cutoff){
 // These are ordinal minute labels. estimateEarly uses only scoring side and
 // presence of a goal. Do not pass this index to the elapsed-seconds archive.
 const index={[id]:rows.filter(r=>r[6]).map(([key,season,start,h,a,,goals])=>
  [key,parseInt(season),start,h,a,goals.filter(g=>g[1]<=cutoff),'league'])};
 const pairs=[];
 for(const [,season,start,home,away,goals] of index[id]){
  const at=new Date(Date.parse(start)-5400000).toISOString();
  const f=estimateEarly(index,id,{season,phase:'league',home,away,start},at);
  if(f?.team==null)continue;
  pairs.push({start,average:f.average,team:f.team,observed:Number(!!goals.length)});
 }
 return {team:metric(pairs,'team'),average:metric(pairs,'average'),comparison:paired(pairs,'team','average')};
}
const leagues={};
for(const [id,{rows,checked}] of Object.entries(archive)){
 const reported=replay(id,rows,5),strict=replay(id,rows,4);
 leagues[id]={checked,total:rows.length,verified:rows.filter(r=>r[6]).length,reported,strict};
 console.log(id,reported.team.n,reported.average.brier?.toFixed(5),reported.team.brier?.toFixed(5),reported.comparison.improves,strict.comparison.improves);
}
writeFileSync('dist/data/minute-validation.json',JSON.stringify({leagues}));
