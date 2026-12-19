import test from 'node:test';
import assert from 'node:assert/strict';
import {schedule} from '../dist/catalog/fotmob.mjs';
import {shotRow,identify,shotInput,recover} from '../dist/live/shot-recovery.mjs';
import {shotSignals,evaluate,signals} from '../dist/core/match-lab.mjs';
import {gradeLab} from '../dist/live/match-lab.mjs';
import aus from '../dist/data/aus-pressure.json' with {type:'json'};

const now=Date.parse('2026-12-20T01:00:00Z'),iso=h=>new Date(now+h*3600000).toISOString();
const status={utcTime:iso(-20),finished:true,reason:{short:'FT'},scoreStr:'0 - 0'};
test('Spanish membership replaces missing group labels only when unambiguous',()=>{
 const tables=[1,2].map(n=>({leagueName:'Group '+n,table:{all:Array.from({length:20},(_,i)=>({id:n*100+i}))}}));
 const allMatches=tables.flatMap(t=>t.table.all.map(({id},i,a)=>({status,id:String(id),home:{id:String(id)},away:{id:String(a[(i+1)%20].id)}})));
 allMatches.push({...allMatches[0],id:'345',group:'2'},{...allMatches[0],id:'567',away:{id:'201'}});
 const p={details:{id:8968,country:'ESP',gender:'male',selectedSeason:'2026/2027'},table:[{data:{tables}}],fixtures:{allMatches}};
 const read=()=>schedule(p,'esp.3','2026/2027');
 assert.deepEqual(Object.values(read()).map(x=>x.length),[20,20]);
 tables[0].table.all[1].id=201;
 assert.throws(read,/Ambiguous/);
});
test('partial or duplicate maps and wrong fixtures cannot become clean starts',()=>{
 const m={id:'101',home:{id:'8416'},away:{id:'45723'},status};
 const p={general:{leagueId:109,matchId:101,homeTeam:m.home,awayTeam:m.away},header:{status},
 content:{shotmap:{shots:[5,6].map(min=>({min,id:min,teamId:8416,period:'FirstHalf',isFromInsideBox:true}))},
 stats:{Periods:{All:{stats:[{stats:[{key:'total_shots',stats:[2,0]}]}]}}}}};
 const read=()=>shotRow(p,m,'eng.4',iso(-1));
 assert.deepEqual(read().stats[0],{shots:1,box:1});
 p.content.shotmap.shots[1].id=5;assert.equal(read(),undefined);
 p.content.shotmap.shots.pop();assert.equal(read(),undefined);
 const fixture={...m,status:{utcTime:iso(1)}},g={start:iso(1),teams:['339','3891'],code:'eng.4'};
 assert.deepEqual(identify([fixture],g),['8416','45723']);
 assert.equal(identify([fixture,fixture],g),undefined);
 assert.equal(identify([fixture],{...g,start:iso(2)}),undefined);
});
test('shot-only branch grades separately and respects collection times',()=>{
 const g={id:'a',start:iso(1),code:'eng.4',teams:['339','3891'],history:[{at:iso(-1),early:{yes:.12,average:.10}}]};
 const input={teams:['1','2'],rows:Array.from({length:36},(_,i)=>({id:String(i),start:iso(-24*(i+1)),seen:iso(-1),
  h:i<5?'1':'3',a:i<5?'2':'4',stats:[{shots:i<5?3:1,box:1},{shots:0,box:0}]}))};
 const row=evaluate(g,{},[],null,[],now,input);
 assert.equal(row.model.kind,'shots');assert.ok(row.enhanced<row.current);assert.equal(row.model.teams[0].corners,undefined);
 assert.equal(shotSignals({...input,rows:input.rows.map(x=>({...x,seen:iso(1)}))},g,now),null);
 assert.equal(shotInput({links:{a:{code:g.code,start:iso(2)}}},g,now),undefined);
 const game={...g,result:{status:'Final',clock:true,early:false,at:iso(4)}};
 assert.equal(gradeLab({records:{a:{last:row}},lists:{}},[game],{},now+18000000).summary.partial.n,1);
});
test('ESPN A-League reports enable full pressure on both audited pairs',()=>{
 assert.equal(aus.length,40);
 for(const teams of [['5321','5323'],['19340','5325']])assert.ok(signals(aus,{teams,start:iso(12)},null,now));
});
test('failed scheduled check retains verified reports and last success',async t=>{
 t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:429}));
 const state={spain:{attempt:iso(-1)},checks:{'eng.4':{success:iso(-2)}}};
 await recover(state,[{code:'eng.4',start:iso(1)}],now);
 assert.equal(state.checks['eng.4'].failed,true);
 assert.equal(state.checks['eng.4'].success,iso(-2));
 assert.ok(Object.keys(state.rows['eng.4']).length>30);
});

test('runner relay accepts only bounded historical summaries and cannot backdate observations',async()=>{
 const {acceptMaps}=await import('../dist/live/shot-relay.mjs');
 const row={id:'7',h:'1',a:'2',seen:iso(-48),start:iso(-24),stats:[{shots:1,box:1},{shots:0,box:0}]};
 const save=r=>acceptMaps({},{'eng.4':{fixtures:[],rows:[r]}},[],now);
 assert.equal(save(row)['eng.4'].rows['7'].seen,iso(0));
 assert.throws(()=>save({...row,start:iso(1)}));
 assert.throws(()=>save({...row,stats:[{shots:0,box:1},row.stats[1]]}));
});
