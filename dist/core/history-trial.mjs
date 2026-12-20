import {dayKey} from './picks.mjs';
const ms=Date.parse,day=86400000;
const fixture=r=>[ms(r[2]),r[3],r[4]].join('/');
export function adjust(game,{primary=[],rows=[]}={}){
 const ids=new Set(),pairs=new Set();
 function duplicate(r){
  if(ids.has(String(r[0]))||pairs.has(fixture(r)))return true;
  ids.add(String(r[0]));pairs.add(fixture(r));return false;
 }
 primary.filter(r=>Array.isArray(r[5])).forEach(duplicate);
 let w=0,residual=0,n=0;
 for(const r of rows){
  const age=(ms(game.at)-ms(r[2]))/day;
  if(!(age>=.25&&age<=540&&ms(r[8])<=ms(game.at))||r[9]!==false||String(r[0])===game.provider||
   !Array.isArray(r[5])||!r[5].every(g=>Number.isInteger(g[1])&&g[1]>=0&&g[1]<300)||duplicate(r))continue;
  if(!game.teams.some(t=>r[3]===t||r[4]===t))continue;
  const weight=2**(-age/180)*(r[3]===game.teams[0]||r[4]===game.teams[1]?1:.65);
  w+=weight;n++;residual+=weight*(Number(!r[5].length)-game.p);
 }
 const shift=Math.max(-.03,Math.min(.03,residual/(36+w)));
 return {...game,n,q:game.p+shift};
}
export function freezeTrial(field,top,sources,now){
 const at=field[0]?.at;
 if(!field.length||top?.length!==Math.min(10,field.length)||new Set(field.map(x=>x.id)).size!==field.length||
  !field.every((g,i)=>g.at===at&&ms(g.versionAt)<=ms(at)&&ms(at)<=now&&now<ms(g.start)&&dayKey(g.start)===dayKey(at)&&
    g.teams?.length===2&&g.p>0&&g.p<1&&g.rank===i+1&&(!i||g.p<=field[i-1].p)&&
    (i>=10||(!top[i].reconstructed&&top[i].at===at&&top[i].p===g.p&&top[i].id===g.id))))return;
 return field.map(g=>adjust(g,sources[g.code]));
}
export function outcome(g,now){
 const r=g.result;
 if(r?.status==='Final'&&r.clock===true&&typeof r.early==='boolean'&&ms(g.start)<ms(r.at)&&ms(r.at)<=now&&
  (!Number.isFinite(r.seconds)||(r.seconds>=0&&r.early===(r.seconds<300))))return Number(!r.early);
}
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
function interval(values){
 if(values.length<2)return null;
 let seed=92371;
 const draws=Array.from({length:2000},()=>mean(values.map(()=>{
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  return values[Math.floor(values.length*seed/4294967296)];
 }))).sort((a,b)=>a-b);
 return [draws[49],draws[1950]];
}
export function summarize(days,results){
 const report={locked:Object.keys(days).length,short:0,pending:0,changed:0,swaps:0,complete:0,affected:0,gradedChanges:0,hits:0,alternative:0};
 const b=[],q=[],diff=[],lift=[];
 for(const field of Object.values(days)){
  if(field.length<10){report.short++;continue}
  const base=field.slice(0,10),test=[...field].sort((a,b)=>b.q-a.q||a.rank-b.rank).slice(0,10);
  const changes=base.filter(g=>g.q!==g.p).length,swaps=test.filter(g=>g.rank>10).length;
  report.changed+=changes;report.swaps+=swaps;
  const y=g=>results[g.id];
  if(![...base,...test].every(g=>[0,1].includes(y(g)))){report.pending++;continue}
  report.complete++;report.gradedChanges+=changes;
  if(changes||swaps)report.affected++;
  const errors=k=>mean(base.map(g=>(g[k]-y(g))**2));
  b.push(errors('p'));q.push(errors('q'));diff.push(errors('q')-errors('p'));
  const count=a=>a.filter(g=>y(g)).length;
  report.hits+=count(base);report.alternative+=count(test);lift.push((count(test)-count(base))/10);
 }
 if(b.length)Object.assign(report,{brier:mean(b),trialBrier:mean(q),errorDelta:interval(diff),hitDelta:interval(lift)});
 report.status=report.affected<30?'Collecting evidence':
  report.errorDelta[1]<0&&report.hitDelta[0]>=0?'Ready for manual review':'Improvement unverified';
 return report;
}
