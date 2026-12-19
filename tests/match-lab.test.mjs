import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluate,signals,shortlist} from '../dist/core/match-lab.mjs';
import {gradeLab,runLab} from '../dist/live/match-lab.mjs';
const now=Date.now(),iso=d=>new Date(now+d*60000).toISOString();
const xi=['home','away'].map((side,i)=>({side,url:'https://example.org/game',observedAt:iso(-1),players:Array.from({length:11},(_,n)=>'name'+i+n)}));
const g={id:'g',start:iso(60),home:'A',away:'B',teams:['1','2'],code:'test',checked:iso(-1),history:[{at:iso(-1),xi,confirmed:true,
 ml:{original:.95,estimates:{a:.94}},early:{base:.05,yes:.05,average:.1,clubs:[{n:20},{n:22}]}}]};
const hist=Array.from({length:36},(_,i)=>({start:iso(-1440*(i+1)),seen:iso(-90),h:i<10?'1':'3',a:i<10?'2':'4',
 stats:xi.map(t=>({xi:t.players,shape:'4-3-3',shots:i<10?3:1,box:i<10?1:0,corners:1,shooters:[t.players[0]]}))}));
const run=(game=g,doc)=>evaluate(game,{},hist,doc,[],now);
test('pressure, shape and starter matches require dated evidence',()=>{
 const r=run();assert.equal(r.qualified,true);assert.ok(r.pace<r.historyP);assert.ok(r.tactics<r.pace);assert.equal(r.model.teams[0].matched,11);
 assert.equal(signals(hist.map(h=>({...h,seen:iso(2)})),g,xi,now),null);
 assert.equal(run({...g,start:iso(0)}),undefined);
 assert.equal(run({...g,checked:iso(-51)}).qualified,false);
 assert.equal(run({...g,history:[{...g.history[0],confirmed:false}]}).qualified,false);
});
test('conflicting or incomplete teams cannot qualify near kickoff',()=>{
 const doc={series:[{status:'confirmed',at:iso(-1),players:xi.map(t=>({...t,source:{url:t.url},names:t.players.map(n=>n+'x')}))}]};
 assert.ok(run(g,doc).conflict);assert.equal(run(g,doc).qualified,false);
 assert.equal(shortlist([run(g,doc)]).length,0);
 assert.equal(shortlist(Array.from({length:11},(_,i)=>({...run(),id:String(i)}))).length,3);
});
test('separate storage, readback and pregame-only grading',async()=>{
 const groups=[{code:'test',checked:g.checked,games:[g]}],log={_daily:{}};const before=JSON.stringify([groups,log]);
 const map=new Map(),bucket={get:async k=>map.has(k)?{json:async()=>JSON.parse(map.get(k))}:null,put:async(k,v)=>map.set(k,v)};
 await runLab(bucket,groups,log);
 assert.deepEqual([...map.keys()],['soccer-picks/v1/shadow-v1']);
 assert.equal(JSON.stringify([groups,log]),before);
 const state=JSON.parse([...map.values()][0]),game={...g,result:{clock:true,status:'Final',at:iso(180),early:false}};
 assert.equal(gradeLab(state,[game],log,now).graded.length,0);
 const m=gradeLab(state,[game],log,now+200*60000).summary.all;
 assert.equal(m.n,1);assert.equal(m.clear,false);
});

