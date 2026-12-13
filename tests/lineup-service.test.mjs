import test from 'node:test';
import assert from 'node:assert/strict';
import {sweep,monitorResponse,savedGame,checkGame} from '../dist/live/lineup-service.mjs';
import {matchReport} from '../dist/live/soccer-sheets.mjs';
import {watchProvider} from '../dist/live/lineup-watch.mjs';
import {competitionProfiles} from '../dist/catalog/models.mjs';

const kick=Date.parse('2026-12-14T20:00Z');
const event={league:'ph-soccer-127733',sport:'soccer',providerFeed:'soccer/esp.1',providerId:'123456',
 id:'ph-soccer-127733|schedule-esp.1-123456',home:{id:'1068',name:'Atlético Madrid'},away:{id:'94',name:'Valencia'},
 start:new Date(kick).toISOString(),openingSeason:2026,openingPhase:'league'};
const m={id:'5868161',home:{id:'9906'},away:{id:'10267'},status:{utcTime:event.start}};
const team=(id,n)=>({id,starters:Array.from({length:11},(_,i)=>({name:'Player '+(n+i),id:n+i}))});
const p={general:{leagueId:87,matchId:m.id,homeTeam:m.home,awayTeam:m.away},header:{status:{...m.status,started:false}},
 content:{lineup:{lineupType:'standard',matchId:m.id,homeTeam:team(m.home.id,1),awayTeam:team(m.away.id,20)}}};
function store(){
 const map=new Map();let n=0;
 return {get:async k=>map.get(k),put:async(k,v,opts)=>{
  if(opts.onlyIf.etagMatches!==map.get(k)?.etag)return null;
  const record={etag:String(++n),json:async()=>JSON.parse(v)};
  map.set(k,record);return record;
 }};
}
test('FotMob accepts ordered match-specific elevens, excluding predictions, previous starters and post-kickoff editions',()=>{
 const read=q=>matchReport(q,m,'esp.1','https://www.fotmob.com/match/'+m.id,new Date(kick-60000).toISOString());
 const actual=read(p);
 assert.equal(actual.names.flat().length,22);
 assert.equal(actual.confirmed,false);
 for(const kind of ['predicted','lastStarting11']){
  const x=structuredClone(p);x.content.lineup.lineupType=kind;
  assert.equal(read(x),null);
 }
 const bad=structuredClone(p);bad.content.lineup.homeTeam.starters[0].id=20;
 assert.throws(()=>read(bad));
 assert.throws(()=>read({...p,general:{...p.general,leagueId:54}}));
 assert.throws(()=>read({...p,header:{status:{...m.status,started:true}}}));
 assert.throws(()=>matchReport(p,m,'esp.1','',event.start));
 assert.equal(watchProvider(event).name,'FotMob');
});
test('scheduled checks work without a browser and persist changed XIs without duplicate revisions',async()=>{
 const bucket=store();let now=kick-85*60000;
 const clock=()=>now;
 const noNews=async()=>({status:'pending',updates:[]});
 const load=async()=>({key:[event.league,event.providerId,event.home.id,event.away.id,kick].join('|'),
  status:'published',report:matchReport(p,m,'esp.1','https://www.fotmob.com/match/'+m.id,new Date(now).toISOString())});
 const run=()=>checkGame(event,bucket,clock,load,noNews);
 assert.equal(await run(),'reported');
 assert.equal(await run(),'recent');
 now+=10*60000;await run();
 let data=await savedGame(event,bucket);
 assert.equal(data.series.length,1);
 assert.equal(data.series[0].players.length,2);
 assert.equal(data.series[0].players[0].names.length,11);
 const before=data.checkedAt;
 now+=10*60000;
 await checkGame(event,bucket,clock,async()=>{throw Error('outage')},noNews);
 data=await savedGame(event,bucket);
 assert.ok(data.checkedAt>before);
 assert.equal(data.series.length,1);
 assert.equal(data.sources.supplement,'failed');
 assert.equal(await savedGame({...event,start:new Date(kick+120000).toISOString()},bucket),null);
 now+=10*60000;
 await checkGame(event,bucket,clock,async()=>{
  const next=await load();
  next.report.names[0][1]='Substitute';next.report.confirmed=true;
  return next;
 },noNews);
 assert.equal((await savedGame(event,bucket)).series.length,2);
 now=kick;assert.equal(await run(),'outside');
});
test('a sweep visits every soccer profile, resumes in batches and retains the last schedule on failure',async()=>{
 const bucket=store();let now=kick-80*60000,checks=0;
 const clock=()=>now;
 const scan=async s=>s.id==='esp.1'?[event]:[];
 const check=async()=>{checks++;return 'pending'};
 let state;
 for(let i=0;i<80;i++){
  state=await sweep(bucket,clock,scan,check);
  if(!state.more)break;
 }
 assert.equal(state.checked,competitionProfiles.filter(x=>x.sport==='soccer').length);
 assert.ok(state.completedAt);
 assert.equal(state.results.pending,1);
 assert.equal(checks,1);
 await sweep(bucket,clock,scan,check);
 assert.equal(checks,1);
 now+=61*60000;
 for(let i=0;i<80;i++){
  state=await sweep(bucket,clock,async()=>{throw Error('Unavailable')},check);
  if(!state.more)break;
 }
 assert.equal(state.fixtures,1);
 assert.ok(state.gaps.includes('esp.1'));
 assert.equal(checks,2);
 const url='https://example.org/api/lineup-monitor';
 assert.equal((await monitorResponse(new Request(url,{method:'POST'}),bucket)).status,403);
 assert.equal((await monitorResponse(new Request(url,{method:'POST',headers:{Origin:'https://example.org','X-Formline-Job':'pregame'}}),bucket)).status,403);
 const status=await (await monitorResponse(new Request(url),bucket)).json();
 assert.equal(status.completedAt,state.completedAt);
});
