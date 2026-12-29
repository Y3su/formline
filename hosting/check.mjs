import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPair,SignJWT} from 'jose';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {authorize} from './auth.mjs';
import {bucket} from './storage.mjs';
const origin='https://formline.example.com',env={APP_ORIGIN:origin,OWNER_EMAIL:'owner@example.com',GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',SESSION_KEY:crypto.randomUUID()+crypto.randomUUID(),JOB_KEY:crypto.randomUUID()+crypto.randomUUID()};
const req=(path,headers={},options={})=>new Request(origin+path,{headers,...options});
test('default-deny assets, origin, jobs and API',async()=>{
 for(const path of ['/api/picks','/index.html','/data/replay.json','/app.mjs'])assert.equal((await authorize(req(path),env)).status,401);
 assert.equal((await authorize(req('/'),{})).status,503);
 const headers={'X-Formline-Job':'results',Authorization:'Bearer '+env.JOB_KEY};
 const news={...headers,'X-Formline-Job':'news-archive'};
 for(const path of ['/api/schedule/ATP','/api/context/NBA/123'])assert.equal(await authorize(req(path,news),env),null);
 for(const path of ['/api/context/NBA/123?recheck=1','/api/device-copy','/api/picks','/api/context/foo/123'])assert.equal((await authorize(req(path,news),env)).status,403);
 assert.equal((await authorize(req('/api/schedule/NFL',news,{method:'POST'}),env)).status,403);
 const preview={...headers,'X-Formline-Job':'previews'};
 assert.equal(await authorize(req('/api/picks',preview),env),null);
 for(const path of ['/api/device-copy','/api/picks?batch=0','/index.html'])
  assert.equal((await authorize(req(path,preview),env)).status,403);
 assert.equal((await authorize(req('/api/picks',preview,{method:'POST'}),env)).status,403);
 assert.equal((await authorize(req('/api/picks',{'X-Formline-Job':'previews'}),env)).status,403);
 assert.equal(await authorize(req('/api/picks',headers),env),null);
 assert.equal((await authorize(req('/api/picks',{...headers,Origin:origin}),env)).status,403);
 assert.equal((await authorize(req('/',headers),env)).status,403);
 assert.equal((await authorize(req('/api/picks',{'X-Formline-Job':'results'}),env)).status,403);
});
test('only a verified Google owner with correct audience and nonce can start a session',async()=>{
 const {publicKey,privateKey}=await generateKeyPair('RS256');
 const start=await authorize(req('/'),env);
 const first=start.headers.get('set-cookie').split(';')[0];
 const second=(await authorize(req('/'),env)).headers.get('set-cookie').split(';')[0];
 assert.notEqual(first.split('=')[0],second.split('=')[0]);
 const cookie=first+'; '+second;
 const nonce=first.split('=')[1];
 async function login(opts={}){
  const credential=await new SignJWT({nonce,email:env.OWNER_EMAIL,email_verified:true,sub:'123',iss:'https://accounts.google.com',aud:env.GOOGLE_CLIENT_ID,...opts}).setProtectedHeader({alg:'RS256'}).setIssuedAt().setExpirationTime('2m').sign(privateKey);
  return authorize(req('/auth/google',{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},{method:'POST',body:JSON.stringify({credential})}),env,publicKey);
 }
 for(const opts of [{email:'other@example.com'},{email_verified:false},{nonce:'wrong'},{aud:'wrong'},{iss:'wrong'}])assert.equal((await login(opts)).status,403);
 const response=await login();assert.equal(response.status,204);
 const Cookie=response.headers.get('set-cookie').split(';')[0];
 assert.equal(await authorize(req('/api/picks',{Cookie}),env),null);
 assert.equal((await authorize(req('/api/picks',{Cookie,Origin:'https://example.org'},{method:'POST'}),env)).status,403);
 assert.equal((await authorize(req('/api/picks',{Cookie:Cookie+'a'}),env)).status,401);
});
test('storage handles stale writers, pagination and compressed chunks',async()=>{
 const db=new DatabaseSync(':memory:');db.exec(readFileSync(new URL('schema.sql',import.meta.url),'utf8'));
 const store=bucket({prepare:q=>({bind:(...a)=>({all:()=>({results:db.prepare(q).all(...a)}),run:()=>({meta:db.prepare(q).run(...a)})})}),batch:b=>b.map(x=>x.run())});
 const body=JSON.stringify({label:'São Paulo',value:(await import('node:crypto')).randomBytes(850000).toString('base64')});
 const r=await store.put('a/1',body);
 assert.equal((await store.get('a/1')).etag,r.etag);
 assert.equal(await store.put('a/1','{}',{onlyIf:{etagDoesNotMatch:'*'}}),null);
 assert.equal(await store.put('a/1','{}',{onlyIf:{etagMatches:'old'}}),null);
 assert.equal(await (await store.get('a/1')).text(),body);
 await store.put('a/1','{}',{onlyIf:{etagMatches:r.etag}});await store.put('a/2','[]');
 assert.deepEqual(await (await store.get('a/1')).json(),{});
 assert.equal((await store.list({prefix:'a/',limit:1})).truncated,true);
 assert.equal((await store.list({prefix:'a/',cursor:'a/1'})).objects[0].key,'a/2');
});
import {rescueResults} from './results.mjs';
test('delayed Actions are recovered only after all batches and verified readback',async()=>{
 const now=Date.now(),last=new Date(now).toISOString(),calls=[];
 let replies=[];
 const service={async fetch(r){
   assert.equal(await authorize(r,env),null);
   calls.push(r.method+new URL(r.url).search);
   return Response.json(replies.shift());
 }};
 replies=[{last}];
 assert.equal(await rescueResults(service,env,now),'recent');
 assert.deepEqual(calls,['GET']);
 replies=[{last:new Date(now-1200000).toISOString(),pending:[2]},{more:true},{more:false},{last},{last,reviewAt:last,trialAt:last}];
 assert.equal(await rescueResults(service,env,now),'updated');
 assert.deepEqual(calls.slice(1),['GET','POST?batch=2','POST?batch=2','POST?complete=1','GET']);
 replies=[{pending:[]},{last},{}];
 await assert.rejects(rescueResults(service,env,now),/Unverified/);
 replies=[{pending:[1]},{}];
 await assert.rejects(rescueResults(service,env,now),/Invalid batch/);
 assert.equal(calls.at(-1),'POST?batch=1');
});

import {endpoint,recoverLineups,recoverPrices,inspect} from './pregame.mjs';
import catalog from '../dist/data/competitions.json' with {type:'json'};
test('pregame fallback uses scoped jobs, skips fresh runs and verifies resumed sweeps',async()=>{
 const now=Date.now(),completedAt=new Date(now).toISOString();
 const service={async fetch(r){assert.equal(await authorize(r,env),null);return Response.json({})}};
 await endpoint(service,env)(true);
 await endpoint(service,env,true)([]);
 assert.equal(await recoverLineups(async()=>({completedAt,fixtures:1}),now),'recent');
 assert.equal(await recoverLineups(async()=>({more:true,startedAt:completedAt}),now),'recent');
 const steps=[{}, {more:true},{more:false,completedAt},{more:false,completedAt,verified:5}];
 assert.equal((await recoverLineups(async()=>steps.shift(),now)).verified,5);
 await assert.rejects(recoverLineups(async post=>post?{more:false,completedAt}:{}),/Unverified/);
});
test('price recovery honors redirect and provider backoff without inventing a quote',async()=>{
 const league=catalog.competitions.find(c=>c.sport==='soccer').url;
 for(const code of [302,429]){
  let state,checks=0;
  const g={id:'game',start:new Date(Date.now()+3600000).toISOString(),league};
  const call=async items=>{
   if(!items)return {targets:[g]};
   g.last=items[0];return {saved:['game']};
  };
  const store={get:()=>state&&{json:()=>state},put:(_,v)=>{state=JSON.parse(v)}};
  const run=()=>recoverPrices(call,store,()=>assert.fail(),async()=>{
   checks++;return new Response(null,{status:code,headers:{Location:'https://example.org/','Retry-After':'1800'}});
  });
  await run();
  assert.equal(g.last.status,code===302?'redirect':'rate limited');
  assert.equal(g.last.no,undefined);
  assert.equal(await run(),'backoff');
  assert.equal(checks,1);
 }
});
test('only matching active Philippine five-minute markets yield odds',()=>{
 const g={url:'https://1xbet-ph-mobi.com/en/line/football/1-test/9-a-b',home:'Alpha',away:'Beta',start:'2026-12-26T12:00:00Z'};
 const item={source:g.url,h:'Alpha Beta 2026/12/26 20:00',count:2,text:'1xBet Philippines\nFirst To Happen\nTo Happen In First 5 Minutes\nGoal - Yes\n7.1\nGoal - No\n1.09'};
 assert.equal(inspect(g,item).no,1.09);
 const moved={...item,source:g.url.replace('/9-a-b','/77-a-b')};
 assert.equal(inspect(g,moved).source,moved.source);
 for(const source of [g.url.replace('9-a-b','77-b-a'),g.url.replace('1-test','2-test'),g.url.replace('1xbet-ph-mobi.com','example.org')])
  assert.equal(inspect(g,{...item,source}).status,'redirect');
 assert.equal(inspect(g,{...item,disabled:true}).status,'suspended');
 assert.equal(inspect(g,{...item,h:'Another game'}).status,'ambiguous');
 assert.equal(inspect(g,{...item,count:1}).status,'no market');
});
test('resume a transient lineup HTTP failure without retrying a price write',async()=>{
 let count=0;
 const service={fetch:async()=>++count===1?new Response(null,{status:503}):Response.json({more:true})};
 assert.equal((await endpoint(service,env)(true)).more,true);
 count=0;
 await assert.rejects(endpoint(service,env,true)([]),/HTTP 503/);
 assert.equal(count,1);
});

import {core,soccer,mainCron,recoverResearch} from './research.mjs';
const boards=checked=>Object.fromEntries(['NBA','NFL','EPL','ATP','WTA'].map(k=>[k,{checked,upcoming:[]}]));
test('fresh research skips writes, except missing pregame observations even after grading',async()=>{
 const now=Date.now(),at=new Date(now-1000).toISOString(),start=new Date(now+600000).toISOString();
 const reports=boards(at),g={start,providerId:'1',home:{id:'a'},away:{id:'b'}};
 let reads=0;
 async function call(path,body){
  assert(!body);
  if(path==='picks?winnerTrial=report')return reports;
  if(path.startsWith('schedule/'))return {events:path==='schedule/EPL'?[g,{...g,start:at}]:[]};
  if(path==='context/EPL/1'){reads++;return {winnerSaved:true,event:g,checkedAt:at}}
  if(path.endsWith('=report'))return {at,checked:at};
  throw Error(path);
 }
 assert.equal((await core(call,now,at)).saved,1);
 reports.EPL.upcoming=[{provider:'1',start,teams:['a','b'],latest:{at}}];
 assert.equal((await core(call,now,at)).saved,0);
 assert.equal(reads,1);
});
test('overdue grades and lab recover independently and failed league is reported',async()=>{
 const now=Date.now(),checked=new Date(now-1000).toISOString();
 const jobs=[];
 const result=await core(async(path,body)=>{
  if(path==='picks?winnerTrial=report')return boards(null);
  if(path.startsWith('schedule/'))return {events:[]};
  if(!body)return {checked,at:checked};
  jobs.push(path);
  if(path.endsWith('NFL'))throw Error('offline');
  return {checked,at:checked,riskDays:2};
 },now,null);
 assert.equal(jobs.length,6);
 assert.deepEqual(result.missed,['NFL-grade']);
});
test('rotating partitions cover all soccer codes and skip fresh checks',async()=>{
 const codes=Array.from({length:64},(_,i)=>'league.'+i),seen=[];
 const now=Date.now(),checked=new Date(now-1000).toISOString();
 for(let i=0;i<4;i++){
  const r=await soccer(async(path,write)=>{
   if(path.endsWith('catalog'))return codes;
   if(!write)return {'league.0':{checked}};
   seen.push(path.split('=')[1]);return {checked,records:0};
  },now+i*300000);
  assert.equal(r.missed.length,0);
 }
 assert.deepEqual(new Set(seen),new Set(codes.slice(1)));
});
test('concurrent fallback yields before any provider call',async()=>{
 assert.equal(await recoverResearch(null,{}, {get:async()=>null,put:async()=>null},mainCron),'already running');
});

test('research loopback uses Worker redirect mode and refuses redirects',async()=>{
 const {client}=await import('./research.mjs');
 let mode;
 const call=client({async fetch(req){mode=req.redirect;return new Response(null,{status:302})}},env);
 await assert.rejects(call('picks?winnerTrial=report'),/HTTP 302/);
 assert.equal(mode,'manual');
});

test('an unfilled trial list gets an earlier fallback without duplicate fresh runs',async()=>{
 const now=Date.now(),at=new Date(now-500).toISOString();
 let runs=0;
 const call=async path=>{
  if(path==='picks?winnerTrial=report')return boards(at);
  if(path==='picks?lab=1'){runs++;return {at,riskDays:2}}
  return {events:[],at,checked:at};
 };
 const late=new Date(now-12*60000).toISOString();
 await core(call,now,late,false);
 await core(call,now,at,true);
 assert.equal(runs,0);
 await core(call,now,late,true);
 assert.equal(runs,1);
});
