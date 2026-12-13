import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { openingFeed, readOpeningMatch } from '../dist/core/opening-goal.mjs';
import { HOURS, ms } from '../dist/core/math.mjs';
import { openingExpansion as expansionCompetitions, openingFixtures as normalizeExpansionBoard } from '../dist/core/opening-competition.mjs';
export { expansionCompetitions, normalizeExpansionBoard };

export function normalizeExpansionSummary(data, league) {
  const {header}=data;
  if (!header?.competitions?.length) throw Error('Match summary is incomplete');
  const rows=normalizeExpansionBoard({ leagues:[header.league],
    events:[{ season:header.season,competitions:header.competitions }] },league);
  if (rows.length!==1) throw Error('Match summary did not identify one completed fixture');
  return rows[0];
}

export function retainExpansionWindow(previous, month, cutoff) {
  const rows=(previous?.matches??[]).filter(row=>row.start?.slice(0,7)===month&&ms(row.start)+6*HOURS<=cutoff);
  const check=previous?.boards?.find(row=>row.month===month&&row.checkedAt&&row.completed!==undefined);
  return { rows,check };
}

const directory=new URL('../.cache/opening-expansion/',import.meta.url);
const output=new URL('../output/',import.meta.url);
const startDate='2025-07-01T00:00:00.000Z';
let throttleUntil=0;

async function readProvider(url) {
  for (let attempt=0;;attempt++) {
    try {
      const wait=throttleUntil-Date.now();
      if(wait>0)await new Promise(resolve=>setTimeout(resolve,wait));
      const response=await fetch(url,{signal:AbortSignal.timeout(15000)});
      if(response.status===429){
        const retry=response.headers.get('Retry-After');
        const delay=retry&&/^\d+$/.test(retry)?Number(retry)*1000:Math.max(5000,(ms(retry)||0)-Date.now());
        throttleUntil=Math.max(throttleUntil,Date.now()+Math.min(delay,55000));
      }
      if(!response.ok)throw Object.assign(Error('ESPN HTTP '+response.status),{status:response.status});
      return {data:await response.json(),checkedAt:new Date().toISOString()};
    }catch(error){
      if(attempt===2||[401,403,404].includes(error.status))throw error;
      await new Promise(resolve=>setTimeout(resolve,700*(attempt+1)));
    }
  }
}

async function pool(items,width,action) {
  let index=0;
  await Promise.all(Array.from({length:width},async()=>{
    while(index<items.length)await action(items[index++]);
  }));
}

function matchesFixture(row,fixture) {
  return row?.id===fixture.id&&ms(row.start)===ms(fixture.start)&&row.home===fixture.home&&row.away===fixture.away&&
    fixture.score?.every((score,i)=>row.score?.[i]===score);
}

export async function collectSummary(league,fixture) {
  let source=openingFeed+league+'/summary?event='+fixture.id+'&lang=en&region=us';
  if(!fixture.score)return {...fixture,source,openingGoals:null,gap:'Scoreboard score or participants unavailable'};
  const file=new URL(league+'-'+fixture.id+'.json',directory);
  try {
    const saved=JSON.parse(await readFile(file,'utf8'));
    if(matchesFixture(saved,fixture)&&Array.isArray(saved.openingGoals))return {...fixture,source:saved.source,
      checkedAt:saved.checkedAt,openingGoals:saved.openingGoals,first:saved.first};
  }catch(error){if(error.code!=='ENOENT')throw error;}
  try{
    let snapshot;
    try{snapshot=await readProvider(source);}
    catch(error){
      if(![401,403,404].includes(error.status))throw error;
      source='https://www.espn.com/core/soccer/match/_/gameId/'+fixture.id+'?xhr=1';
      const fallback=await readProvider(source);
      snapshot={...fallback,data:fallback.data.gamepackageJSON};
    }
    const {data,checkedAt}=snapshot;
    if(data?.header?.league?.slug!==league||String(data.header.league.id)!==expansionCompetitions[league].espnId||data.header.season?.year!==fixture.season){
      return {...fixture,source,checkedAt,openingGoals:null,gap:'Match summary competition or season did not match the fixture'};
    }
    const parsed=readOpeningMatch(data,expansionCompetitions[league].lower?{...fixture,regulationBoard:true}:fixture);
    if(!parsed){
      const end=data.keyEvents?.some(play=>play.type?.type==='end-regular-time');
      return {...fixture,source,checkedAt,openingGoals:null,gap:end?'Goal clock or score could not be reconciled':'Regulation-end marker missing'};
    }
    const record={...fixture,source,checkedAt,openingGoals:parsed.openingGoals,first:parsed.first};
    await writeFile(file,JSON.stringify(record));
    return record;
  }catch(error){return {...fixture,source,checkedAt:new Date().toISOString(),openingGoals:null,gap:error.message};}
}

