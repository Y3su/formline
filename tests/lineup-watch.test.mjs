import test from 'node:test';
import assert from 'node:assert/strict';
import {checkLineupWatch,guardianBlock,mergeWatch,openingUpdates,watchProvider} from '../dist/live/lineup-watch.mjs';
import {apiResponse} from '../dist/live/api.mjs';
import {contextFeed,schedule} from '../dist/live/feed.mjs';
import {computeProjection} from '../dist/live/projection.mjs';
import {reportChanges} from '../dist/live/pregame.mjs';
import {watchPanel} from '../dist/live/opening-goal-panel.mjs';
import {uefaFixture} from '../dist/live/player-sources.mjs';
import archive from '../dist/data/lineup-archive.json' with {type:'json'};

const record=archive.sheets.find(s=>s.key==='401879209');
const event={id:'espn-epl-401879209',sport:'soccer',league:'EPL',providerId:record.key,start:record.start,
 home:{id:record.home,name:'Tottenham Hotspur'},away:{id:record.away,name:'Arsenal'},source:{name:'Fixture',url:'https://www.premierleague.com/'}};
const kick=Date.parse(event.start),now=()=>kick-3000000,stamp=new Date(now()).toISOString();
const url=record.url.split('?')[0];
const blog=(names=record.players,edit=Date.parse(record.modified))=>JSON.stringify({
 id:record.url.slice(-24),elements:names.map((team,i)=>({html:'<p><strong>'+(i?'Arsenal':'Tottenham')+' (4-2-3-1)</strong> '+team.join(', ')+'</p>'})),
 blockCreatedOn:Date.parse(record.published),blockFirstPublished:Date.parse(record.published),blockLastUpdated:edit});
const fixture=(start=event.start)=>JSON.stringify({tag:'football/premierleague',name:'Premier League',nation:'English',
 matches:[{kind:'Fixture',homeTeam:event.home,awayTeam:event.away,dateTimeISOString:start,paId:'123'}]});
const get=async path=>({at:stamp,value:path.endsWith('/fixtures')?fixture():path.endsWith('/all')?'<a href="'+url+'">Report</a>':blog()});
test('monitor checks only the pregame window, with exact schedule, both teams and 22 distinct starters',async()=>{
 const watch=await checkLineupWatch(event,{get,now});
 assert.equal(watch.status,'published');
 assert.deepEqual(watch.report.names,record.players);
 assert.equal(watch.report.sourceUpdatedAt,record.modified);
 assert.equal(watch.report.observedAt,stamp);
 assert.equal(watch.report.source.url,record.url);
 assert.equal(watchProvider({...event,providerFeed:'soccer.ita.1'}),null);
 const never=()=>assert.fail('out-of-window fetch');
 assert.equal((await checkLineupWatch(event,{get:never,now:()=>kick-5400001})).status,'scheduled');
 assert.equal(await checkLineupWatch(event,{get:never,now:()=>kick}),null);
 assert.equal((await checkLineupWatch({...event,start:new Date(kick+60000).toISOString()},{get,now})).status,'failed');
 assert.equal((await checkLineupWatch({...event,home:event.away,away:event.home},{get,now})).status,'failed');
 assert.equal(guardianBlock(blog([record.players[0].slice(1),record.players[1]]),event,url,stamp),null);
 assert.equal(guardianBlock(blog().replace('Tottenham','Predicted XI Tottenham'),event,url,stamp),null);
 assert.equal(guardianBlock(blog(record.players,kick),event,url,stamp),null);
 assert.equal(guardianBlock(blog(),event,url,record.published),null);
});
test('same fixture keeps first observation through retries, changes create fresh evidence and kickoffs stay separate',async()=>{
 const w=await checkLineupWatch(event,{get,now});
 const failed=await checkLineupWatch(event,{get:async()=>{throw Error('HTTP 503')},now});
 assert.equal(mergeWatch(w,failed).report,w.report);
 assert.equal(mergeWatch(w,failed).status,'failed');
 assert.equal(mergeWatch(w,{...failed,key:'moved'}).report,undefined);
 const newer=structuredClone(w);
 newer.report.observedAt=new Date(now()+50000).toISOString();
 newer.report.sourceUpdatedAt=stamp;
 assert.equal(mergeWatch(w,newer).report.observedAt,w.report.observedAt);
 assert.equal(mergeWatch(w,newer).report.sourceUpdatedAt,stamp);
 newer.report.names[0][0]='Replacement';
 assert.equal(mergeWatch(w,newer).report,newer.report);
 assert.equal(mergeWatch(newer,w).report,newer.report);
 assert.equal(openingUpdates(event,[],w,event.start).length,0);
 assert.equal(openingUpdates(event,[],w,record.published).length,0);
 const official={side:'away',type:'lineup',confirmed:true,officialSheet:true};
 const rows=openingUpdates(event,[official],w,stamp);
 assert.equal(rows.length,2);
 assert.ok(rows.includes(official));
 assert.equal(rows.find(r=>r.side==='home').confirmed,false);
});
test('summary outage uses the previous verified context with fresh news only for the same game',async t=>{
 t.mock.method(Date,'now',now);
 const watch=await checkLineupWatch(event,{get,now});
 const cached={event,checkedAt:record.published,gaps:[],updates:[],history:[]};
 const read=previous=>contextFeed(event,[],async()=>{throw Error('Outage')},now(),async()=>previous,async()=>watch,async()=>null);
 const result=await read(cached);
 assert.equal(result.summaryAt,record.published);
 assert.equal(result.lineupWatch.report.source.url,record.url);
 await assert.rejects(read({...cached,event:{...event,start:record.published}}),/Outage/);
});

