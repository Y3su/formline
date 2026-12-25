import test from 'node:test';
import assert from 'node:assert/strict';
import {australianReport,leagueURL} from '../scripts/xi-official.mjs';
import {matchEvidence} from '../dist/live/xi-evidence.mjs';
import {pregamePanel} from '../dist/live/pregame-panel.mjs';
const at='2026-12-28T05:00:00Z',start='2026-12-28T06:00:00Z';
const g={home:'Western Sydney ',away:'Canberra United',start,code:'aus.w.1'};
const m={competition:{code:'ALW',id:'9p3nnxhdjahfn8qswpzy8oyc3'},home:{id:'a',name:'Western Sydney Wanderers'},away:{id:'b',name:g.away},kickoff:start,status:'scheduled',id:'game'};
const p={meta:{authority:'confirmed',matchId:'game',lastUpdated:at},data:['b','a'].map(teamId=>({teamId,players:Array.from({length:11},(_,i)=>({name:teamId+i,isStarter:true,id:teamId+i}))}))};
test('official ALW sheet verifies match, team order and time, rejects duplicate players and the men’s doubleheader',()=>{
 const parse=(match,sheet)=>australianReport(g,leagueURL(g),'game',match,sheet,at);
 assert.equal(parse(m,p).names[0][0],'a0');
 assert.throws(()=>parse({...m,competition:{...m.competition,code:'ALM'}},p));
 assert.throws(()=>parse({...m,kickoff:at},p));
 assert.equal(parse(m,{...p,meta:{...p.meta,authority:null}}),undefined);
 const q=structuredClone(p);q.data[0].players[1].id='a0';assert.ok(!parse(m,q));
});
test('matchup shows saved trial preview separately from scheduled checks and excludes other fixtures',()=>{
 const event={sport:'soccer',providerFeed:'soccer/aus.w.1',providerId:'1',home:{id:'2'},away:{id:'3'},start};
 const id='aus.w.1:1:2:3:'+Date.parse(start);
 const state={records:{[id]:{predicted:{source:'ScoutingStats',kind:'predicted',at,url:'https://scoutingstats.ai/test'}}},checks:{[id]:{at,evidence:[{name:'ESPN',status:'pending',at}]}}};
 const lineupEvidence=matchEvidence(event,state);
 for(const patch of [{providerId:'2'},{start:at},{providerFeed:'soccer/aus.1'},{home:event.away,away:event.home}])assert.equal(matchEvidence({...event,...patch},state),undefined);
 const html=pregamePanel(event,[],{checkedAt:at,lineupEvidence,lineupWatch:{source:{name:'FotMob'},status:'scheduled'}});
 for(const term of ['ScoutingStats','ESPN','FotMob','Lineup trial','Projected XI','Lineup unconfirmed','PHT'])assert.ok(html.includes(term),term);
});
import {totalOver} from '../scripts/xi-totalover.mjs';
test('TotalOver requires the same fixture identifier, correct sides and 22 different players',async()=>{
 const g={code:'afc.champions',home:'One',away:'Two',start,savedPreview:'https://scoutingstats.ai/afc-champions-league-elite/one-v-two/55'};
 const team=(name,id)=>({name,id,predictedLineup:[{type:{developer_name:'PREDICTED_LINEUP'},players:Array.from({length:11},(_,j)=>({player_name:name+j,player:{id:20*id+j}}))}]});
 const match={id:123,externalId:55,league:{id:88,name:'AFC Champions League Elite'},is_deleted:0,starting_at:start,state:{state:'NS'},teamHome:team('One',1),teamAway:team('Two',2)};
 const get=async url=>({at,value:url.includes('/matches/')?'<a href="/football/match/one-vs-two-2026-12-28-123">':'<script>self.__next_f.push('+JSON.stringify([1,JSON.stringify({match})])+')</script>'});
 assert.equal((await totalOver(g,get)).report.kind,'predicted');
 match.externalId=56;
 await assert.rejects(totalOver(g,get));
 match.externalId=55;match.teamAway.predictedLineup[0].players[1].player.id=20;
 assert.ok(!(await totalOver(g,get)).report);
});
import {ninjaReport} from '../scripts/xi-ninja.mjs';
test('NinjaScore must explicitly project this ALW match and never counts as a confirmed team sheet',()=>{
 const url='https://ninjascore.com/match/one-w-two-w-11';
 const match={start,home:'One',away:'Two',code:'aus.w.1'};
 const event={'@type':'SportsEvent',url,sport:'Soccer',eventStatus:'https://schema.org/EventScheduled',startDate:start,
  homeTeam:{name:'One W'},awayTeam:{name:'Two W'},organizer:{url:'https://ninjascore.com/league/a-league-women-245'}};
 const html='<script type="application/ld+json">'+JSON.stringify(event)+'</script><span class="ns-probable__badge">Our projection</span>'+
 ['One W','Two W'].map(n=>'<ul class="ns-lineup__list" aria-label="'+n+': Starting XI">'+
 Array.from({length:11},(_,i)=>'<li><span class="ns-lineup__player">'+n+i+'</span><span class="ns-lineup__pos">'+(i?'M':'G')+'</span></li>').join('')+'</ul>').join('');
 assert.equal(ninjaReport(match,html,url,at).kind,'predicted');
 for(const h of [html.replace('Our projection','Last lineup'),html.replace('One W0','One W1'),html.replace('women-245','men-34'),html.replace(start,at)])assert.ok(!ninjaReport(match,h,url,at));
});
