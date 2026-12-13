import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogResponse} from '../dist/catalog/api.mjs';
import {discoverCompetition,discoverSport,readFixtures,readIndex,inWindow} from '../dist/catalog/discovery.mjs';
import {matchesQuery,searchable,unionCatalog,mergeSchedules} from '../dist/catalog/library.mjs';
import {enrichCompetition,fallbackModelFixtures,majorSoccerAliases} from '../dist/catalog/models.mjs';

const index='https://1xbet-ph-mobi.com/en/line/basketball';
const canonical=url=>'<link rel="canonical" href="'+url.replace('1xbet-ph-mobi.com','ph1xbet.ph')+'">1xBet Philippines';
const now=Date.parse('2026-11-19T05:00:00Z'),stamp=new Date(now).toISOString();
const menu=(id,name,slug)=>({id,key:'g',name,countryId:4,sportId:3,sportNameForUrl:'basketball',gamesCount:2,
  countryName:'USA',champNameForUrl:id+'-'+slug,isDuelChamp:false});
const nba=menu(13589,'NBA','nba'),virtual=menu(123,'NBA 2K26','nba-2k26'),ncaa=menu(124789,'National Collegiate Athletic Association (NCAA)','national-collegiate-athletic-association-ncaa');
const html=canonical(index)+JSON.stringify([nba,virtual,ncaa]);
const url=index+'/13589-nba', fixtureUrl=url+'/115-sample';
const schema={ '@type':'SportsEvent',url:fixtureUrl,startDate:'2026-11-20T01:00:00Z',
  organizer:{name:'NBA',sport:'Basketball'},homeTeam:{name:'Los Angeles Lakers'},awayTeam:{name:'Golden State Warriors'} };
const gamePage=row=>canonical(url)+'<script type="application/ld+json">'+JSON.stringify(row)+'</script>';

test('discovers exact league pages and excludes simulations and expired games',()=>{
  const {rows,excluded}=readIndex(html,'basketball',stamp);
  assert.deepEqual(rows.map(c=>c.name),['NBA',ncaa.name]);
  assert.equal(excluded[0].name,'NBA 2K26');
  assert.equal(readFixtures(gamePage(schema),rows[0],now).length,1);
  assert.equal(readFixtures(gamePage({...schema,organizer:{name:'NBA 2K26',sport:'Basketball'}}),rows[0],now).length,0);
  assert.equal(readFixtures(gamePage({...schema,startDate:'2026-11-19T04:00:00Z'}),rows[0],now).length,0);
  assert.ok(inWindow('2026-11-26T15:59:59Z',now));
  assert.ok(!inWindow('2026-11-26T16:00:00Z',now));
  assert.ok(matchesQuery(searchable('Golden State Warriors','Los Angeles Lakers'),'LA Lakers vs GSW'));
});

test('board fetch failures retain prior evidence without restamping it',async()=>{
  const c=readIndex(html,'basketball',stamp).rows[0];
  const previous=[{...c,fixtures:readFixtures(gamePage(schema),c,now),checkedAt:stamp}];
  const result=await discoverSport('basketball',{previous,now:now+60000,fetcher:async()=>new Response(null,{status:302,headers:{location:'https://outside.example/en/line/basketball'}})});
  assert.equal(result.ok,false);
  assert.equal(result.competitions[0].checkedAt,stamp);
  assert.equal(result.competitions[0].fixtures.length,1);
  const dormant={...previous[0],listed:false,indexedAt:new Date(now+60000).toISOString(),fixtures:[]};
  assert.deepEqual(unionCatalog(previous,[dormant])[0].fixtures,[]);
});

