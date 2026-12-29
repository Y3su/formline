import test from 'node:test';
import assert from 'node:assert/strict';
import {upcomingFive} from '../dist/core/outlook.mjs';
import {freeze} from '../dist/core/daily-five.mjs';
const at='2026-12-15T05:00:00.000Z',now=Date.parse(at);
const game=(provider,start)=>({id:provider+start,provider,code:'eng.3',start,history:[{at,early:{yes:.1}}]});
test('preview stops after the seventh following PHT day and excludes games with missing estimates',()=>{
 const last=game('1','2026-12-22T15:59:59Z'),outside=game('2','2026-12-22T16:00:00Z');
 assert.deepEqual(upcomingFive([game('3',at)],[last,outside,{...last,provider:'4',history:[{}]},{...last,provider:'5',missing:true}],now),[last]);
});
test('near-term revisions win over duplicate previews, with no daily replacements',()=>{
 const today=game('1','2026-12-15T14:00:00Z'),old=game('1','2026-12-18T15:00:00Z');
 const later=game('2',old.start);
 const all=upcomingFive([today],[old,later],now);
 assert.deepEqual(all,[today,later]);
 assert.deepEqual(freeze(all,at),freeze([today],at));
});

import {homeWindow,homeRanks,homeDates} from '../dist/core/outlook.mjs';
test('calendar filter follows PHT, with absolute selection across midnight',()=>{
 const end=Date.parse('2026-12-31T15:59:00Z');
 const first=game('1','2026-12-31T16:00:00Z'),later=game('2','2027-01-03T16:00:00Z');
 const extras=[later,game('3','2027-01-07T16:00:00Z')];
 assert.equal(homeDates(end).dates.at(-1),'2027-01-07');
 assert.deepEqual(homeWindow([first],extras,'week',end).pool,[later,first]);
 assert.deepEqual(homeWindow([first],extras,'1',end).pool,[first]);
 for(const t of [end,end+86400000])assert.deepEqual(homeWindow([first],extras,'2027-01-04',t).pool,[later]);
 assert.deepEqual(homeWindow([first],[{...later,provider:'1'}],'2027-01-04',end).pool,[]);
 assert.deepEqual(homeWindow([{...first,missing:true}],[first],'1',end).pool,[]);
});
test('show ten more until a partial final page with no repeats',()=>{
 const list=Array.from({length:32},(_,id)=>({g:{id}}));
 for(const [limit,next] of [[10,[11,20]],[20,[21,30]],[30,[31,32]],[40,null]]){
  const page=homeRanks(list,limit);
  assert.deepEqual(page.next,next);
  assert.deepEqual(page.shown.map(r=>r.position),list.slice(0,limit).map(r=>r.g.id+1));
 }
});
test('locked daily numbers stay fixed when earlier games have started',()=>{
 const list=Array.from({length:26},(_,id)=>({g:{id}}));
 list[17].g.fixed={rank:8};list[6].g.fixed={rank:3};
 const copy=structuredClone(list);
 assert.deepEqual(homeRanks(list,10,true).shown.map(r=>r.position),[3,8]);
 const page=homeRanks(list,20,true);
 assert.deepEqual(page.shown.map(r=>r.position),[3,8,11,12,13,14,15,16,17,18,19,20]);
 assert.deepEqual(page.next,[21,30]);
 assert.deepEqual(list,copy);
});
