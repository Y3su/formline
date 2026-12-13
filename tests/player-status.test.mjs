import assert from 'node:assert/strict';
import {test} from 'node:test';
import {checkPlayers,fetchPlayerSource,parseUefaPreview,premierRoster,portugalSheet,uefaSheet} from '../dist/live/player-sources.mjs';
import {findPlayer,mergePlayerChecks,officialLineups,playerGroups} from '../dist/live/player-status.mjs';
import {currentReports} from '../dist/live/pregame.mjs';
import {forecastLineups,playerStatusPanel} from '../dist/live/player-status-panel.mjs';
import {hero} from '../dist/views.mjs';
import {clubArticleUpdates} from '../dist/live/club-news.mjs';

const early='2026-12-08T17:01:00Z', late='2026-12-08T17:39:00Z';
const source={name:'Official competition',url:'https://www.uefa.com/'};
const starters=Array.from({length:11},(_,i)=>({id:String(i+1),name:'Starter '+(i+1),starter:true}));
const bench={id:'12',name:'Bench Player',starter:false};
const registered={id:'13',name:'Registered Player'};
const injured={id:'14',name:'Injured Player'};
const squad={verified:true,scope:'Published competition squad',source,observedAt:early,players:[...starters,bench,registered,injured]};
const published={source,observedAt:early,complete:true,players:[...starters,bench]};
const report=(player,status,overrides={})=>({id:player+status,player,side:'home',type:'availability',
  confirmed:true,gameSpecific:true,status,source,at:early,observedAt:early,...overrides});
const event={id:'example',sport:'soccer',league:'ph-soccer-118587',start:'2026-12-08T17:45:00Z',
  home:{id:'20',name:'Home club'},away:{id:'21',name:'Away club'}};
const find=(rows,name)=>rows.find(p=>p.name===name);

test('full published rosters are searchable before the team sheet and each status requires its own evidence',()=>{
  const rows=playerGroups({roster:squad},[report('Bench Player','in'),report('Injured Player','out'),
    report('Starter 1','out',{confirmed:false,gameSpecific:false})]);
  assert.equal(find(rows,'Bench Player').group,'available');
  assert.equal(find(rows,'Injured Player').group,'out');
  assert.equal(find(rows,'Starter 1').group,'unconfirmed');
  assert.equal(find(rows,'Registered Player').group,'unknown');
  const projected={type:'lineup',confirmed:false,source,at:early,players:[...starters,{...bench,starter:false}]};
  assert.equal(find(playerGroups({roster:squad},[projected]),'Starter 1').group,'unconfirmed');
  assert.equal(find(playerGroups({roster:squad},[projected]),'Bench Player').group,'unknown');
});

test('complete official sheets distinguish starters, named substitutes, ruled out and omitted players',()=>{
  const rows=playerGroups({roster:squad,sheet:published},[report('Injured Player','out')]);
  assert.equal(find(rows,'Starter 1').group,'starter');
  assert.equal(find(rows,'Bench Player').group,'bench');
  assert.equal(find(rows,'Registered Player').group,'omitted');
  assert.equal(find(rows,'Registered Player').reason,'Reason unreported');
  assert.equal(find(rows,'Injured Player').group,'out');
  const partial={...published,complete:false,players:starters};
  assert.equal(find(playerGroups({roster:squad,sheet:partial}),'Bench Player').group,'unknown');
  assert.equal(find(playerGroups({roster:{...squad,verified:false},sheet:published}),'Registered Player').group,'unknown');
});

test('conflicting match reports show both sources and an explicit later resolution can supersede them',()=>{
  const both=[report('Registered Player','in'),report('Registered Player','out',{source:{name:'Coach',url:'https://example.org/report'}})];
  const disputed=find(playerGroups({roster:squad},both),'Registered Player');
  assert.equal(disputed.group,'unconfirmed');
  assert.equal(disputed.sources.length,2);
  const resolved=report('Registered Player','out',{source:both[1].source,observedAt:late,sourceUpdatedAt:late,resolvesConflict:true});
  assert.equal(find(playerGroups({roster:squad},[...both,resolved]),'Registered Player').group,'out');
  assert.equal(find(playerGroups({roster:squad,sheet:published},[report('Starter 1','out',{observedAt:late,sourceUpdatedAt:late,
    source:{name:'Coach',url:'https://example.org/report'}})]),'Starter 1').group,'unconfirmed');
});

