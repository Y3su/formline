import assert from 'node:assert/strict';
import test from 'node:test';
import {catalogSoccerEvent,catalogSoccerBaseline,catalogSoccerPriceEvidence} from '../dist/catalog/soccer-forecast.mjs';
import {contextFeed} from '../dist/live/feed.mjs';
import {computeProjection} from '../dist/live/projection.mjs';
import {marketModel} from '../dist/core/markets.mjs';
import {reportChanges} from '../dist/live/pregame.mjs';
import {analysisPanel} from '../dist/views.mjs';

const league={id:'ph-soccer-3007689',name:'Primeira Liga'};
const home={name:'Sporting CP',id:'2250',abbr:'SCP'};
const away={name:'Marítimo',id:'1855',abbr:'MAR'};
const checkedAt='2026-02-22T09:00:00.000Z';
const start='2026-02-23T19:00:00.000Z';
const source={name:'Verified fixture source',url:'https://example.test/'};
const fixture={providerId:'123',scheduleKey:'schedule-por.1-123',id:'board-123',
  home:away.name,away:home.name,providerOrderReversed:true,start,checkedAt,url:source.url,
  projection:{expected:{home:0.8,away:1.5},asOf:checkedAt,inputs:[],sources:[source]},
  quotes:[{market:'h2h',rule:'90_min',prices:{home:4,away:1.8,draw:3}}]};
const event={...catalogSoccerEvent(league,fixture),home,away,providerFeed:'soccer/por.1',
  feedLeagueId:'715',feedLeagueName:'Portuguese Primeira Liga'};

test('the shared Forecasts screen can price soccer markets from a dated fallback in ESPN order',()=>{
  const baseline=catalogSoccerBaseline(event);
  assert.deepEqual(baseline.forecast.expected,{home:1.5,away:0.8});
  assert.equal(baseline.liveData.event.catalogMatch,undefined);
  assert.ok(marketModel(event,baseline.forecast,{market:'btts',rule:'90_min'}).prices[0].fair>1);
  assert.ok(marketModel(event,baseline.forecast,{market:'total',line:2.5,rule:'90_min'}).prices[0].fair>1);
  assert.match(analysisPanel(event,baseline.forecast,computeProjection(baseline.liveData).context,[]),/Scoreline and goal markets/);
  assert.deepEqual(catalogSoccerPriceEvidence(event,fixture).quotes[0].prices,{home:1.8,away:4,draw:3});
  assert.equal(catalogSoccerPriceEvidence(event,{...fixture,independent:true}),null);
  assert.equal(catalogSoccerPriceEvidence(event,{...fixture,start:'2026-02-23T20:00:00Z'}),null);
});

test('major-league matchup data rejects a different competition, side or kickoff',async()=>{
  const scheduled={id:'123',uid:'s:600~l:715~e:123~c:123',date:start,status:{type:{state:'pre',name:'STATUS_SCHEDULED'}},
    competitors:[{id:home.id,homeAway:'home'},{id:away.id,homeAway:'away'}]};
  for(const wrong of [
    {...scheduled,uid:'s:600~l:714~e:123~c:123'},
    {...scheduled,date:'2026-02-23T20:00:00Z'},
    {...scheduled,competitors:[{id:away.id,homeAway:'home'},{id:home.id,homeAway:'away'}]}
  ]){
    await assert.rejects(contextFeed(event,[],async()=>({header:{competitions:[wrong]}}),Date.parse(checkedAt)),/scheduled fixture/);
  }
});

test('soccer uncertainty produces plays and sits forecasts and a confirmed XI saves a key revision',()=>{
  const availability={id:'status',eventId:event.id,type:'availability',side:'home',player:'A. Player',role:'FWD',
    status:'questionable',at:checkedAt,source};
  const data={event,history:[],updates:[availability],checkedAt,leagues:[event.modelProfile],sources:[source],gaps:[]};
  const before=computeProjection(data);
  const [{plays,sits}]=before.engine.scenarios(event,checkedAt);
  assert.ok(plays.probability.home>sits.probability.home);
  assert.notEqual(plays.probability.draw,sits.probability.draw);
  const later='2026-02-23T18:00:00.000Z';
  const xi={id:'xi',eventId:event.id,type:'lineup',side:'home',confirmed:true,at:later,source,players:[{name:'A. Player',starter:true}]};
  const after=computeProjection({...data,checkedAt:later,updates:[availability,xi]});
  assert.equal(after.engine.scenarios(event,later).length,0);
  assert.ok(reportChanges(before,after).some(change=>change.row.type==='lineup'&&change.keyChange));
});
