import test from 'node:test';
import assert from 'node:assert/strict';
import {adjust,freezeTrial,summarize,outcome} from '../dist/core/history-trial.mjs';
import {trialResponse,historyTrialKey} from '../dist/live/history-trial.mjs';
const at='2026-12-21T16:01:00Z',start='2026-12-21T18:00:00Z',now=Date.parse(at);
const field=Array.from({length:11},(_,i)=>({id:String(i),p:.91-i*.001,teams:[String(i),'99'],code:'eng.1',provider:'100'+i,at,versionAt:at,start,rank:i+1}));
const top=field.slice(0,10);
const row=['42',2026,'2026-12-15T12:00:00Z','9','23',[['9',100]],'competition','',at,false];
const sources={'eng.1':{rows:[row]}};
test('uses only available, precise incremental history once',()=>{
 const g=field[9],a=adjust(g,{rows:[row,row,row.with(0,'43')]});
 assert.equal(a.n,1);assert.ok(a.q<g.p&&a.q>=g.p-.03);
 for(const r of [row.with(9,true),row.with(8,start),row.with(2,at),row.with(5,null),row.with(5,[['9',300]])])
  assert.equal(adjust(g,{rows:[r]}).q,g.p);
 assert.equal(adjust(g,{rows:[row],primary:[row]}).n,0);
 assert.equal(adjust(field[1],sources['eng.1']).n,0);
});
test('no reconstructed, mismatched or late entrant',()=>{
 for(const original of [top.with(0,{...top[0],reconstructed:true}),top.slice(1),top.toReversed()])
  assert.equal(freezeTrial(field,original,sources,now),undefined);
 assert.equal(freezeTrial(field,top,sources,Date.parse(start)),undefined);
});
test('paired grading requires both lists and compares identical picks for Brier',()=>{
 const frozen=freezeTrial(field,top,sources,now);
 const results=Object.fromEntries(top.map(g=>[g.id,Number(g.id!=='9')]));
 assert.equal(summarize({a:frozen},results).pending,1);
 results['10']=1;
 const r=summarize({a:frozen,b:frozen.slice(0,3)},results);
 assert.equal(r.short,1);assert.equal(r.swaps,1);assert.equal(r.hits,9);assert.equal(r.alternative,10);
 assert.ok(r.trialBrier<r.brier);assert.equal(r.status,'Collecting evidence');assert.equal(field[9].q,undefined);
});
test('settlement rejects invalid clock and future results',()=>{
 const result={at:start,status:'Final',clock:true,early:false};
 const grade=r=>outcome({start:at,result:{...result,...r}},Date.parse(start));
 assert.equal(grade({}),1);
 for(const r of [{clock:false},{seconds:290},{status:'Void'},{at:'2027-01-01'}])assert.equal(grade(r),undefined);
});
test('trial is private and only writes a separate immutable lock',async()=>{
 let saved;
 const bucket={get:async()=>saved&&{json:()=>JSON.parse(saved),etag:'a'},put:async(k,v)=>{assert.equal(k,historyTrialKey);saved=v;return true}};
 const post=(headers,revision=null)=>trialResponse(new Request('https://test/api/picks?historyTrial=save',{method:'POST',headers,
  body:JSON.stringify({revision,field:[{start:new Date(Date.now()+1000).toISOString(),at:new Date().toISOString(),q:.8,p:.8}],results:{},report:{}})}),bucket);
 assert.equal((await post({})).status,403);
 const headers={'X-Formline-Job':'shot-relay'};
 assert.equal((await post({...headers,Origin:'https://test'})).status,403);
 assert.equal((await post(headers)).status,200);
 assert.equal((await post(headers,'a')).status,409);
});
