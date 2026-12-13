import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {phWindow,normalizeBoard} from '../dist/live/feed.mjs';
import {matchPhFixture} from '../dist/live/ph-board.mjs';
import {quoteState} from '../dist/live/panel.mjs';
import {computeProjection} from '../dist/live/projection.mjs';
const read=name=>JSON.parse(readFileSync(new URL('../dist/data/upcoming/'+name+'.json',import.meta.url)));
const data=read('espn-nba-401910008');
test('eight PHT calendar days include the whole seventh following day',()=>{
 const {start,end}=phWindow(Date.parse('2026-11-18T16:00:00Z'));
 assert.equal(new Date(start).toISOString(),'2026-11-18T16:00:00.000Z');assert.equal(end-start,8*86400000);
});
test('Philippine observation requires unique game, competition, participants and start',()=>{
 const board=read('ph-NBA'), event=data.event, fixture=matchPhFixture(event,board);
 assert.equal(fixture.quotes.find(q=>q.market==='total').line,224.5);
 const q=fixture.quotes.find(q=>q.market==='h2h');assert.equal(q.prices.home,3.385);assert.equal(q.rule,'incl_ot');
 assert.equal(q.sourceUpdatedAt,null);assert.equal(quoteState(q,Date.parse(q.at)+16*60000),'Stale');
 assert.equal(quoteState({...q,status:'suspended'}),'Suspended');
 for(const patch of [{league:'NFL'},{competition:'NBA 2K'},{start:'2026-11-20T00:00:00Z'},{home:event.away}])
   assert.equal(matchPhFixture({...event,...patch},board),null);
 assert.equal(matchPhFixture(event,{...board,fixtures:[...board.fixtures,...board.fixtures]}),null);
 assert.throws(()=>normalizeBoard('NBA',{leagues:[{slug:'nba2k'}]},'',Date.now()));
});
test('live projections use observed boxes and produce stable revisions across quiet checks',()=>{
 const a=computeProjection(data), b=computeProjection({...data,checkedAt:new Date(Date.parse(data.checkedAt)+60000).toISOString()});
 assert.equal(a.signature,b.signature);assert.ok(a.forecast.players.home.length);assert.ok(a.context.availability.length);
 const changed=computeProjection({...data,updates:[]});assert.notEqual(changed.signature,a.signature);
 assert.throws(()=>computeProjection({...data,checkedAt:data.event.start}));
});
test('board redirects stay on the verified Philippine competition path',async()=>{
  const {readPhBoard}=await import('../dist/live/ph-board.mjs');
  const canonical='https://ph1xbet.ph/en/line/basketball/13589-nba';
  const page='<link rel="canonical" href="'+canonical+'"><title>1xBet Philippines</title>';
  let calls=0;
  const allowed=await readPhBoard('NBA',{fetcher:async()=>++calls===1?Response.redirect(canonical,302):new Response(page)});
  assert.equal(calls,2);assert.equal(allowed.status,'ok');
  const other=await readPhBoard('NBA',{fetcher:async()=>Response.redirect('https://example.com/en/line/basketball/13589-nba',302)});
  assert.equal(other.status,'unavailable');assert.deepEqual(other.fixtures,[]);
});
