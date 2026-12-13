import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanRows,attackPair,estimateEarly,indexHistory,previousTier,releasedEstimate} from '../dist/core/early-matchup.mjs';
import {openingForecast} from '../dist/live/opening-goal.mjs';
import {openingGoalPanel} from '../dist/live/opening-goal-panel.mjs';
import {openingHistoryPanel} from '../dist/live/opening-history-panel.mjs';
import {lowerSpecs} from '../dist/core/divisions.mjs';
import {resultFeeds,portGroups,germany} from '../dist/catalog/lower-results.mjs';
import {regionRows} from '../dist/catalog/regional-results.mjs';
import {competitionProfiles,majorSoccerAliases,fallbackModelFixtures} from '../dist/catalog/models.mjs';
import {catalogSoccerEvent,catalogSoccerBaseline} from '../dist/catalog/soccer-forecast.mjs';
import models from '../dist/data/competition-models.json' with {type:'json'};
import seed from '../dist/data/competitions.json' with {type:'json'};
import {readOpeningMatch} from '../dist/core/opening-goal.mjs';

const row=['42',2026,'2026-09-10T15:00Z','1','2',[['1',299],['2',34]],'league'];
test('goal records reject unknown sides, unknown times and conflicting duplicate results',()=>{
  const goals=g=>[...row.slice(0,5),g,'league'];
  assert.equal(cleanRows([row,row]).length,1);
  assert.equal(cleanRows([row,goals([])]).length,0);
  for(const missing of [null,[['1',300]],[['2',-1]],[['3',13]],[['1','5']]])assert.deepEqual(cleanRows([goals(missing)]),[]);
  const fixture={id:'42',start:row[2],status:'STATUS_FULL_TIME',home:'1',away:'2',score:[1,1],regulationBoard:true};
  const c={id:'42',date:row[2],status:{type:{completed:true,name:'STATUS_FULL_TIME'}},competitors:['home','away'].map((homeAway,i)=>({homeAway,id:String(i+1),score:'1'}))};
  const summary={header:{competitions:[c]},keyEvents:[299,300].map((value,i)=>({scoringPlay:true,period:{number:1},clock:{value},team:{id:String(i+1)}}))};
  assert.deepEqual(readOpeningMatch(summary,fixture).openingGoals,[{teamId:'1',seconds:299}]);
  c.competitors[1].score='0';
  assert.equal(readOpeningMatch(summary,fixture),null);
});
test('pairing each attack with the opposing defence changes the estimate at fixed marginal rates',()=>{
  const a=attackPair(.12,[.06,.06],[{attack:2,defence:2},{attack:.5,defence:.5}]);
  const b=attackPair(.12,[.06,.06],[{attack:2,defence:.5},{attack:.5,defence:2}]);
  assert.ok(b>a&&Math.abs(a-.12)<1e-10);
});
test('the league sample can reach 100 without dropping previous-season club matches or leaking late results',()=>{
  const rows=Array.from({length:100},(_,i)=>[String(i),2026,'2026-09-09T12:00Z','3','4',i<10?[['3',55],['3',99]]:[],'league']);
  for(let i=0;i<6;i++)rows.push(['old'+i,2025,'2026-04-01T12:00Z','1','2',[],'league']);
  const at='2026-09-10T16:00Z';
  const prediction=()=>estimateEarly(indexHistory({competitions:{'eng.2':{rows}}}),'eng.2',
    {season:2026,phase:'league',home:'1',away:'2',start:'2026-09-10T18:00Z'},at);
  const v=prediction();
  assert.equal(v.clubs[0].n,6);assert.equal(v.average,.1);
  rows.push(['late',...row.slice(1)],['observed',2026,'2026-09-08T10:00Z','1','2',[],'league',null,null,'2026-09-10T17:00Z']);
  assert.deepEqual(prediction(),v);
});
test('division transfers require unique adjacent domestic membership and a local release',()=>{
  const old=[['a',2025,'2026-04-01T00:00Z','1','2',[],'league']];
  const prev=index=>previousTier(index,'eng.2','1',2026,Date.parse('2026-10-01'));
  assert.equal(prev({'eng.3':old,'uefa.champions':old,'esp.1':old}),'eng.3');
  assert.equal(prev({'eng.3':old,'eng.1':old}),null);
  const sample={average:.11,team:.10,transfer:.09,moves:[{group:'3→2'}]};
  const release={teamVsAverage:{improves:true},selected:'adjusted',allowed:[]};
  assert.equal(releasedEstimate(sample,release).yes,.10);
  assert.equal(releasedEstimate(sample,{...release,allowed:['3→2']}).yes,.09);
  assert.equal(releasedEstimate(sample,null).yes,.11);
});
test('all fourteen league families have distinct group routes, including quiet schedules',t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.parse(models.checkedAt)});
  const ids=Object.keys({...lowerSpecs,...resultFeeds});
  assert.equal(new Set(ids.map(k=>k.slice(0,5))).size,14);
  for(const id of ids){
    const spec=competitionProfiles.find(x=>x.id===id);
    const league=[...seed.competitions,...portGroups].find(c=>spec.competitionId?spec.competitionId===c.id:c.url?.endsWith('/'+spec.path));
    assert.ok(league&&majorSoccerAliases.has(league.id),id);
    const profile=models.profiles[id];
    assert.ok(profile.tested>0,id);
    for(const fixture of fallbackModelFixtures(league,models)){
      const event=catalogSoccerEvent(league,fixture);
      assert.equal(event.providerFeed,'soccer/'+id);
      if(!fixture.projection)continue;
      const at=fixture.projection.asOf;
      if(lowerSpecs[id]){
        const f=openingForecast(event,at);
        assert.ok(f?.yes>0&&f.yes<1,id);
        if(f.kind==='average')assert.equal(f.yes,f.average);
        else assert.equal(f.yes,f.pair.homeFirst+f.pair.awayFirst);
        assert.match(openingHistoryPanel(event,false,at),/early-rates/);
      }else{
        // Replay after the minute archive was observed and before the first kickoff.
        const observed=Date.parse(at)+10*60000;
        t.mock.timers.setTime(observed);
        const f=openingForecast(event,new Date(observed).toISOString());
        assert.equal(f?.kind,'minute',id);
        assert.ok(f.yes>0&&f.lower<=f.yes&&f.sample>=100);
        assert.match(openingGoalPanel(event),/Minute estimate/);
        assert.match(openingHistoryPanel(event),/early-rates/);
        assert.ok(catalogSoccerBaseline(event));
      }
    }
  }
});
test('third divisions reject a mismatched competition or group and postponed games',()=>{
  assert.throws(()=>germany([{leagueShortcut:'bl2',leagueSeason:2026}],2026,'test'));
  const match={id:1,competition:{id:109,slug:'italian-serie-c',spor:'FOOTBALL'},homeTeam:{id:22,name:'A'},awayTeam:{id:44,name:'B'},
    roundNum:2,stageName:'Group A',kickoffAt:'2026-11-14T15:00:00Z',status:'SCHEDULED',phase:'NOT_STARTED'};
  assert.equal(regionRows(JSON.stringify([match,match]),'ita.3a',2026).length,1);
  assert.throws(()=>regionRows(JSON.stringify(match),'ita.3b',2026));
  assert.throws(()=>regionRows(JSON.stringify({...match,status:'POSTPONED'}),'ita.3a',2026));
});

test('a rejected lower-division feed preserves the saved profile and reports HTTP failure separately',async t=>{
  const {refreshCompetitionModels}=await import('../dist/catalog/models.mjs');
  const c=seed.competitions.find(x=>x.id==='ph-soccer-3063164');
  const saved=structuredClone(models.profiles['fra.3']);
  t.mock.method(globalThis,'fetch',async()=>new Response('Unavailable',{status:503}));
  let gap;
  assert.equal(await refreshCompetitionModels(c,{now:Date.parse('2026-12-13T00:00Z'),onGap:m=>{gap=m;}}),null);
  assert.equal(gap,'Provider returned HTTP 503');
  assert.deepEqual(saved,models.profiles['fra.3']);
});
