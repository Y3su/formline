// Run after the historical UEFA collector. Exercise the Worker reader, including
// the alias and kickoff checks, against the independently extracted archive.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {checkLineupWatch} from '../dist/live/lineup-watch.mjs';
import {clockData} from '../dist/core/clock-data.mjs';
import {openingExpansion} from '../dist/core/opening-competition.mjs';
import {lineupName} from '../dist/core/opening-goal.mjs';
import archive from '../dist/data/lineup-archive.json' with {type:'json'};
const root='.cache/uefa-sheets/';
let count=0;
for(const s of archive.sheets.filter(s=>s.source==='UEFA')){
 const time=Date.parse(s.start)-1000;
 const event={sport:'soccer',league:'ph-soccer-'+openingExpansion[s.league].catalog,providerId:s.key,start:s.start,
  home:{id:s.home,name:clockData.names[s.home]},away:{id:s.away,name:clockData.names[s.away]}};
 const get=async(url,ttl,kind)=>{
  if(kind==='pdf'){
   assert.equal(url,s.url);
   return {value:new Uint8Array(fs.readFileSync(root+s.id+'.pdf')),at:new Date(time).toISOString(),modified:s.modified};
  }
  const date=new URL(s.directory).searchParams.get('fromDate');
  return {value:JSON.parse(fs.readFileSync(root+s.league+'-'+date+'.json'))};
 };
 const result=await checkLineupWatch(event,{get,now:()=>time});
 assert.equal(result.status,'published',s.url);
 assert.deepEqual(result.report.names.flat().map(lineupName),s.players.flat().map(lineupName),s.url);
 count++;
}
assert.ok(count);
console.log(count+' UEFA matches verified against archived starting sheets.');
