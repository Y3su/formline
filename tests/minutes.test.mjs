import test from 'node:test';
import assert from 'node:assert/strict';
import {minutes,schedule,minuteTeam} from '../dist/catalog/fotmob.mjs';
import {resultFeeds} from '../dist/catalog/lower-results.mjs';
import {minuteForecast,minuteHistory} from '../dist/live/minute-goals.mjs';
import {checkMinuteResults} from '../dist/live/minute-updates.mjs';
import archive from '../dist/data/minute-archive.json' with {type:'json'};
import links from '../dist/data/minute-links.json' with {type:'json'};
import validation from '../dist/data/minute-validation.json' with {type:'json'};

const m={id:'123',home:{id:'1',name:'A'},away:{id:'2',name:'B'},
 status:{utcTime:'2026-10-12T17:00:00Z',finished:true,reason:{short:'FT'},scoreStr:'1 - 0'}};
const report={general:{matchId:m.id,leagueId:147,homeTeam:m.home,awayTeam:m.away},header:{status:m.status},
 content:{matchFacts:{events:{events:[{type:'Goal',isHome:true,time:5,newScore:[1,0]}]}}}};
test('5′ is a minute label, never a synthetic match-clock time',()=>{
 assert.deepEqual(minutes(report,m,'ita.3a'),[['1',5]]);
 assert.throws(()=>minutes(report,m,'fra.3'));
 assert.throws(()=>minutes(report,{...m,id:'456'},'ita.3a'));
 const bad=structuredClone(report);
 bad.content.matchFacts.events.events=[];
 assert.throws(()=>minutes(bad,m,'ita.3a'));
});
test('reject wrong competition, gender, phase and cancelled schedules',()=>{
 const data={details:{id:8970,country:'FRA',gender:'male',selectedSeason:'2026/2027'},fixtures:{allMatches:[m,m,...Array.from({length:9},(_,i)=>({...m,id:String(i+10)}))]}};
 assert.equal(schedule(data,'fra.3','2026/2027')['fra.3'].length,10);
 assert.throws(()=>schedule(data,'ned.3','2026/2027'));
 assert.throws(()=>schedule(data,'fra.3','2025/2026'));
 data.details.gender='female';
 assert.throws(()=>schedule(data,'fra.3','2026/2027'));
 data.details.gender='male';
 data.fixtures.allMatches=[{...m,status:{...m.status,cancelled:true}}];
 assert.throws(()=>schedule(data,'fra.3','2026/2027'));
});
test('all groups have separate, date-limited histories including a thin-season fallback',()=>{
 for(const [id,spec] of Object.entries(resultFeeds)){
  const group=archive[id];
  const at=new Date(Math.max(...group.rows.map(r=>Date.parse(r[7])))+86400000).toISOString();
  const [home,away]=Object.keys(links[id]);
  const event={sport:'soccer',league:spec.catalog?'ph-soccer-'+spec.catalog:'feed-soccer-'+id,providerFeed:'soccer/'+id,
    providerId:'fm-123',start:new Date(Date.parse(at)+3600000).toISOString(),home:{id:home},away:{id:away}};
  const f=minuteForecast(event,id,at);
  assert.equal(f.kind,'minute',id);
  assert.ok(f.sample>=100&&f.lower<=f.yes&&f.yes<1);
  assert.equal(f.previous>0,id.startsWith('por.3'));
  assert.equal(minuteForecast(event,id,event.start),null);
  assert.equal(minuteForecast({...event,league:'wrong'},id,at),null);
  assert.equal(minuteForecast(event,id,'2025-01-01T00:00Z').kind,'minute-gap');
  assert.equal(validation.leagues[id].verified,group.rows.filter(r=>r[6]).length);
  assert.equal(new Set(group.rows.map(r=>r[0])).size,group.rows.length);
  assert.ok(minuteHistory(id,event,false,at).clubs.every(c=>c.games.length>0),id);
  assert.equal(minuteTeam(id,home),minuteTeam(id,'fm-'+links[id][home][0]));
  assert.equal(validation.leagues[id].reported.comparison.improves,false);
 }
});
test('blocked refresh retains verified clocks, incomplete reports never become 0–0 starts',async()=>{
 const id='ita.3a',now=Date.parse('2026-12-13T01:00Z');
 const previous={lastSuccess:'2026-12-11T20:00Z',records:{old:['old']}};
 const failed=await checkMinuteResults(id,previous,now,async()=>{throw Error('403')});
 assert.ok(failed.error);
 assert.deepEqual(failed.records,previous.records);
 assert.equal(failed.lastSuccess,previous.lastSuccess);
 const missing=await checkMinuteResults(id,previous,now,async()=>({[id]:[m]}),async()=>new Response('',{status:403}));
 assert.equal(missing.records[m.id][6],null);
 assert.ok(missing.error);
 assert.equal(missing.lastSuccess,previous.lastSuccess);
 const success=await checkMinuteResults(id,missing,now,async()=>({[id]:[m]}),async()=>new Response('<script id="__NEXT_DATA__">'+JSON.stringify({props:{pageProps:report}})+'</script>'));
 assert.deepEqual(success.records[m.id][6],[['1',5]]);
 assert.equal(success.error,null);
});

test('a verified replacement schedule works without a ScoresTV request',async t=>{
 const {lowerResults}=await import('../dist/catalog/lower-results.mjs');
 const calls=[];
 const data={details:{id:8970,country:'FRA',gender:'male',selectedSeason:'2026/2027'},
  fixtures:{allMatches:Array.from({length:12},(_,i)=>({...m,id:String(1000+i)}))}};
 t.mock.method(globalThis,'fetch',async url=>{
  calls.push(url);
  if(!url.startsWith('https://www.fotmob.com/'))return new Response('',{status:403});
  return new Response('<script id="__NEXT_DATA__">'+JSON.stringify({props:{pageProps:data}})+'</script>');
 });
 const games=await lowerResults('fra.3',Date.parse('2026-12-13T00:00Z'));
 assert.equal(games.length,12);
 assert.equal(games[0].sourceName,'FotMob');
 assert.equal(calls.length,1);
});
