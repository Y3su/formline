import test from 'node:test';
import assert from 'node:assert/strict';
import {minute,formline,nextCheck,priceSummary,refreshResults,refreshSoccer,retryAfter} from '../scripts/refresh-service.mjs';
import {collectPrices} from '../scripts/update-top-prices.mjs';

test('only private Formline receives service headers and redirects are rejected',async()=>{
 const requests=[];
 const api=formline('test-value',async(url,init)=>{
  requests.push({url,...init});
  return Response.json({targets:[]});
 });
 await api.prices();
 await api.prices([{id:'1'}]);
 await api.monitor('POST');
 await api.monitor();
 assert.deepEqual(requests.map(req=>req.method),['GET','POST','POST','GET']);
 for(const [i,req] of requests.entries()){
  assert.equal(req.url,'https://formline-match-lab.yukiiithegreat.chatgpt.site/api/'+(i<2?'top-prices':'lineup-monitor'));
  assert.equal(req.headers['X-Formline-Job'],i<2?'ph-prices':'pregame');
  assert.equal(req.headers['OAI-Sites-Authorization'],'Bearer test-value');
  assert.equal(req.redirect,'error');
  assert.ok(!('Origin' in req.headers));
  if(i!==1)assert.equal(req.body,undefined);
 }
});
test('empty Top 10 never launches a browser or posts an observation',async()=>{
 let reads=0;
 const result=await collectPrices(async items=>{assert.equal(items,undefined);reads++;return {targets:[]}});
 assert.equal(reads,1);
 assert.equal(result.checked,0);
 await assert.rejects(collectPrices(async()=>({})),/Invalid targets/);
});
test('readback requires both prices and original observation time, and counts unavailable separately',()=>{
 const items=['a','b','c','d','e'].map(id=>({id,at:'2026-12-13T14:00:00Z',status:'observed',yes:6,no:1.1}));
 items.push({id:'f',status:'unavailable',at:items[0].at});
 const targets=items.map(i=>({id:i.id,last:{...i}}));
 targets[1].last.at='2026-12-13T13:00:00Z';
 targets[2].last.yes=7;
 targets[3].last.no=1.15;
 const stats=priceSummary(items,{saved:['a','b','c','d','f']},{targets});
 assert.equal(stats.priced,1);
 assert.equal(stats.verified,2);
 assert.deepEqual(stats.counts,{observed:1,unavailable:1});
});
test('lineups and prediction batches run sequentially through final persisted readback',async()=>{
 const finished={completedAt:'2026-12-13T14:00:00Z',more:false,checked:54,verified:50,gaps:['a','b','c','d']};
 const steps=[{more:true},{more:true,pickGroups:1},{...finished,pickGroups:2},finished];
 const actions=[];
 const result=await refreshSoccer(async(method='GET')=>{actions.push(method);return steps.shift()});
 assert.deepEqual(actions,['POST','POST','POST','GET']);
 assert.equal(result.batches,2);
 assert.equal(result.verified,50);
 await assert.rejects(refreshSoccer(async method=>method?finished:{...finished,completedAt:null}),/Unverified/);
 let calls=0;
 await assert.rejects(refreshSoccer(async()=>{calls++;return {more:true}}),/200/);
 assert.equal(calls,200);
});
test('backoff honors Retry-After, limits retries and skips missed intervals',async()=>{
 const now=Date.parse('2026-12-13T14:00:00Z');
 assert.equal(retryAfter('1200',now),now+20*minute);
 assert.equal(retryAfter('Sun, 13 Dec 2026 14:20:00 GMT',now),now+20*minute);
 const api=formline('test',async()=>new Response('',{status:429,headers:{'Retry-After':'1200'}}));
 const before=Date.now();
 await assert.rejects(api.monitor(),e=>e.status===429&&e.retryAt>=before+20*minute);
 assert.equal(nextCheck(now,now+minute,5*minute,0),now+5*minute);
 assert.equal(nextCheck(now,now+15*minute,5*minute,0),now+16*minute);
 assert.equal(nextCheck(now,now,5*minute,2,now+20*minute),now+20*minute);
 assert.equal(nextCheck(now,now,5*minute,10),now+60*minute);
});

test('closed-browser results drain batches and verify the saved heartbeat',async()=>{
 const steps=[{pending:[3]},{more:true,checked:5},{more:false,checked:1},{last:'saved'},{last:'saved'}];
 const run=await refreshResults(async()=>steps.shift());
 assert.equal(run.checked,6);
 await assert.rejects(refreshResults(async path=>path?{last:'new'}:{pending:[],last:'old'}),/readback/);
});
