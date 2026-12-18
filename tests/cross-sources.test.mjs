import test from 'node:test';
import assert from 'node:assert/strict';
import {spanishXI} from '../dist/live/spanish-source.mjs';
import {qualifyingRows} from '../dist/live/qualifying.mjs';
import {extraForecast} from '../dist/live/extra-clocks.mjs';
import {openingForecast} from '../dist/live/opening-goal.mjs';
const start='2026-12-16T18:00Z',at='2026-12-16T16:15Z';
test('Copa replay uses available domestic records without changing the cup prior',()=>{
 const e={sport:'soccer',providerFeed:'soccer/esp.copa_del_rey',league:'ph-soccer-119243',providerId:'test',home:{id:'4438'},away:{id:'2737'},start};
 const o=extraForecast(e,'esp.copa_del_rey',at);
 assert.deepEqual(o.pair.clubs.map(c=>c.supplemental),[17,18]);
 assert.ok(o.support.every(r=>Date.parse(r[9]??r[8])<=Date.parse(at)));
 assert.equal(o.average,1-o.noGoals/o.sample);
 assert.equal((o.yes*100).toFixed(2),'7.90');
 assert.equal(openingForecast({...e,away:{id:'unknown'}},at).kind,'average');
});
test('LaLiga requires 22 distinct named starters observed pregame',()=>{
 const team=n=>({starts:Array.from({length:11},(_,i)=>({id:n+i,person:{name:'Player '+String.fromCharCode(65+i+n)},status:'start'}))});
 const row={props:{match:{status:'PreMatch'},data:{lineups:{home:team(1),away:team(12)}}},at:'2026-12-16T17:30Z',url:'https://www.laliga.com/'};
 assert.equal(spanishXI(row,start).confirmed,true);
 assert.equal(spanishXI({...row,at:start},start),null);
 row.props.match.status='FullTime';
 assert.equal(spanishXI(row,start),null);
 row.props.match.status='PreMatch';
 row.props.data.lineups.home.starts.pop();
 assert.equal(spanishXI(row,start),null);
});
test('UEFA qualifying excludes ambiguous timing, duplicate matches and incomplete totals',()=>{
 const m={status:'FINISHED',id:'1001',round:{phase:'QUALIFYING'},seasonYear:2027,competition:{id:'2019'},kickOffTime:{dateTime:'2026-08-15T12:00Z'},homeTeam:{id:'1'},awayTeam:{id:'2'},score:{regular:{home:1,away:0}},playerEvents:{scorers:[{teamId:'1',phase:'FIRST_HALF',time:{minute:4,second:30}}]}};
 const rows=()=>qualifyingRows([m,m],new Map([['1','20710']]),2027,'https://match.uefa.com/',at);
 assert.equal(rows().length,1);
 m.playerEvents.scorers[0].time.minute=5;
 assert.equal(rows().length,0);
 m.playerEvents.scorers=[];
 assert.equal(rows().length,0);
});
