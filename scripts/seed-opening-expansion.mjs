import { readFile, writeFile } from 'node:fs/promises';
import { openingExpansion, openingMinimum, openingSample } from '../dist/core/opening-competition.mjs';
import { teamOpeningInputs, teamOpeningProbability } from '../dist/core/team-opening-goal.mjs';
import { iso, ms } from '../dist/core/math.mjs';
import { fit, metric, paired, protocol } from './validate-team-opening-goals.mjs';

const repo=new URL('../',import.meta.url);
const load=async file=>JSON.parse(await readFile(new URL(file,repo),'utf8'));
const save=(file,value)=>writeFile(new URL(file,repo),JSON.stringify(value)+'\n');
const [audit,coverage]=await Promise.all([load('output/opening-expansion-audit.json'),load('output/opening-expansion-coverage.json')]);
if(audit.through!==coverage.through)throw Error('Run fixture reconciliation for the current audit cutoff before publishing');

const names={};
const competitions={};
const predictions=[];
const settings={...protocol, testFrom:'2026-07-01', warmup:openingMinimum};
for(const [id,spec] of Object.entries(openingExpansion)){
  if(spec.lower||spec.original)continue;
  const group=audit.competitions[id];
  const checks=Object.values(coverage.competitions[id].seasons);
  if(group.boards.some(board=>board.error)||checks.some(check=>check.missing.length||
    check.providerOnly.some(row=>row.phase!=='domestic-playoff'))){
    throw Error(spec.name+' needs a complete fixture reconciliation before seeding');
  }
  const splits=new Map(checks.flatMap(check=>check.matchPairs)
    .filter(row=>row.exception?.reason.startsWith('Match resumed')).map(row=>[row.fixtureId,row.reference.start]));
  const rows=group.matches.map(match=>{
    names[match.home]=match.homeName;
    names[match.away]=match.awayName;
    // KNVB confirms that the second date is when the original match resumed.
    const start=splits.get(match.id)??match.start;
    return [match.id,match.season,start,match.home,match.away,
      match.openingGoals?.map(goal=>[goal.teamId,goal.seconds])??null,match.phase,match.source,match.checkedAt];
  });
  const phase=spec.csvCode?'league':'league-phase';
  const blocked=rows.filter(row=>row[5]===null).length;
  const dates=rows.filter(row=>row[5]!==null&&row[6]===phase).sort((a,b)=>ms(a[2])-ms(b[2]));
  const examples=dates.flatMap(([fixture,season,start,home,away,goals])=>{
    const at=iso(ms(start)-settings.minutesBefore*60000);
    const sample=openingSample(rows,season,phase,at).rows;
    if(sample.length<openingMinimum)return [];
    const average=sample.filter(row=>row[5].length).length/sample.length;
    const view={competitions:{[id]:{rows:sample}}};
    const inputs=teamOpeningInputs(view,id,{home,away,start},at);
    return [{fixture,season,start,at,observed:Number(Boolean(goals.length)),average,inputs,sample:sample.length}];
  });
  const training=examples.filter(row=>row.start<settings.testFrom&&row.inputs);
  const weights=fit(training,row=>row.average,row=>row.inputs.features);
  const holdout=examples.filter(row=>row.start>=settings.testFrom).map(row=>({...row,competition:id,phase,
    team:row.inputs?teamOpeningProbability(row.average,row.inputs.features,weights):null}));
  const comparable=holdout.filter(row=>row.team!==null);
  const comparison=paired(comparable,'team','average');
  predictions.push(...holdout);
  const validation={phase,training:training.length,selected:comparison.improves?'team':'average',
    weights:comparison.improves?weights:null,comparison,
    metrics:{average:metric(holdout,'average'),comparable:metric(comparable,'average'),team:metric(comparable,'team')}};
  const boardCheckedAt=group.boards.map(board=>board.checkedAt).sort().at(-1);
  const audited=rows.length-blocked;
  competitions[id]={through:audit.through,boardCheckedAt,audited,clockGaps:blocked,rows,validation};
  console.log(spec.name,audited,'audited;',comparison.n,'paired tests;',validation.selected);
}

const report={through:audit.through,checkedAt:audit.collectedAt,names,competitions,protocol:settings,resultDelayHours:6};
await save('dist/data/opening-expansion.json',report);
await writeFile(new URL('output/opening-expansion-predictions.jsonl',repo),predictions.map(row=>JSON.stringify(row)).join('\n')+'\n');