test('a warm-up swap keeps old and new roles through a failed recheck and preserves the verified XI',()=>{
  const revised={...published,observedAt:late,players:[{...starters[0],starter:false},...starters.slice(1),{...bench,starter:true}]};
  const check={status:'published',lastSuccessAt:early};
  const initial={home:{roster:squad,sheet:published,rosterCheck:check,sheetCheck:check}};
  const update={home:{...initial.home,sheet:revised,sheetCheck:{...check,lastSuccessAt:late}}};
  const merged=mergePlayerChecks(initial,update);
  const stale=mergePlayerChecks(merged,{home:{roster:null,sheet:null,rosterCheck:{status:'failed'},sheetCheck:{status:'failed'}}});
  assert.equal(stale.home.sheet.observedAt,late);
  assert.equal(stale.home.sheetCheck.lastSuccessAt,late);
  assert.equal(stale.home.previousSheet.observedAt,early);
  const rows=playerGroups(stale.home,[],stale.home.previousSheet);
  assert.deepEqual(find(rows,'Bench Player').change,{from:'Named substitute',to:'Starter',at:late});
  const official=officialLineups(event,stale);
  assert.equal(official[0].players.filter(p=>p.starter).length,11);
  const projection={...official[0],officialSheet:false,observedAt:event.start,players:published.players};
  assert.equal(currentReports(official,[projection])[0].players.find(p=>p.id==='12').starter,true);
  assert.match(playerStatusPanel(event,{playerChecks:stale,checkedAt:late},[],late),/Team-sheet check failed/);
  assert.match(playerStatusPanel(event,{playerChecks:stale,checkedAt:late}),/Named substitute → Starter/);
});

test('the source adapters require the right team and distinguish partial, pending and official lists',()=>{
  const english='<h1>2026/27 Premier League squad lists</h1><h5>Home club</h5>'+
    '<p><strong>25 Squad players<br /></strong>Senior, Player</p>'+
    '<p><strong>U21 players (Contract and Scholars)<br /></strong>Youth, Player*</p>';
  assert.deepEqual(premierRoster(english,event.home,2026,early).players.map(p=>p.name),['Player Senior','Player Youth']);
  assert.throws(()=>premierRoster(english,event.away,2026,early),/not found/);
  assert.equal(findPlayer([{name:'Alexander Chuka Iwobi'}],{name:'Alex Iwobi',aliases:['Alexander Chuka Iwobi']}).name,'Alexander Chuka Iwobi');
  const pt={home:{external_id:'20'},away:{external_id:'21'}};
  assert.equal(portugalSheet({at:early,value:{homeTeamId:'20'}},pt,'home',source),null);
  const participants=published.players.map(p=>({externalId:p.id,name:p.name,intervenientTypeId:p.starter?1:2}));
  assert.equal(portugalSheet({at:early,value:{homeTeamId:'20',homeTeamParticipants:participants}},pt,'home',source).complete,true);
  assert.throws(()=>portugalSheet({at:early,value:{homeTeamId:'99',homeTeamParticipants:participants}},pt,'home',source),/identity/);
  const team={team:{id:'20'},field:starters.map(p=>({player:{id:p.id,internationalName:p.name}})),bench:[]};
  const u={id:'55',home:{id:'20'}};
  assert.equal(uefaSheet({at:early,value:{matchId:'55',lineupStatus:'NOT_AVAILABLE'}},u,'home',source),null);
  assert.equal(uefaSheet({at:early,value:{matchId:'55',lineupStatus:'TACTICAL_AVAILABLE',homeTeam:team}},u,'home',source).complete,true);
  assert.throws(()=>uefaSheet({at:early,value:{matchId:'99',lineupStatus:'TACTICAL_AVAILABLE',homeTeam:team}},u,'home',source),/identity/);
});

