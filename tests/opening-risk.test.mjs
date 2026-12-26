import test from 'node:test';
import assert from 'node:assert/strict';
import {exposure,candidate,riskReport} from '../dist/core/opening-risk.mjs';
const now=Date.parse('2026-12-27T01:00Z'),iso=n=>new Date(now+n).toISOString();
test('future and late observations cannot affect directional pressure',()=>{
 const rows=Array.from({length:30},(_,id)=>({id,h:'x',a:'y',start:iso(-86400000),seen:iso(-1000),
  stats:[{shots:2,box:1,corners:0},{shots:0,box:0,corners:0}]}));
 const calc=a=>exposure(a,['x','y'],now,now+3600000);
 const x=calc(rows);
 assert(x.sides[0]>x.sides[1]);
 assert.deepEqual(calc([{...rows[0],id:99,seen:iso(500)},...rows]),x);
 assert.equal(calc(rows.slice(1)),null);
});
test('common field stays frozen across news, rejects ambiguous clocks and never changes input',()=>{
 const rows=Array.from({length:12},(_,i)=>({id:String(i),day:'2026-12-27',at:iso(0),versionAt:iso(-1000),start:iso(3600000),
  current:.9-i/1000,league:.88,original:.88,attack:.86+i/1000,reliable:.89,priority:i,score:80}));
 const state={},copy=structuredClone(rows);
 const a=riskReport(state,rows,[],now);
 assert.deepEqual(rows,copy);
 assert.equal(a.groups[0].today[0].id,'0');
 assert.equal(a.groups[1].today[0].id,'11');
 const games=rows.map(r=>({...r,result:{at:iso(9000000),status:'Final',clock:true,early:false}}));
 games[0].result.clock=false;
 games[1].result.seconds=299;
 const b=riskReport(state,[],games,now+9500000);
 assert.equal(b.groups[0].bands[0].n,1);
 assert.deepEqual(b.groups[1].bands.map(t=>t.n),[3,5,10]);
 assert.equal(b.groups[1].review,false);
 assert.equal(b.groups[0].today[0].p,.9);
});
test('low evidence lowers ranking priority without manufacturing a player effect',()=>{
 const row={current:.93,enhanced:.93,league:.88,score:20,disagreement:.05};
 const c=candidate(row,null);
 assert.equal(c.attack,row.current);
 assert(c.priority<c.reliable&&c.reliable<c.attack);
});
