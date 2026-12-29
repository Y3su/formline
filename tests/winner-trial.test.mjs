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

import {extra,catalogueUpdate} from '../dist/live/winner-trial.mjs';
import {archiveVersion} from '../dist/core/winner-trial.mjs';
import {competitionProfiles} from '../dist/catalog/models.mjs';
test('catalog covers each other soccer profile exactly once, including women and divisions',async()=>{
 assert.equal(extra.size+1,competitionProfiles.filter(s=>s.sport==='soccer').length);
 assert(extra.has('eng.w.1')&&extra.has('eng.3')&&extra.has('uefa.champions')&&!extra.has('eng.1'));
 const req=new Request('https://example.org'),bucket={get:async()=>null};
 const {pages}=await (await winnerResponse(req,bucket,'report')).json();
 const data={};
 for(let i=0;i<pages;i++)Object.assign(data,await (await winnerResponse(req,bucket,'soccer-'+i)).json());
 assert.deepEqual(Object.keys(data),[...extra.keys()]);
 assert.match(winnerPanel(data),/Champions League/);
 assert.equal((await winnerResponse(req,bucket,'eng.2')).status,403);
});
test('catalog winner keeps cutoffs, excludes future history and requires exact final',()=>{
 const now=Date.now(),date=d=>new Date(now+d*3600000).toISOString();
 const g={id:'1',home:{id:'2',name:'A'},away:{id:'3',name:'B'},start:date(4),projection:{asOf:date(-1),expected:{home:1,away:1},probability:{home:.35,draw:.3,away:.35}}};
 const profile={id:'eng.2',goalPrior:1,fixtures:[g],input:[-100,-80,-60,-1].map(h=>({...g,id:String(h),start:date(h),scores:[2,1]}))};
 const doc={rows:{}};
 catalogueUpdate(doc,profile,now);
 const r=Object.values(doc.rows)[0];
 assert.deepEqual(r.first.history,{home:3,away:3});
 assert(r.first.trial.home>r.first.trial.away&&r.first.trial.draw>0);
 catalogueUpdate(doc,profile,now+60000);
 assert.notEqual(r.first.at,r.latest.at);
 profile.input.push({...g,away:{id:'8'},scores:[0,1]});
 catalogueUpdate(doc,profile,now+8*3600000);
 assert(!r.final);
 profile.input.push({...g,scores:[2,2]});
 catalogueUpdate(doc,profile,now+8*3600000);
 assert.equal(r.final.y,'draw');
 assert.equal(r.first.at,date(0));
});
test('tennis v2 reduces confidence without flipping winners or mixing old trials',()=>{
 for(const l of ['ATP','WTA']){
  assert.equal(archiveVersion(l),'winner-v2');
  const g=replay.events.findLast(x=>x.league===l&&x.result&&!x.result.void&&!x.knownAt)??replay.events.findLast(x=>x.league===l&&x.result&&!x.result.void);
  const f=compare(engine,g,new Date(Date.parse(g.start)-1).toISOString());
  assert(f.enough);
  assert.equal(Math.sign(f.base.home-.5),Math.sign(f.trial.home-.5));
  assert(Math.abs(f.trial.home-.5)<Math.abs(f.base.home-.5));
 }
});

import {scoreboardDate} from '../dist/live/winner-trial.mjs';
test('ESPN results use the US evening date with daylight saving boundaries',()=>{
 assert.equal(scoreboardDate('NBA','2026-12-27T01:00:00Z'),'20261226');
 assert.equal(scoreboardDate('NFL','2026-12-28T01:20:00Z'),'20261227');
 assert.equal(scoreboardDate('NBA','2026-05-01T04:15:00Z'),'20260501');
 assert.equal(scoreboardDate('ATP','2026-12-27T01:00:00Z'),'20261227');
});
