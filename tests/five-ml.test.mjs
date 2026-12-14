import test from 'node:test';
import assert from 'node:assert/strict';
import {freeze,attachDaily,auditRows} from '../dist/core/daily-five.mjs';
import {features,forecastML,gate,names,policy,schema,predict} from '../dist/core/five-ml.mjs';
import {fit,scores,replay} from '../scripts/fit-five.mjs';
import {training,modelKey,promote} from '../dist/live/training.mjs';

const at='2026-12-13T16:01:00.000Z',start='2026-12-14T04:00:00.000Z';
const club={n:20,scoredFirst:1,concededFirst:2};
const early={yes:.08,average:.10,clubs:[club,club]};
const g=i=>({id:String(i),code:'eng.1',provider:String(i),start,history:[{at,early:{...early,yes:.08+i*.001}}]});
const rows=Array.from({length:360},(_,i)=>{
 const t=Date.parse(at)-86400000*(360-i);
 return {x:features(early),y:Number(i%10!==0),at:new Date(t).toISOString(),available:t+21600000};
});
const model=fit(rows);
test('daily members do not refill after kickoff or change when forecasts move',()=>{
 const games=Array.from({length:14},(_,i)=>g(i));
 const entries=freeze(games,at);
 assert.equal(entries.length,10);
 games[0].result={status:'Final'};
 games[12].history.push({at:'2026-12-13T17:00:00.000Z',early:{...early,yes:.01}});
 attachDaily(games,{_daily:{'2026-12-14':entries}},Date.parse(start));
 assert.equal(games[0].fixed.rank,1);
 assert.equal(games[12].fixed,undefined);
 assert.ok(games[12].dayLocked);
 assert.equal(games[9].fixed.rank,10);
});
test('legacy reconstruction uses one cutoff, never a later replacement',()=>{
 const games=[g(1),g(2)];
 attachDaily(games,{1:[{at,positions:{'five//no':1}}],2:[{at:'2026-12-14T03:00:00.000Z',positions:{'five//no':1}}]},Date.parse(start)+86400000);
 assert.ok(games[0].fixed.reconstructed);
 assert.equal(games[1].fixed,undefined);
});
test('outcomes require confirmed clock, pregame estimate and available result',()=>{
 const game=g(1),end=Date.parse(start)+7200000;
 game.result={at:new Date(end).toISOString(),status:'Final',early:false,clock:true};
 assert.equal(auditRows([game],end-1).length,0);
 assert.equal(auditRows([game],end)[0].y,1);
 game.result.clock=false;
 assert.deepEqual(auditRows([game],end),[]);
 game.result.clock=true;game.history[0].at=start;
 assert.deepEqual(auditRows([game],end),[]);
});
test('shadow estimates are prospective, finite and preserve original probability',()=>{
 const v=g(0).history[0],pack={schema,fit:model,savedAt:start};
 assert.equal(forecastML(v,pack),v);
 const out=forecastML(v,{...pack,savedAt:at});
 assert.equal(out.early.yes,v.early.yes);
 assert.ok(names.every(k=>out.ml.estimates[k]>0&&out.ml.estimates[k]<1));
 assert.equal(policy(null,.99),'Excluded');
 assert.equal(policy(features(early),.89),'Watchlist');
 assert.equal(out.ml.tier,'Qualified');
 assert.equal(replay(rows).boost.n,240);
});
test('gate needs dates, clear paired improvement and a locked comparison too',()=>{
 const samples=rows.map((r,i)=>({...r,day:String(i%36),original:.7,current:.7,league:.7,boost:.90,run:at}));
 assert.equal(gate(samples.slice(0,199),'boost'),false);
 assert.equal(gate(samples.map(r=>({...r,day:'one'})),'boost'),false);
 assert.equal(gate(samples,'boost'),true);
 assert.equal(gate(samples.map(r=>({...r,current:r.boost})),'boost'),false);
 assert.equal(promote(null,model,[],samples,start).active,null);
});
test('private training refuses browser writes, damaged fits and stale retries',async()=>{
 const data=new Map(),bucket={get:async k=>data.has(k)?{etag:'one',json:async()=>JSON.parse(data.get(k))}:null,put:async(k,v)=>data.set(k,v)};
 const sample={...rows[0],league:.9,current:.9,original:.9,...predict(model,rows[0].x)};
 const report={n:360,live:0,pressure:0,xi:0,replay:scores([sample]),locked:{},forward:{}};
 const post=(fit,headers={})=>training(new Request('https://example.org/api/picks',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify({schema,fit,cutoff:at,report})}),bucket,[],{});
 const saved=Date.now;
 try{
  Date.now=()=>Date.parse(at);
  assert.equal((await post(model,{Origin:'https://example.org'})).status,403);
  assert.equal((await post(model)).status,200);
  const prev=data.get(modelKey);
  assert.equal((await post({...model,weights:[1]})).status,400);
  assert.equal((await post(model)).status,409);
  assert.equal(data.get(modelKey),prev);
 }finally{Date.now=saved}
});
