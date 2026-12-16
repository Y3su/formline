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
import {women,womenPhase} from '../dist/core/womens-soccer.mjs';
import {fixtureMatch,target} from '../dist/live/top-prices.mjs';
import {parseEspn} from '../dist/catalog/models.mjs';
import {extraHistory} from '../dist/live/extra-clocks.mjs';
test('Women’s forecasts require distinct feeds, eligible phases and audited clocks',()=>{
 for(const id of Object.keys(women)){
  const spec=competitionProfiles.find(s=>s.id===id);
  const rows=extraHistory(id);
  assert.ok(rows.length>=100,id);
  assert.equal(new Set(rows.map(r=>r[0])).size,rows.length);
  assert.throws(()=>parseEspn(spec,{leagues:[{slug:id,id:'700'}]},''),/identity/);
  const f={id:'1',start:'2026-12-21T20:00Z',home:{id:rows[0][3]},away:{id:rows[0][4]},openingSeason:2026};
  const v=snapshot(spec,f,{},[],'2026-12-17T00:00Z');
  assert.ok(v?.early?.sample>=100&&v.early.yes>0&&v.early.yes<1,id);
  assert.equal(openingForecast({...f,sport:'soccer',league:'ph-soccer-88637',providerFeed:spec.feed,providerId:'1'},'2026-12-17T00:00Z'),null);
  if(id==='uefa.wchampions')assert.match(v.early.method,/knockouts/);
 }
 assert.equal(womenPhase('uefa.wchampions','qualifying'),false);
 assert.equal(womenPhase('aus.w.1','grand-final'),false);
});
test('PH women’s aliases require the right competition, teams and kickoff',()=>{
 const g=target({code:'uefa.wchampions',start:'2026-12-16T20:00Z',home:'HB Køge',away:'Benfica'});
 const f={url:g.league+'/400213187-hb-koge-women-benfica-women',home:'HB Koge (Women)',away:'Benfica (Women)',start:g.start};
 assert.equal(fixtureMatch(g,f),true);
 assert.equal(fixtureMatch(g,{...f,away:'Benfica II (Women)'}),false);
 assert.equal(fixtureMatch(g,{...f,url:f.url.replace('34275','118587')}),false);
 assert.equal(fixtureMatch(g,{...f,start:'2026-12-16T21:00Z'}),false);
});
