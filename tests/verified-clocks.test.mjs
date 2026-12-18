import test from 'node:test';
import assert from 'node:assert/strict';
import {auditMonth,verifiedSample,clockIds} from '../dist/core/clock-audit.mjs';
import {clockForecast,updateClocks} from '../dist/live/verified-clocks.mjs';
import {exactGoals} from '../dist/live/minute-updates.mjs';
import {competitionProfiles} from '../dist/catalog/models.mjs';
import {snapshot} from '../dist/live/pick-service.mjs';
import seed from '../dist/data/verified-clocks.json' with {type:'json'};
const at='2026-12-19T00:00:00Z';
test('verified archives support sixteen new profiles and withhold four at the audit date',()=>{
 const held=[];
 for(const [code,{months,check}] of Object.entries(seed)){
  const sample=verifiedSample(code,months,check,at);
  assert.ok(check.url.startsWith('https://site.api.espn.com/apis/site/v2/sports/soccer/'+code+'/summary?event='));
  assert.ok(check.fotmob.startsWith('https://www.fotmob.com/match/'));
  assert.equal(Math.ceil(check.seconds/60),check.minute);
  const s=competitionProfiles.find(s=>s.id===code);
  const f={id:'234',home:{id:'123'},away:{id:'456'},start:'2026-12-20T20:00Z'};
  const v=snapshot(s,f,{},[],at);
  assert.equal(!!v?.early,sample.ready,code);
  if(!sample.ready)held.push(code);
 }
 assert.deepEqual(held.sort(),['afc.asian.cup','aut.1','concacaf.gold','conmebol.america']);
});
test('a rounded fifth minute or a score mismatch cannot count as a clean start',()=>{
 const goal={scoringPlay:true,team:{id:'1'},clock:{value:299}};
 const game={id:'44',date:'2026-12-12T12:00Z',uid:'s:600~l:735~e:44',status:{type:{name:'STATUS_FULL_TIME',completed:true}},competitors:[{homeAway:'home',id:'1',score:1},{homeAway:'away',id:'2',score:0}],details:[goal]};
 const data={leagues:[{slug:'sco.1',id:735}],events:[{season:{year:2026},competitions:[game]}]};
 const audit=()=>auditMonth('sco.1','202612',data,at);
 assert.deepEqual(audit().rows[0][5],[['1',299]]);
 goal.clock.value=300;assert.equal(audit().rows.length,0);
 goal.clock.value=301;assert.deepEqual(audit().rows[0][5],[]);
 game.competitors[0].score=2;assert.equal(audit().rows.length,0);
 data.events.push(data.events[0]);assert.throws(audit);
});
test('failed checks retain history and lower divisions cannot convert minute labels to seconds',async()=>{
 const previous={months:{},lastSuccess:at};
 const failed=await updateClocks('sco.1',previous,Date.parse(at),async()=>{throw Error()});
 assert.ok(failed.error);assert.equal(failed.lastSuccess,at);
 const m={home:{id:'1'},away:{id:'2'}},g={type:'Goal',isHome:true,time:5,timeStr:5};
 assert.equal(exactGoals([g],m),null);
 assert.deepEqual(exactGoals([{...g,timeStr:'04:59',elapsedSeconds:299}],m),[['1',299]]);
 assert.deepEqual(exactGoals([{...g,time:6,timeStr:'05:00',elapsedSeconds:300}],m),[]);
});
test('activation depends on sample, coverage, check time and precision',()=>{
 const {months,check}=seed['aut.1'];
 const rows=Array.from({length:5},(_,i)=>['a'+i,2026,'2026-12-15T12:00Z','1','2',[],'competition']);
 const more={rows,goals:12,seconds:11,total:5,checkedAt:at};
 const ready=()=>verifiedSample('aut.1',{...months,more},check,at).ready;
 assert.equal(ready(),true);more.total=40;assert.equal(ready(),false);
 more.total=5;more.seconds=0;assert.equal(ready(),false);
 more.seconds=11;more.checkedAt='2026-12-20T00:00Z';assert.equal(ready(),false);
});