test('new-league predictions require the same competition, teams and scheduled start',()=>{
  const c={...readIndex(html,'basketball',stamp).rows[1],fixtures:[
    {home:'Alpha',away:'Beta',start:schema.startDate},
    {home:'Alpha U21',away:'Beta',start:schema.startDate},
    {home:'Alpha',away:'Beta',start:'2026-11-21T01:00:00Z'}]};
  const projection={home:85,away:81,probability:{home:.6,away:.4}};
  const model={profiles:{'ncaa-basketball':{fixtures:[{home:{name:'Alpha'},away:{name:'Beta'},start:schema.startDate,projection}]}}};
  assert.deepEqual(enrichCompetition(c,model).fixtures.map(f=>f.projection),[projection,undefined,undefined]);
});

test('major-league schedules merge into the exact board fixture across aliases and a league rename',()=>{
  const url='https://1xbet-ph-mobi.com/en/line/football/3007689-portugal-liga-portugal';
  const comp={id:'ph-soccer-3007689',name:'Portugal. Liga Portugal',sport:'soccer',url,fixtures:[
    {id:'book-123',home:'Sporting Clube de Portugal',away:'SL Benfica',start:schema.startDate}
  ]};
  assert.ok(majorSoccerAliases.get(comp.id).includes('Primeira Liga'));
  const projection={home:2,away:1,probability:{home:.53,draw:.25,away:.22},sources:[{url:'https://www.espn.com/soccer/'}]};
  const data={profiles:{'por.1':{id:'por.1',fixtures:[
    {id:'espn-123',home:{name:'Sporting CP'},away:{name:'Benfica',aliases:['SL Benfica']},start:schema.startDate,projection}
  ]}}};
  const fallback=fallbackModelFixtures(comp,data);
  assert.equal(fallback[0].independent,true);
  const enriched=enrichCompetition(comp,data);
  assert.deepEqual(mergeSchedules(enriched,fallback),enriched.fixtures);
  assert.equal(enriched.fixtures[0].projection,projection);
  assert.equal(fallbackModelFixtures({...comp,name:'Portugal. Primeira Liga U21',url:url.replace('3007689','123')},data).length,0);
});

test('opening an exact league returns an honest upstream failure and preserves saved evidence',async()=>{
  const request=new Request('https://formline.test/api/catalog/basketball/ph-basketball-13589');
  const calls=[];
  const redirect=async url=>{
    calls.push(new URL(url).pathname);
    return new Response(null,{status:302,headers:{location:'https://outside.example/en/line/basketball/13589-nba'}});
  };
  const first=await catalogResponse(request,{},undefined,redirect);
  const result=await first.json();
  assert.equal(first.status,503);
  assert.equal(result.ok,false);
  assert.match(result.error,/Redirect outside verified Philippine listing/);
  assert.equal(result.competition.id,'ph-basketball-13589');
  assert.ok(Date.parse(result.lastSuccessAt)<Date.parse(result.attemptedAt));
  assert.equal(result.lastSuccessAt,result.competition.checkedAt);
  assert.ok(first.headers.get('Retry-After')>0);
  assert.ok(calls.length>0&&calls.every(path=>path==='/en/line/basketball/13589-nba'));
  const initialCalls=calls.length;
  const second=await catalogResponse(request,{},undefined,redirect);
  assert.equal((await second.json()).attemptedAt,result.attemptedAt);
  assert.equal(calls.length,initialCalls);
});

test('verified pagination uses stable event IDs and omits cancelled fixtures',async()=>{
  const comp=readIndex(html,'basketball',stamp).rows[0];
  const updated={...schema,startDate:'2026-11-20T04:00:00Z',eventStatus:'https://schema.org/EventRescheduled'};
  const canceled={...schema,url:url+'/116-canceled',eventStatus:'https://schema.org/EventCancelled'};
  const last={...schema,url:url+'/117-final',startDate:'2026-11-22T01:00:00Z'};
  const pages=[
    gamePage([schema,{...canceled,eventStatus:'https://schema.org/EventScheduled'}])+'<link rel="next" href="?page=2">',
    gamePage([updated,canceled,last])+'<a rel="next" href="https://outside.example/next">Next</a>'
  ];
  const snapshot=await discoverCompetition(comp,{now,fetcher:async u=>new Response(pages[new URL(u).search?1:0])});
  assert.equal(snapshot.pagesChecked,2);
  assert.deepEqual(snapshot.fixtures.map(f=>[f.id,f.start]),[['ph-event-115','2026-11-20T04:00:00.000Z'],['ph-event-117','2026-11-22T01:00:00.000Z']]);
  const {home,away,start}=snapshot.unavailable[0];
  assert.deepEqual(mergeSchedules(snapshot,[{id:'espn-116',home,away,start}]),snapshot.fixtures);
  await assert.rejects(discoverCompetition(comp,{now,maxPages:1,fetcher:async()=>new Response(pages[0])}),/pagination incomplete/);
});

