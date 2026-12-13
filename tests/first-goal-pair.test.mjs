import test from 'node:test';
import assert from 'node:assert/strict';
import {firstGoalPair,minuteIndex} from '../dist/core/first-goal.mjs';
import {openingForecast} from '../dist/live/opening-goal.mjs';
import {openingGoalPanel} from '../dist/live/opening-goal-panel.mjs';
import {catalogSoccerEvent} from '../dist/catalog/soccer-forecast.mjs';
import {fallbackModelFixtures} from '../dist/catalog/models.mjs';
import models from '../dist/data/competition-models.json' with {type:'json'};
import seed from '../dist/data/competitions.json' with {type:'json'};
import archive from '../dist/data/minute-archive.json' with {type:'json'};

const fixture={season:2026,start:'2026-12-13T12:00Z',phase:'league',home:'A',away:'B'};
const at='2026-12-13T10:00Z';
const game=(i,h,a,goals)=>[String(i),2026,'2026-11-10T15:00Z',h,a,goals,'league'];
const rows=Array.from({length:110},(_,i)=>game(i,'H','V',i<8?[['H',100]]:i<14?[['V',290]]:[]));
for(let i=0;i<10;i++){
 rows.push(game(i+110,'A','V',i<4?[['A',53]]:[]));
 rows.push(game(i+120,'H','B',i<4?[['H',10]]:[]));
 rows.push(game(i+130,'H','C',[]));
}
const calc=(f={},data=rows)=>firstGoalPair(data,{...fixture,...f},at);
test('the opponent changes the estimate with the same competition, home club and kickoff',()=>{
 const leak=calc(),tight=calc({away:'C'});
 assert.equal(leak.average,tight.average);
 assert.ok(leak.homeFirst>tight.homeFirst&&leak.yes>tight.yes);
 assert.equal(leak.yes,leak.homeFirst+leak.awayFirst);
 assert.ok(leak.yes>0&&leak.yes<1);
 assert.notEqual(calc({home:'B',away:'A'}).yes,leak.yes);
 assert.equal(calc({home:'A',away:'missing'}),null);
 assert.equal(calc({start:at}),null);
});
test('later, late-observed, wrong-phase and unverified results cannot move a pregame prediction',()=>{
 const r=game(150,'A','B',[['A',123]]);
 const extra=[[...r.slice(0,2),'2026-12-13T08:00Z',...r.slice(3)],[...r,null,null,'2026-12-14T10:00Z'],
  [...r.slice(0,6),'playoff'],game(151,'A','B',null)];
 assert.deepEqual(calc({},[...rows,...extra]),calc());
});
test('the earliest credited goal counts once even if both teams score, and same-minute ties split credit',()=>{
 const g=game(150,'A','B',[['A',150],['B',60]]);
 const result=calc({},[...rows,g]);
 assert.equal(result.clubs[1].scoredFirst,1);
 assert.equal(result.clubs[0].scoredFirst,4);
 const tie=calc({},[...rows,game(150,'A','B',[['A',4],['B',4]])]);
 assert.equal(tie.clubs[1].scoredFirst,.5);
 assert.equal(tie.clubs[0].scoredFirst,4.5);
});
test('whole-minute and second-precision estimates retain their own cutoffs and saved numbers',()=>{
 const games=minuteIndex(archive['ita.3a'].rows,4);
 assert.ok(games.every(r=>r[5].every(g=>g[1]<5)));
 for(const id of ['ph-soccer-2616356','ph-soccer-105759']){
  const league=seed.competitions.find(c=>c.id===id);
  const events=fallbackModelFixtures(league,models).map(f=>catalogSoccerEvent(league,f));
  const forecasts=events.map(event=>openingForecast(event,'2026-12-13T01:00:00Z')).filter(f=>f?.pair);
  assert.ok(new Set(forecasts.map(f=>f.yes)).size>1);
  for(const f of forecasts){
   assert.equal(f.yes,f.pair.yes);
   if(f.kind==='minute')assert.ok(f.lower<=f.yes);
  }
  const f=forecasts[0];
  const html=openingGoalPanel(events[0],{forecast:{openingGoal:f}});
  assert.match(html,/How both teams affect/);
  assert.ok(html.includes((1/f.yes).toFixed(2)));
  assert.ok(html.includes((100*(1-f.yes)).toFixed(1)+'%'));
  assert.match(html,/Experimental/);
 }
});
