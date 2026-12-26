import test from 'node:test';
import assert from 'node:assert/strict';
import {captureImpact} from '../dist/core/impact-audit.mjs';
import {verifyImpact} from '../scripts/verify-impact.mjs';
const now=Date.parse('2026-12-27T12:00Z'),time=i=>new Date(now+i*60000).toISOString();
function setup(){
 const start=time(100),id='eng.1:123:1:2:'+Date.parse(start);
 const g={id,start,history:[{at:time(0),early:{yes:.15}}]};
 const names=['A','B'].map(a=>Array.from({length:11},(_,i)=>a+i));
 const state={records:{}},r={id,start,confirmed:{at:time(2),saved:time(3),names,source:'League'}};
 const games=[g,...Array.from({length:10},(_,i)=>({...g,id:'r'+i,history:[{at:time(0),early:{yes:.14}}]}))];
 const save=i=>captureImpact(state,new Map([[id,g]]),games,{},Date.parse(time(i)));
 return {r,g,save,state,names};
}
test('frozen pregame baseline, delayed matching XI and rank crossing, immutable after kickoff',()=>{
 const {r,g,save,state,names}=setup();
 save(1);state.records[g.id]=r;save(3);
 assert.equal(verifyImpact([r]).probability,0);
 g.history.push({at:time(5),confirmed:true,early:{yes:.11},xi:['home','away'].map((side,i)=>({side,players:names[i]}))});
 save(6);
 assert.deepEqual(verifyImpact([r]),{verified:1,applied:1,missing:0,probability:1,odds:1,rank:1,membership:1});
 save(100);assert.equal(r.audits[0].latest.at,time(6));
});
test('conflicts, absent baseline and tampered timing',()=>{
 const {r,g,save,state}=setup();state.records[g.id]=r;r.conflict=true;save(3);
 assert.ok(!r.audits);r.conflict=false;save(4);assert.equal(verifyImpact([r]).missing,1);
 r.audits[0].latest.at=time(101);assert.throws(()=>verifyImpact([r]));
});
test('a superseded sheet does not count as currently applied',()=>{
 const {r,g,save,state,names}=setup();
 save(1);state.records[g.id]=r;
 g.history.push({at:time(3),confirmed:true,early:{yes:.13},xi:['home','away'].map((side,i)=>({side,players:names[i]}))});
 save(4);assert.equal(verifyImpact([r]).applied,1);
 g.history.push({at:time(5),confirmed:true,early:{yes:.13},xi:[]});
 save(6);assert.equal(verifyImpact([r]).applied,0);
 assert.equal(r.audits[0].applied.at,time(4));
});
test('a duplicate fixture cannot push a team out of the Top 10 and an undated lock is unavailable',()=>{
 const {g}=setup(),state={records:{}};
 const rival={...g,id:'rival',history:[{at:time(0),early:{yes:.1}}]};
 captureImpact(state,new Map([[g.id,g]]),[g,rival,rival],{_daily:{'2026-12-27':[{id:g.id,rank:2}]}},now);
 const row=state.impactCache[g.id][0];
 assert.equal(row.rank,2);assert.equal(row.lock,null);
});
