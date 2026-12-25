import test from 'node:test';
import assert from 'node:assert/strict';
import {matchReport} from '../dist/live/soccer-sheets.mjs';
import {plan,observe,xiResponse,xiKey,reportFor} from '../dist/live/xi-trial.mjs';
import {validXI,compareXI,reliability,estimateXI} from '../dist/core/xi-trial.mjs';
import {xiPanel} from '../dist/xi-ui.mjs';
const now=Date.now(),iso=x=>new Date(x).toISOString(),at=iso(now-1000),start=iso(now+3600000);
const names=['a','b'].map(s=>Array.from({length:11},(_,i)=>s+i));
const v={at,early:{yes:.1}},g={id:'abc',code:'eng.1',start,home:'Home',away:'Away',teams:['1','2'],history:[v]};
const url='https://www.fotmob.com/match/123';
const roles=names.map(()=>['keeper','defence','defence','defence','defence','other','other','other','attack','attack','attack']);
const x={kind:'predicted',source:'FotMob',at,url,names,roles};
test('FotMob predicted XIs are opt-in only, no previous XI, wrong game or partial sheet',()=>{
 const m={id:'123',home:{id:1},away:{id:2},status:{utcTime:start,started:false}};
 const l={lineupType:'predicted',matchId:m.id};
 const p={header:m,general:{leagueId:47,matchId:m.id,homeTeam:m.home,awayTeam:m.away},content:{lineup:l}};
 for(let i=0;i<2;i++)l[i?'awayTeam':'homeTeam']={id:i+1,starters:names[i].map(name=>({name,id:name}))};
 const read=trial=>matchReport(p,m,g.code,url,at,trial);
 assert.equal(read(),null);assert.equal(read(true).kind,'predicted');
 l.lineupType='lastStarting11';assert.equal(read(true),null);
 l.lineupType='standard';assert.equal(read(true).kind,'reported');
 l.lineupType='confirmed';assert.equal(read(true).kind,'confirmed');
 p.general.leagueId=44;assert.throws(()=>read(true));p.general.leagueId=47;
 l.homeTeam.starters.pop();assert.throws(()=>read(true));
});
test('kickoff guard, lead time and previous results',()=>{
 assert.ok(validXI(x,start,now));assert.ok(!validXI(x,start,Date.parse(start)));
 assert.ok(!validXI({...x,at:start},start,now));
 assert.equal(plan([g],{checks:{}},now).length,1);
 assert.equal(plan([g],{checks:{abc:{at}}},now).length,0);
 assert.equal(plan([{...g,result:{}}],{checks:{}},now).length,0);
});
test('early pressure, pair starts and role history use prior observations only',()=>{
 const rows=Array.from({length:32},(_,i)=>({h:'1',a:'2',start:iso(now-(i+1)*86400000),seen:at,
  stats:names.map(n=>({xi:i%2?n:n.with(10,'sub'),shots:1,box:0,corners:0,shooters:[n[9]],shape:'4-3-3'}))}));
 const a=estimateXI(g,v,x,rows,now),b=estimateXI(g,v,{...x,kind:'confirmed'},rows,now);
 assert.equal(a.groups[0].keeperChanged,false);assert.ok(a.groups[1].front.shared<1);
 assert.ok(Math.abs((b.q-b.p)-2*(a.q-a.p))<1e-8);
 assert.equal(estimateXI(g,v,x,rows.map(r=>({...r,seen:start})),now),null);
});
test('first projection frozen, official matching, top subset and conflicting reports',()=>{
 const r={start,y:1};
 observe(r,g,v,x,[],now);
 observe(r,g,v,{...x,names:[names[0].with(1,'replacement'),names[1]]},[],now+100);
 assert.deepEqual(r.predicted.names,names);
 observe(r,g,v,{...x,kind:'confirmed',source:'league'},[],now+200);
 assert.equal(reliability([r])[0].matched,22);assert.equal(reliability([r])[0].independent,1);
 r.confirmed.estimate={p:.91,q:.92};
 assert.equal(compareXI([r],'confirmed').n,1);assert.equal(compareXI([r],'confirmed',true).n,0);
 r.conflict=true;assert.equal(compareXI([r],'confirmed').n,0);assert.equal(reliability([r]).length,0);
});
test('only isolated key writable, no unauthenticated request, failure keeps evidence',async()=>{
 let state;
 const bucket={get:async k=>k===xiKey&&state?{etag:'a',json:()=>JSON.parse(state)}:null,put:async(k,data)=>{assert.equal(k,xiKey);state=data;return true}};
 const groups=[{games:[g]}],before=JSON.stringify(groups);
 const req=(body,auth=true)=>xiResponse(new Request('https://example.org/api/picks?xiTrial=save',{method:'POST',
  headers:auth?{'X-Formline-Job':'shot-relay'}:{},body:JSON.stringify([{id:g.id,...body}])}),bucket,async()=>({groups,ranking:{}}),'lab');
 assert.equal((await req({},false)).status,403);
 assert.equal((await req({report:x})).status,200);
 assert.equal((await req({failed:true})).status,200);
 const report=reportFor(JSON.parse(state),now+1000);
 assert.equal(report.counts.predicted,1);assert.equal(report.failed,1);assert.match(xiPanel(report),/Latest check failed/);
 assert.equal(JSON.stringify(groups),before);
});
