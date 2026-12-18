import test from 'node:test';
import assert from 'node:assert/strict';
import {verdict,dailyReview} from '../dist/daily-review.mjs';
test('daily reviews explain the precise cutoff, goalless matches and pending grades',()=>{
 assert.match(verdict({y:0,seconds:299}),/Lost.*04:59/);
 assert.match(verdict({y:1,seconds:300}),/Won.*05:00.*exactly/);
 assert.match(verdict({y:1,score:[0,0]}),/0–0/);
 assert.match(verdict({y:null,start:'2020-01-01'}),/Ungraded/);
 assert.match(verdict({y:1,seconds:1}),/disagree/);
});
test('daily review separates first, locked and last pregame snapshots and excludes live changes',()=>{
 const x={id:'g',start:'2026-12-18T09:00Z',p:.87,y:0,seconds:88};
 const h=(hr,yes)=>({at:'2026-12-18T0'+hr+':00Z',early:{yes,method:'Model '+hr}});
 const g={...x,history:[h(6,.2),h(7,.13),h(8,.11),h(9,.01)]};
 const html=dailyReview(x,'2026-12-18T07:30Z',g);
 assert.match(html,/First published.*80.00%.*Model 6.*Daily lock.*87.00%.*Model 7.*Latest pregame.*89.00%/);
 assert.doesNotMatch(html,/99.00%/);
 assert.match(dailyReview(x,'2026-12-18T07:30Z',{...g,id:'other'}),/First publication unavailable/);
});