export async function runOpeningExpansion(requested,lower=false) {
  const cutoff=ms(requested);
  if(!Number.isFinite(cutoff)||cutoff>Date.now()||cutoff<ms(startDate)+HOURS)throw Error('Use a past UTC cutoff in the two-season audit window.');
  const through=new Date(cutoff).toISOString();
  const months=[];
  for(const month=new Date(startDate);ms(month)<cutoff;month.setUTCMonth(month.getUTCMonth()+1))months.push(month.toISOString().slice(0,7));
  await Promise.all([mkdir(directory,{recursive:true}),mkdir(output,{recursive:true})]);
  const reportFile=new URL(lower?'divisions-audit.json':'opening-expansion-audit.json',output);
  let saved;
  try{ saved=JSON.parse(await readFile(reportFile,'utf8')); }
  catch(error){if(error.code!=='ENOENT')throw error;}
  const groups=Object.fromEntries(Object.entries(expansionCompetitions).filter(([,s])=>!s.original&&!!s.lower===lower).map(([key,spec])=>[key,{name:spec.name,boards:[],fixtures:new Map(),matches:[]} ]));
  await pool(Object.keys(groups).flatMap(league=>months.map(month=>[league,month])),5,async([league,month])=>{
    const group=groups[league];
    const source=openingFeed+league+'/scoreboard?dates='+month.replace('-','')+'&limit=1000';
    try{
      const {data,checkedAt}=await readProvider(source);
      const rows=normalizeExpansionBoard(data,league).filter(row=>ms(row.start)>=ms(startDate)&&ms(row.start)+6*HOURS<=cutoff);
      for(const row of rows){
        const previous=group.fixtures.get(row.id);
        if(previous&&!matchesFixture(previous,row))throw Error('Conflicting fixture rows for '+row.id);
        group.fixtures.set(row.id,row);
      }
      group.boards.push({month,source,checkedAt,completed:rows.length});
    }catch(error){
      const {rows,check}=retainExpansionWindow(saved?.competitions?.[league],month,cutoff);
      for(const row of rows)if(!group.fixtures.has(row.id))group.fixtures.set(row.id,row);
      group.boards.push({...check,month,source,attemptedAt:new Date().toISOString(),retained:rows.length,error:error.message});
    }
  });
  const work=Object.entries(groups).flatMap(([id,g])=>[...g.fixtures.values()].map(row=>[id,row]));
  console.log('Boards checked. Reading goal clocks for',work.length,'completed matches.');
  let completed=0;
  await pool(work,8,async([league,fixture])=>{
    groups[league].matches.push(await collectSummary(league,fixture));
    completed++;
    if(completed%350===0)console.log('Checked',completed,'of',work.length,'match summaries.');
  });
  for(const group of Object.values(groups)){
    delete group.fixtures;
    group.boards.sort((a,b)=>a.month.localeCompare(b.month));
    group.matches.sort((a,b)=>ms(a.start)-ms(b.start)||a.id.localeCompare(b.id));
  }
  const report={through,collectedAt:new Date().toISOString(),clockRule:'Elapsed match time strictly before 05:00',
    resultAvailabilityHours:6,competitions:groups};
  await writeFile(reportFile,JSON.stringify(report)+'\n');
  return report;
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const report=await runOpeningExpansion(process.argv[2]||new Date().toISOString(),process.argv.includes('--lower'));
  for(const [league,group] of Object.entries(report.competitions)){
    console.log(league,group.matches.length,'completed',group.matches.filter(row=>row.openingGoals!==null).length,
      'verified',group.boards.filter(row=>row.error).length,'failed board checks');
  }
}
