import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluate,compareGame,confirmedSheet} from '../dist/core/women-trial.mjs';
import {womenResponse} from '../dist/live/women-study.mjs';
import {germanReport,divisionView,checkWSL} from '../dist/live/women-divisions.mjs';
import {runStudy} from '../scripts/women-study.mjs';
import {trialView} from '../dist/women-ui.mjs';
import seed from '../dist/data/women-study.json' with {type:'json'};
import {extraHistory} from '../dist/live/extra-clocks.mjs';
const id='eng.w.1',style=seed.styles[id],games=extraHistory(id);
const t=new Date().toISOString(),start=new Date(Date.now()+3600000).toISOString();
const teams=[style[0].h,style[0].a];
const game={code:id,id:'fixture',provider:'123',league:'ph-soccer-316897',home:'Home',away:'Away',teams,start,
 history:[{at:t,early:{yes:.13,average:.11}}]};
const series=[{at:t,status:'confirmed',players:style[0].stats.map((x,i)=>({side:i?'away':'home',names:x.xi,confirmed:true,observedAt:t,source:{url:'https://www.espn.com/'}}))}];
test('both XI must be unique, observed pregame, and linked to prior matches',()=>{
 const kickoff='2026-12-22T20:00Z',at='2026-12-21T20:00Z';
 const copy=structuredClone(series);
 for(const x of copy[0].players)x.observedAt=at;
 copy[0].at=at;
 const r=compareGame({...game,start:kickoff,history:[{...game.history[0],at}]},games,style,copy,at);
 assert.ok(r.confirmed>0&&r.confirmed<1);
 assert.equal(r.current,.13);
 assert.equal(compareGame(game,games,style,series,start),undefined);
 copy[0].players[1].observedAt=kickoff;
 assert.equal(confirmedSheet(copy,kickoff,at),null);
 copy[0].players[1].observedAt=at;copy[0].players[0].names[1]=copy[0].players[0].names[0];
 assert.equal(confirmedSheet(copy,kickoff,at),null);
});
test('one matched revision per game, league gates and no promotion on small samples or ties',()=>{
 const v={at:'2026-01-01',average:.25,current:.24,team:.23,pace:.21,tactics:.20,previous:.19,confirmed:.10};
 const rows=Array.from({length:200},(_,i)=>({early:false,start:new Date(Date.UTC(2026,1,i+1)).toISOString(),versions:[v,v]}));
 assert.equal(evaluate(rows.slice(1)).ready,false);
 assert.equal(evaluate(rows).selected,'confirmed');
 assert.equal(evaluate(rows.map(r=>({...r,versions:[{...v,current:.10}]}))).ready,false);
 assert.equal(evaluate(rows.map(r=>({...r,early:undefined}))).n,0);
 assert.equal(evaluate(rows.map(r=>({...r,start:'2026-02-01'}))).ready,false);
});
test('study only writes its own namespace, preserves published probabilities and ignores browser writes',async()=>{
 const doc=JSON.stringify({groups:[{code:id,games:[game],checked:t}]});
 const store=new Map([['soccer-picks/v1/'+id,doc]]);
 const bucket={get:async k=>store.has(k)?{etag:'x',json:async()=>JSON.parse(store.get(k))}:null,put:async(k,d)=>{assert.ok(k.startsWith('women-comparison/'));store.set(k,d);return true}};
 const url='https://example.org/api/picks?women='+id;
 const post=()=>womenResponse(new Request(url,{method:'POST',headers:{'X-Formline-Job':'women-study'}}),bucket);
 assert.equal((await womenResponse(new Request(url,{method:'POST'}),bucket)).status,403);
 assert.equal((await (await post()).json()).verified,true);
 await post();
 const data=await(await womenResponse(new Request(url),bucket)).json();
 assert.equal(data.matches.length,1);
 assert.equal(data.matches[0].current,.13);
 assert.equal(JSON.parse(store.get('women-comparison/v1/'+id)).records.fixture.versions.length,1);
 assert.equal(store.get('soccer-picks/v1/'+id),doc);
 assert.match(trialView(data,true),/excluded from Top 10/);
});
test('whole minutes stay in the division audit and mismatched reports fail closed',()=>{
 const d=divisionView({}, {},Date.parse('2026-12-16T15:00Z'));
 assert.equal(d.n,180);assert.equal(d.no,163);assert.equal(d.games.length,6);
 assert.equal(checkWSL({general:{leagueId:1},header:{}},{}),undefined);
 const h='<div class="m-MatchDetails-history-item"><div class="m-MatchDetails-history-minute">5\'</div> icon-goal--goal 0:1&nbsp;';
 assert.deepEqual(germanReport(h+h,'0:1'),[5]);
 assert.equal(germanReport(h,'0:2'),undefined);
});
test('GitHub trial runner only sends credentials to the private Site and requires readback',async()=>{
 const requests=[];
 await runStudy('test',async (url,o)=>{
  requests.push(url);
  assert.equal(o.redirect,'error');assert.equal(o.headers['X-Formline-Job'],'women-study');
  assert.equal(new URL(url).hostname,'formline-match-lab.yukiiithegreat.chatgpt.site');
  return Response.json({verified:true,at:t});
 });
 assert.equal(new Set(requests).size,11);
 await assert.rejects(runStudy('test',async()=>Response.json({verified:false})));
});
