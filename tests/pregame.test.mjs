import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { matchNews } from '../dist/live/feed.mjs';
import { contextInterval, currentReports, reportChanges } from '../dist/live/pregame.mjs';
import { createEngine } from '../dist/core/engine.mjs';
import { pregamePanel } from '../dist/live/pregame-panel.mjs';

const archive=JSON.parse(await readFile(new URL('../dist/data/replay.json',import.meta.url),'utf8'));
const event=archive.events.find(e=>e.id==='nba-401705070');
const first='2025-01-07T14:30:00Z', last='2025-01-07T22:30:00Z';
const source={name:'ESPN matchup report',url:'https://www.espn.com/'};
const report=(status,at,sourceUpdatedAt=at)=>({eventId:event.id,id:'news',side:'home',player:'Player A',
  type:'availability',status,at,observedAt:at,sourceUpdatedAt,source});

test('a recheck keeps the first observation and cannot replace a newer status with an older publication',()=>{
  const old=report('questionable',first), next=report('out',last);
  const same=report('out','2025-01-07T23:10:00Z',last);
  const delayed=report('questionable','2025-01-07T23:15:00Z',first);
  assert.deepEqual(currentReports([old],[next,same,delayed]),[next]);
  assert.deepEqual(currentReports([old],[next],Date.parse(first)),[old]);
  const start=Date.parse(event.start);
  assert.equal(contextInterval(start,start-120*60000),300000);
  assert.equal(contextInterval(start,start-65*60000),120000);
  assert.equal(contextInterval(start,start-10*60000),60000);
});

test('a full projected roster is not confirmation and last-game box scores do not count',()=>{
  const roster=Array.from({length:5},(_,i)=>({starter:true,athlete:{id:String(i+1),displayName:'Player '+i}}));
  const team={id:event.home.id};
  const news=matchNews(event,{rosters:[{team,roster}],boxscore:{players:[{team:{id:event.away.id},statistics:[{athletes:roster}]}]}},first,source.url);
  assert.equal(news.length,1);
  assert.equal(news[0].confirmed,false);
  assert.equal(matchNews(event,{rosters:[{team,roster,confirmed:true}]},first,source.url)[0].confirmed,true);
});

test('first-seen timestamps enforce the pregame cutoff and a real replay compares a key change',()=>{
  const reportAt=report('out',first);
  const engine=createEngine({...archive,updates:[...archive.updates,{...reportAt,observedAt:last}]});
  assert.ok(!engine.context(event,first).updates.some(u=>u.id===reportAt.id));
  assert.ok(engine.context(event,last).updates.some(u=>u.id===reportAt.id));
  const replayEngine=createEngine(archive);
  const revision=at=>({at,key:at,forecast:replayEngine.forecast(event,at),
    liveData:{event,updates:currentReports([],replayEngine.context(event,at).updates)}});
  const before=revision(first),after=revision(last);
  const routine={...before,liveData:{event,updates:[...before.liveData.updates,report('probable',last)]}};
  assert.equal(reportChanges(before,routine)[0].keyChange,false);
  assert.equal(reportChanges(after,after).length,0);
  after.changes=reportChanges(before,after);
  assert.ok(after.changes.some(c=>c.row.player==='Daniel Gafford'&&c.keyChange));
  assert.match(pregamePanel(event,[before,after],null,null,{replay:true}),/Replay · pregame update.*Daniel Gafford.*View updated forecast/);
  assert.deepEqual([event.result.home,event.result.away],[118,97]);
});
