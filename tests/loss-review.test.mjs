import test from 'node:test';
import assert from 'node:assert/strict';
import {lockedReviews,lossReport} from '../dist/core/loss-review.mjs';
import {fitReview,flags,reviewEstimate} from '../dist/core/loss-factors.mjs';
import {freeze} from '../dist/core/daily-five.mjs';
import {forecastML,schema} from '../dist/core/five-ml.mjs';
import {lossPanel} from '../dist/loss-ui.mjs';

const at='2026-12-17T01:00:00.000Z',day='2026-12-17',start='2026-12-17T06:00:00.000Z';
const now=Date.parse(start)+7200000;
const clubs=[{n:10,scoredFirst:2,concededFirst:0},{n:20,scoredFirst:0,concededFirst:3}];
const v={at,early:{clubs,yes:.08,base:.08,average:.12,trends:[[[3,5]],[[5,5]]]}};
const games=Array.from({length:12},(_,i)=>({id:String(i),start,home:'A',away:'B',history:[v]}));
const field=freeze(games,at,false,Infinity);
const log={_daily:{[day]:field.slice(0,10)},_study:{[day]:field}};
const final=games.map((g,i)=>({...g,result:{status:'Final',at:new Date(now).toISOString(),early:i===0,seconds:i?400:88,clock:true,first:'home'}}));
test('loss report uses fixed members and includes winners as controls',()=>{
 const rows=lockedReviews(final,log,now),r=lossReport(rows,now);
 assert.equal(rows.length,12);assert.equal(r.n,10);assert.equal(r.lost,1);
 assert.equal(r.losses[0].rank,1);assert.equal(r.factors.find(x=>x.code==='thin').n,10);
 assert.equal(r.losses[0].first,'A');
 assert.match(lossPanel(r),/01:28/);
 assert.deepEqual(lossReport(lockedReviews(final,log,now),now),r);
 assert.equal(lockedReviews(final,log,now-1).length,0);
});
test('a post-lock lineup is diagnostic only and live changes are ignored',()=>{
 const g=structuredClone(final[0]);
 g.history.push({...v,confirmed:true,at:'2026-12-17T05:00:00.000Z',early:{...v.early,yes:.13}},{...v,at:start});
 const [a]=lockedReviews([g],log,now);
 assert.equal(a.changes.length,2);assert.equal(a.p,.92);assert.equal(a.latest,.87);
 assert.deepEqual(a.x,lockedReviews(final,log,now)[0].x);
 for(const bad of [{clock:false},{seconds:300},{status:'Postponed'}])assert.equal(lockedReviews([{...g,result:{...g.result,...bad}}],log,now).length,0);
 assert.equal(lockedReviews([g],{_daily:{[day]:[{...field[0],reconstructed:true}]}},now).length,0);
});
test('errors update in both directions, with capped adjustments and no ranking change in shadow',()=>{
 const rows=lockedReviews(final,log,now),x=rows[0].x;
 assert.ok(flags(x).includes('trend'));
 const losses=fitReview(Array(100).fill(rows[0])),wins=fitReview(Array(100).fill(rows[1]));
 assert.ok(reviewEstimate(x,losses)<x[1]&&reviewEstimate(x,losses)>=x[1]-.04);
 assert.ok(reviewEstimate(x,wins)>x[1]);
 const fit={review:losses,mean:x,scale:x.map(()=>1),weights:[0,...x.map(()=>0)],trees:[],base:0,prior:50,leagueWeight:1,global:.9,cal:[0,1]};
 const scored=forecastML(v,{fit,schema,savedAt:at});
 assert.ok(scored.ml.estimates.review<.92);
 assert.equal(scored.early.yes,v.early.yes);
 assert.equal(forecastML(v,{fit,schema,savedAt:start}),v);
});
