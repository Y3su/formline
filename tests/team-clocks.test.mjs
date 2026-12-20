import test from 'node:test';
import assert from 'node:assert/strict';
import extra from '../dist/data/additional-clocks.json' with {type:'json'};
import minutes from '../dist/data/minute-archive.json' with {type:'json'};
import {resultFeeds} from '../dist/catalog/lower-results.mjs';
import {sampleFor} from '../dist/live/verified-clocks.mjs';
import {openingHistoryPanel} from '../dist/live/opening-history-panel.mjs';
import {checkWSL} from '../dist/live/women-divisions.mjs';
import {teamClocks} from '../dist/live/team-clocks.mjs';

const at='2026-12-20T08:00:00Z';
function event(id,home,away){
 return {sport:'soccer',league:'feed-soccer-'+id,providerFeed:'soccer/'+id,providerId:'12345',
  start:'2026-12-21T12:00:00Z',home:{id:home,name:'A'},away:{id:away,name:'B'}};
}
test('additional archives include every women’s competition and the A-League',()=>{
 for(const [id,data] of Object.entries(extra)){
  const r=data.rows.find(x=>x[5].length);
  const game={...event(id,r[3],r[4]),openingSeason:r[1]};
  const panel=openingHistoryPanel(game,false,at,{kind:'matchup',yes:.14,average:.12});
  assert.match(panel,/Goals before 05:00 by team/);
  assert.match(panel,/86.0%.*88.0%/);
  assert.ok(panel.includes('gameId/'+r[0]),id);
  assert.match(panel,/Home \(\d+\).*Away \(\d+\)/);
  assert.match(panel,/Goal-clock source/);
  assert.doesNotMatch(openingHistoryPanel(game,false,'2020-01-01T00:00Z'),/gameId=/);
 }
});
test('audited competitions show seconds and no future matches',()=>{
 const r=sampleFor('sco.1',at).rows.find(x=>x[5].length);
 const fixture={...event('sco.1',r[3],r[4]),openingSeason:r[1]};
 const panel=openingHistoryPanel(fixture,false,at);
 assert.match(panel,/Scored \d\d:\d\d/);
 assert.match(panel,/Conceded \d\d:\d\d/);
 assert.ok(!openingHistoryPanel(fixture,true,at).includes('gameId/'+r[0]));
});
test('lower divisions show reported minutes with precision caveat',()=>{
 const id='ita.3a',r=minutes[id].rows.find(x=>x[6]?.some(g=>g[1]===5)&&parseInt(x[1])===2026);
 const game=event(id,'fm-'+r[3],'fm-'+r[4]);
 game.providerId='fm-123';
 if(resultFeeds[id].catalog)game.league='ph-soccer-'+resultFeeds[id].catalog;
 const html=openingHistoryPanel(game,false,at);
 assert.match(html,/Scored 5′/);
 assert.match(html,/cannot confirm the exact cutoff/);
 assert.match(html,/Previous season/);
});
test('WSL 2 keeps the scoring side and excludes results checked after cutoff',()=>{
 const home={id:'1',name:'A'},away={id:'2',name:'B'},status={utcTime:'2026-09-05T13:00Z',finished:true,reason:{short:'FT'},scoreStr:'0 - 1'};
 const row=checkWSL({general:{leagueId:9294,matchId:88,homeTeam:home,awayTeam:away},header:{status},
  content:{matchFacts:{events:{events:[{type:'Goal',time:4,isHome:false}]}}}},{id:'88',home,away,status});
 const game={...event('eng.w.2','1','2'),wslReports:[{...row,checked:at}]};
 const data=teamClocks(game,'eng.w.2',false,at);
 assert.equal(data.games(0,2026).goalsAgainst,1);
 assert.equal(data.games(1,2026).goalsFor,1);
 assert.equal(teamClocks(game,'eng.w.2',false,status.utcTime).games(0,2026).matches.length,0);
});
test('unmapped soccer still has a panel without false zeros, other sports stay unchanged',()=>{
 const game=event('unknown','a','b');
 const html=openingHistoryPanel(game,false,at);
 assert.match(html,/Goals before 05:00 by team/);
 assert.match(html,/Missing data/);
 assert.doesNotMatch(html,/0%/);
 assert.equal(openingHistoryPanel({...game,sport:'tennis'}),'');
});
