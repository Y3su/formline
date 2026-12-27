import test from 'node:test';
import assert from 'node:assert/strict';
import {createEngine} from '../dist/core/engine.mjs';
import {compare,measure} from '../dist/core/winner-trial.mjs';
import {captureWinner,settleWinner,winnerResponse,report} from '../dist/live/winner-trial.mjs';
import {winnerPanel} from '../dist/winner-ui.mjs';
import replay from '../dist/data/replay.json' with {type:'json'};
const engine=createEngine(replay);
test('four sports preserve production, draws and chronological boundaries',()=>{
 for(const league of ['NBA','NFL','EPL','ATP','WTA']){
  const e=replay.events.findLast(x=>x.league===league&&x.result&&!x.result.void&&(!x.knownAt||Date.parse(x.knownAt)<=Date.parse(x.start)-3600000));
  const at=new Date(Date.parse(e.start)-3600000).toISOString();
  const before=engine.forecast(e,at).probability;
  const r=compare(engine,e,at);
  assert.deepEqual(before,r.base);
  assert.deepEqual(engine.forecast(e,at).probability,before);
  assert.deepEqual(Object.keys(r.base).sort(),Object.keys(r.trial).sort());
  assert.throws(()=>compare(engine,e,e.start));
 }
});
test('winner ledger keeps first cutoff, excludes late submissions and cannot publish picks',async()=>{
 const now=Date.now(),date=n=>new Date(now+n).toISOString();
 const event={sport:'basketball',league:'NBA',id:'espn-nba-1',providerId:'1',start:date(500000),home:{id:'2',name:'A'},away:{id:'3',name:'B'}};
 let data;
 const bucket={get:async()=>data&&{etag:'1',json:async()=>JSON.parse(data)},put:async(k,v)=>{assert.equal(k,'research/winner-v1/NBA');data=v;return true}};
 for(const n of [-50000,-2000])assert(await captureWinner(bucket,{event,checkedAt:date(n),history:[],updates:[]}));
 assert.equal(await captureWinner(bucket,{event,checkedAt:event.start}),false);
 const d=report(JSON.parse(data),now);
 assert.equal(d.upcoming[0].first.at,date(-50000));
 assert.equal(d.upcoming[0].latest.at,date(-2000));
 assert.equal(d.upcoming[0].latest.enough,false);
 assert.match(winnerPanel({NBA:d}),/A vs B/);
 assert.equal((await winnerResponse(new Request('https://example.org',{method:'POST'}),bucket,'NBA')).status,403);
});
test('final grading rejects reschedules, mismatched teams and incomplete games',()=>{
 const start='2026-01-02T10:00:00Z',r={start,latest:{at:'2026-01-02T09:00:00Z'},first:{base:{home:.4,draw:.3,away:.3}},provider:'123',teams:['2','3']};
 const c={id:'123',date:start,status:{type:{completed:true,name:'STATUS_FINAL'}},competitors:['home','away'].map((homeAway,i)=>({homeAway,score:'1',team:{id:String(i+2)}}))};
 const run=()=>settleWinner('EPL',r,{leagues:[{slug:'eng.1'}],events:[{competitions:[c]}]},'test',Date.parse(start)+9000000);
 assert.equal(run().y,'draw');
 c.date='2026-01-03T10:00:00Z';assert(!run());
 c.date=start;c.status.type.completed=false;assert(!run());
 c.status.type.completed=true;c.competitors[0].team.id='4';assert(!run());
});
test('tiny samples cannot pass the review gate',()=>{
 const r=measure([{enough:true,start:'2026-01-01',base:{home:.5,away:.5},trial:{home:.8,away:.2},y:'home'}]);
 assert(r.delta>0);assert(!r.review);
});