test('a daily scoreboard failure does not block the monthly Premier League view',async()=>{
 const now=Date.parse('2026-12-13T06:15Z');
 const fixture={id:'9',uid:'s:600~l:700~e:9',date:'2026-12-13T14:00Z',status:{type:{state:'pre',name:'STATUS_SCHEDULED'}},
   competitors:[{id:'1',homeAway:'home',team:{displayName:'Arsenal'}},{id:'2',homeAway:'away',team:{displayName:'AFC Bournemouth'}}]};
 const data=await schedule('EPL',async link=>{
   if(!link.includes('202612&limit=1000'))throw Error('Daily scoreboard unavailable');
   return {leagues:[{slug:'eng.1'}],events:[{competitions:[fixture]}]};
 },now);
 assert.equal(data.events[0].providerId,'9');
});

test('a complete schedule outage retains dated games and still runs the pregame monitor',async t=>{
 const moment=Date.parse('2026-12-13T13:00Z');
 t.mock.method(Date,'now',()=>moment);
 t.mock.method(globalThis,'fetch',async()=>{throw Error('Offline')});
 const get=async route=>(await apiResponse(new Request('https://example.org/api/'+route))).json();
 const listing=await get('schedule/EPL');
 assert.equal(listing.fallback,true);
 assert.ok(listing.events.every(e=>Date.parse(e.start)>moment));
 const data=await get('context/EPL/401878746');
 assert.equal(data.event.home.name,'Arsenal');
 assert.ok(Date.parse(data.summaryAt)<moment);
 assert.equal(data.lineupWatch.status,'failed');
 assert.equal(data.lineupWatch.report,undefined);
});

test('UEFA directory is scoped to each competition and season and rejects reversed teams',async()=>{
 for(const [catalog,competition] of [['118587',1],['118593',14],['2252762',2019]]){
  const e={...event,league:'ph-soccer-'+catalog};
  const id={1:'uefa.champions',14:'uefa.europa',2019:'uefa.europa.conf'}[competition];
  const read=async link=>{
   assert.ok(link.includes('competitionId='+competition+'&seasonYear=2027'));
   return {value:[{id:'552',competition:{id:competition},seasonYear:2027,homeTeam:e.home,awayTeam:e.away,kickOffTime:{dateTime:e.start}}]};
  };
  assert.equal((await uefaFixture(e,id,read)).id,'552');
  await assert.rejects(uefaFixture({...e,home:e.away,away:e.home},id,read));
 }
});
test('replaying a lineup arrival updates only the experimental five-minute forecast and emits one change',async t=>{
 const w=await checkLineupWatch(event,{get,now});
 // Move the fixture clock forward to exercise the live code with the committed prior-results snapshot.
 const offset=8*86400000;
 const shift=x=>new Date(Date.parse(x)+offset).toISOString();
 const upcoming={...event,start:shift(event.start)};
 w.key=w.key.replace(String(Date.parse(event.start)),String(Date.parse(upcoming.start)));
 for(const key of ['observedAt','publishedAt','sourceUpdatedAt'])w.report[key]=shift(w.report[key]);
 const checkedAt=shift(stamp);
 t.mock.method(Date,'now',()=>Date.parse(checkedAt)+60000);
 const data={event:upcoming,checkedAt,updates:[],history:[],sources:[upcoming.source]};
 const first=computeProjection(data),second=computeProjection({...data,lineupWatch:w});
 assert.ok(second.forecast.openingGoal.pressure.clubs.every(c=>c.xi==='Reported'&&c.matched>=6));
 assert.notEqual(second.forecast.openingGoal.pressure.yes,first.forecast.openingGoal.pressure.yes);
 assert.equal(second.forecast.openingGoal.yes,first.forecast.openingGoal.yes);
 assert.deepEqual(second.forecast.probability,first.forecast.probability);
 assert.notEqual(first.signature,second.signature);
 assert.equal(reportChanges(first,second).find(r=>r.row.type==='opening-lineup').keyChange,true);
 assert.equal(reportChanges(second,second).length,0);
 const official=openingUpdates(upcoming,[],w,checkedAt).map((u,i)=>({...u,id:'official-'+i,pressXI:false,confirmed:true,officialSheet:true,
   source:{name:'League',url:'https://www.premierleague.com/'},players:second.forecast.openingGoal.pressure.clubs[i].names.map(name=>({name,id:name,starter:true}))}));
 const third=computeProjection({...data,lineupWatch:w,updates:official});
 assert.ok(third.forecast.openingGoal.pressure.clubs.every(c=>c.xi==='Confirmed'&&c.source===official[0].source.url));
 assert.match(watchPanel(upcoming,second.forecast.openingGoal,second,[second]),/Reported XIs/);
});
