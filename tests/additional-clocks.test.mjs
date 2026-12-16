import test from 'node:test';
import assert from 'node:assert/strict';
import {audited} from '../scripts/extend-clocks.mjs';
import {competitionProfiles} from '../dist/catalog/models.mjs';
import {snapshot} from '../dist/live/pick-service.mjs';
import {openingForecast} from '../dist/live/opening-goal.mjs';
test('ESPN completed totals must reconcile and the fifth minute stops at second 300',()=>{
 const c={uid:'s:600~l:3951~e:1',id:'1',date:'2026-10-12T04:00Z',status:{type:{name:'STATUS_FULL_TIME',completed:true}},
 competitors:[{homeAway:'home',score:'2',id:'1'},{homeAway:'away',score:'0',id:'2'}],
 details:[299,300].map(value=>({scoringPlay:true,team:{id:'1'},clock:{value}}))};
 const d={leagues:[{slug:'esp.copa_del_rey',id:'3951'}],events:[{season:{year:2026},competitions:[c]}]};
 const parse=()=>audited('esp.copa_del_rey',d,Date.parse('2026-12-16T00:00Z'));
 assert.deepEqual(parse()[0][5],[['1',299]]);
 c.details.pop();assert.equal(parse().length,0);
 assert.throws(()=>audited('ned.cup',d,Date.now()));
});
test('Copa del Rey appears without a full score projection and cannot use the wrong league',()=>{
 const spec=competitionProfiles.find(x=>x.id==='esp.copa_del_rey');
 const f={id:'1',start:'2026-12-16T18:00Z',home:{id:'unknown1'},away:{id:'unknown2'},openingSeason:2026};
 const at='2026-12-16T17:30Z';
 const v=snapshot(spec,f,{},[],at);
 assert.ok(v.early.sample>=100);
 assert.equal(v.early.method,'Competition average');
 assert.equal(snapshot(spec,f,{},[],f.start),undefined);
 assert.equal(openingForecast({...f,sport:'soccer',league:'ph-soccer-119237',providerFeed:spec.feed,providerId:f.id},at),null);
});
