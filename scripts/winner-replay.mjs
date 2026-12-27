import {readFile,writeFile} from 'node:fs/promises';
import {createEngine,evaluationCutoff} from '../dist/core/engine.mjs';
import {compare,measure,version} from '../dist/core/winner-trial.mjs';
const bundle=JSON.parse(await readFile(new URL('../dist/data/replay.json',import.meta.url)));
const engine=createEngine(bundle),groups={};
for(const e of bundle.events.slice().sort((a,b)=>Date.parse(a.start)-Date.parse(b.start))){
 const f=e.result,at=evaluationCutoff(e,1);
 if(!f||f.void||e.startPrecision==='tournament'||!(Date.parse(e.start)>=Date.parse(bundle.evaluation[e.league]))||
   Date.parse(at)!==Date.parse(e.start)-3600000)continue;
 const y=f.home===f.away?'draw':f.home>f.away?'home':'away';
 (groups[e.league]??=[]).push({...compare(engine,e,at),start:e.start,y});
}
const report=Object.fromEntries(Object.entries(groups).map(([k,a])=>[k,{...measure(a),total:a.length}]));
console.table(Object.entries(report).map(([league,r])=>({league,eligible:r.n,total:r.total,current:r.base.brier,trial:r.trial.brier,logLoss:r.trial.loss,review:r.review})));
if(process.argv.includes('--save'))await writeFile(new URL('../dist/data/winner-replay.json',import.meta.url),JSON.stringify({version,report},null,2)+'\n');
