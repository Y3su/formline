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