test('a club report can clear one player and rule another out in the same sentence',()=>{
  const article={title:'Team news for Away club in the Champions League on 8 December',
    body:'Alex Smith is available, but Morgan Jones is out with a knee injury.',publishedAt:early,url:'https://example.org/team-news'};
  const reports=clubArticleUpdates(event,'home',article,[{name:'Alex Smith'},{name:'Morgan Jones'}],late);
  assert.deepEqual(reports.map(r=>[r.player,r.status]),[['Alex Smith','in'],['Morgan Jones','out']]);
});

test('player requests use Worker-supported redirect handling and reject another origin',async()=>{
  const visited=[];
  const get=async(url,options)=>{
    assert.equal(options.redirect,'manual');
    visited.push(url);
    return url.endsWith('/old') ? Response.redirect('https://example.com/new') : Response.json({ok:true});
  };
  assert.deepEqual(await (await fetchPlayerSource('https://example.com/old',{},get)).json(),{ok:true});
  assert.deepEqual(visited,['https://example.com/old','https://example.com/new']);
  await assert.rejects(fetchPlayerSource('https://example.com/old',{},async()=>Response.redirect('https://other.example/')),/outside/);
});

test('a Premier League roster outage retains the dated official registrations',async()=>{
  const fixture={...event,league:'EPL',start:'2026-12-12T15:00:00Z',
    home:{id:'370',name:'Fulham'},away:{id:'337',name:'Brentford'}};
  const now=Date.parse('2026-12-10T10:00:00Z');
  const teams=await checkPlayers(fixture,{get:async()=>{throw Error('HTTP 503');},now:()=>now});
  assert.ok(teams.home.roster.verified&&teams.home.roster.players.length>30);
  assert.equal(teams.away.rosterCheck.status,'partial');
  assert.equal(teams.away.rosterCheck.lastSuccessAt,teams.away.roster.observedAt);
  assert.ok(Date.parse(teams.away.roster.observedAt)<now);
  assert.equal(teams.away.sheetCheck.status,'failed');
});

test('Forecasts shows confirmed and projected starters immediately after the score and preserves per-team status',()=>{
  const preview={source:{name:'UEFA preview',url:'https://www.uefa.com/'},observedAt:early,starters:starters.map(x=>x.name),
    absences:[registered.name]};
  const lineup=forecastLineups(event,{playerChecks:{home:{roster:squad,sheet:published},
    away:{roster:squad,preview}}});
  assert.match(lineup,/Home club<\/h3>.*Confirmed starters/);
  assert.match(lineup,/Away club<\/h3>.*Projected · unconfirmed/);
  assert.match(lineup,/Reported out<\/strong> · Registered Player/);
  assert.match(forecastLineups(event),/Lineup pending/);
  const markup=hero(event,'Pregame',{probability:{home:.4,draw:.3,away:.3},total:2.1,totals:{2.5:.4},
    expected:{home:1.1,away:1},scores:[{home:1,away:1,p:.12}]},{lineups:lineup});
  assert.ok(markup.indexOf('soccer-goals')<markup.indexOf('forecast-lineups'));
  assert.ok(markup.indexOf('forecast-lineups')<markup.indexOf('prob-lines'));
});

test('UEFA editorial names belong to the exact fixture and remain projected',()=>{
  const url='https://www.uefa.com/uefachampionsleague/news/example/';
  const html='<meta property="article:modified_time" content="2026-12-08T15:00:00">'+
    '<h4><a href="https://www.uefa.com/uefachampionsleague/match/55--home-vs-away/">Fixture</a></h4>'+
    '<p><b>Home club</b>: '+starters.map(p=>p.name).join(', ')+'<br/><b>Out</b>: Bench Player (injury)</p>'+
    '<p><b>Away club</b>: '+starters.map(p=>p.name).join(', ')+'<br/><b>Out</b>: None</p>';
  const data={at:early,value:html};
  const preview=parseUefaPreview(data,{...event,id:'55'},url);
  assert.equal(preview.home.starters.length,11);
  assert.deepEqual(preview.home.absences,['Bench Player']);
  assert.deepEqual(preview.away.absences,[]);
  assert.equal(parseUefaPreview(data,{...event,id:'56'},url),null);
});
