import {readFile,writeFile} from 'node:fs/promises';
import {openingExpansion,openingFixtures} from '../dist/core/opening-competition.mjs';
import {openingFeed} from '../dist/core/opening-goal.mjs';
import {collectSummary} from './audit-opening-expansion.mjs';
import legacy from '../dist/data/opening-history.json' with {type:'json'};
import expanded from '../dist/data/opening-expansion.json' with {type:'json'};

const audit=JSON.parse(await readFile('output/divisions-audit.json','utf8'));
const through=audit.through;
const names={},competitions={};
for(const [id,spec] of Object.entries(openingExpansion)){
  let matches,boards;
  if(spec.lower){
    ({matches,boards}=audit.competitions[id]);
    if(boards.some(b=>b.error)||!matches.length)throw Error('Incomplete boards for '+id);
  }else{
    const prev=(spec.original?legacy:expanded).competitions[id];
    const months=new Date(id==='uefa.champions'?'2025-09-01':prev.through.slice(0,7)+'-01');
    const seen=new Set(prev.rows.filter(r=>Array.isArray(r[5])).map(r=>r[0]));
    const phases=new Map(),unique=new Map();
    boards=[];
    for(;months<=new Date(through);months.setUTCMonth(months.getUTCMonth()+1)){
      const month=months.toISOString().slice(0,7);
      const source=openingFeed+id+'/scoreboard?dates='+month.replace('-','')+'&limit=1000';
      const data=await (await fetch(source,{signal:AbortSignal.timeout(15000)})).json();
      const rows=openingFixtures(data,id).filter(r=>Date.parse(r.start)+21600000<=Date.parse(through));
      boards.push({month,source,checkedAt:new Date().toISOString(),completed:rows.length});
      for(const f of rows){
        phases.set(f.id,f.phase);
        if(!seen.has(f.id)&&Date.parse(f.start)+21600000>Date.parse(prev.through))unique.set(f.id,f);
      }
    }
    const fixtures=[...unique.values()];
    matches=[];
    for(let i=0;i<fixtures.length;i+=4)matches.push(...await Promise.all(fixtures.slice(i,i+4).map(f=>collectSummary(id,f))));
    if(id==='uefa.champions')for(const r of prev.rows)r[6]=phases.get(r[0])??'unknown';
    if(spec.original)for(const r of prev.rows)r[6]??='league';
  }
  const rows=matches.map(m=>{
    names[m.home]=m.homeName; names[m.away]=m.awayName;
    return [m.id,m.season,m.start,m.home,m.away,m.openingGoals?.map(g=>[g.teamId,g.seconds])??null,m.phase,m.source,m.checkedAt];
  });
  if(spec.original)rows.push(...legacy.competitions[id].rows);
  const unique=[...new Map(rows.map(r=>[r[0],r])).values()];
  competitions[id]={through,boardCheckedAt:boards.map(b=>b.checkedAt).sort().at(-1),boards,rows:unique};
  console.log(id,unique.length,'records,',unique.filter(r=>!r[5]).length,'gaps');
}
await writeFile('dist/data/division-clocks.json',JSON.stringify({names,competitions,through})+'\n');