test('a league on a later directory page is returned and a partial directory never empties it',async()=>{
  const next=index+'?page=2';
  const later=menu(2579643,'Mexico. CIBAPAC','mexico-cibapac');
  const first=canonical(index)+JSON.stringify([nba])+'<a rel="next" href="?page=2">More competitions</a>';
  const second=canonical(index)+JSON.stringify([later]);
  let fail=false;
  const fetcher=async u=>u===index?new Response(first):u===next&&!fail?new Response(second):new Response(null,{status:502});
  const complete=await discoverSport('basketball',{now,maxPages:0,fetcher});
  assert.equal(complete.pagesChecked,2);
  const c=complete.competitions.find(r=>r.name===later.name);
  assert.equal(c.id,'ph-basketball-2579643');
  fail=true;
  const f={id:'ph-event-47',home:'Frayles de Guasave',away:'Serpientes Tijuana',start:schema.startDate};
  const saved={...c,checkedAt:stamp,fixtures:[f]};
  const partial=await discoverSport('basketball',{now:now+60000,maxPages:0,previous:[saved],fetcher});
  assert.equal(partial.ok,false);
  assert.equal(partial.directoryCoverage,'unknown');
  assert.equal(partial.checkedAt,null);
  assert.deepEqual(partial.competitions.find(r=>r.id===c.id),saved);
});

test('the mobile fixture feed supplies games beyond the structured-data preview',async()=>{
  const {isDuelChamp,...entry}=nba;
  const published={...entry,menuSection:2,gamesCount:5,isDuelChamp};
  const [c]=readIndex(canonical(index)+JSON.stringify([published]),'basketball',stamp).rows;
  const event=(id,name,time)=>({constId:id,mainConstId:id,startTs:Date.parse(time)/1000,menuSection:2,
    sport:{id:3},liga:{id:13589,name:'NBA'},opponent1:{fullName:name,opps:[{name}]},opponent2:{fullName:'Golden State Warriors'}});
  const derivative=(id,home,away)=>({...event(id,home,schema.startDate),opponent2:{fullName:away}});
  const fixtures=[event(115,'Los Angeles Lakers',schema.startDate),derivative(118,'Home','Away'),derivative(119,'Home (Special bets)','Away (Special bets)'),
    event(116,'Denver Nuggets','2026-11-26T15:59:59Z'),event(117,'Boston Celtics','2026-11-26T16:00:00Z')];
  const fetcher=async u=>new URL(u).pathname.includes('/games1x2')?Response.json(fixtures):new Response(gamePage(schema));
  const result=await discoverCompetition(c,{now,fetcher});
  assert.equal(result.fixtureCoverage,'complete');
  assert.deepEqual(result.fixtures.map(f=>f.id),['ph-event-115','ph-event-116']);
  assert.equal(result.fixtures[0].url,fixtureUrl);
  const previous={...c,listedGames:5,lastSuccessAt:stamp,fixtures:result.fixtures};
  fixtures.pop();
  fixtures.pop();
  const partial=await discoverCompetition(previous,{now:now+60000,fetcher});
  assert.equal(partial.fixtureCoverage,'unknown');
  assert.equal(partial.lastSuccessAt,stamp);
  assert.deepEqual(partial.fixtures[1],result.fixtures[1]);
});
