// Retrospective feature ablation. Results cannot promote a model or enter the live ledger.
import styles from '../dist/data/early-style.json' with {type:'json'};
import australian from '../dist/data/aus-pressure.json' with {type:'json'};
import {historyIndex} from '../dist/live/opening-archive.mjs';
import {extraHistory} from '../dist/live/extra-clocks.mjs';
import {shotSignals} from '../dist/core/match-lab.mjs';
import {clamp} from '../dist/core/five-ml.mjs';
const ms=Date.parse,all=[];
function score(rows){
 const brier=k=>rows.reduce((s,r)=>s+(r[k]-r.y)**2,0)/rows.length;
 return {n:rows.length,league:brier('base'),shots:brier('pred')};
}
for(const [code,input] of Object.entries({...styles,'aus.1':australian})){
 const clocks=historyIndex[code]??extraHistory(code)??[];
 const rows=[],tests=[];
 for(const r of [...input].sort((a,b)=>ms(a.start)-ms(b.start))){
  const target=clocks.find(x=>x[0]===r.id&&x[3]===r.h&&x[4]===r.a&&ms(x[2])===ms(r.start));
  if(!Array.isArray(target?.[5]))continue;
  const now=ms(r.start)-3600000;
  const prior=clocks.filter(x=>Array.isArray(x[5])&&ms(x[2])+21600000<now&&ms(r.start)-ms(x[2])<365*86400000);
  const signal=shotSignals({rows,teams:[r.h,r.a]},r,now);
  if(signal&&prior.length>=30){
   const base=clamp(prior.filter(x=>!x[5].length).length/prior.length);
   tests.push({base,pred:clamp(base+signal.pace),y:+!target[5].length});
  }
  // Reconstruct completed match availability. Strict mode uses actual collection timestamps.
  rows.push({...r,seen:process.argv.includes('--strict')?r.seen:new Date(ms(r.start)+21600000).toISOString()});
 }
 if(tests.length)console.log(code,score(tests));
 all.push(...tests);
}
console.log('ESPN shots only, '+(process.argv.includes('--strict')?'observed':'reconstructed')+' history',all.length?score(all):'no eligible games');
