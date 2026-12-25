import test from 'node:test';
import assert from 'node:assert/strict';
import {addHistory,supplement,resolveNames} from '../dist/live/xi-history.mjs';
import {historyRow,linksFor} from '../scripts/xi-history.mjs';
import {belgianXI} from '../scripts/xi-belgium.mjs';
const now=Date.parse('2026-12-25T12:00Z'),iso=t=>new Date(t).toISOString(),at=iso(now),start=iso(now+86400000);
const teams=['11','22'],names=teams.map(t=>Array.from({length:11},(_,i)=>'Name S'+t+i));
const g={id:'match',start,teams,home:'Club Brugge',away:'Royal Charleroi SC',code:'bel.1',history:[{at,early:{yes:.1}}]};
const past=iso(now-86400000),status={utcTime:past,finished:true,reason:{short:'FT'},scoreStr:'1 - 0'};
const m={id:'111',home:{id:'11',name:'Club Brugge'},away:{id:'22',name:'Sporting Charleroi'},status};
const team=i=>({id:teams[i],starters:names[i].map((name,j)=>({id:i*11+j+1,name})),formation:'4-3-3'});
const p={general:{matchId:m.id,leagueId:40,homeTeam:m.home,awayTeam:m.away},header:{status},content:{
 lineup:{matchId:m.id,lineupType:'standard',homeTeam:team(0),awayTeam:team(1)},
 shotmap:{shots:[{id:'s',teamId:11,min:5,period:'FirstHalf',isFromInsideBox:true,playerId:1}]},
 stats:{Periods:{All:{stats:[{stats:[{key:'total_shots',stats:[1,0]}]}]}}}}};
test('only completed, reconciled shots by identified starters enter the archive',()=>{
 assert.deepEqual(historyRow(p,m,g.code,now).stats[0].shooters,['names110']);
 for(const change of [x=>x.content.lineup.homeTeam.starters.pop(),x=>x.content.lineup.lineupType='predicted',x=>x.content.shotmap.shots[0].playerId=23,x=>x.general.leagueId=99,x=>x.content.shotmap.shots.pop()]){
  const q=structuredClone(p);change(q);assert.ok(!historyRow(q,m,g.code,now));
 }
});
test('links require a unique same-time participant pair',()=>{
 const match={...m,status:{utcTime:start,started:false}};
 assert.equal(linksFor([g],[match]).length,1);
 assert.equal(linksFor([g],[match,match]).length,0);
 assert.equal(linksFor([g],[m]).length,0);
});
test('new evidence can unlock a later comparison, never rewrite a saved probability',()=>{
 const rows=Array.from({length:32},(_,i)=>({...historyRow(p,m,g.code,now),id:String(i+1),start:iso(now-(i+1)*86400000)}));
 const batch={code:g.code,links:[{id:g.id,fixture:'999',teams,start}],rows,tried:[]},index=new Map([[g.id,g]]);
 const d=addHistory({},batch,index,now),r={predicted:{saved:iso(now-30000),kind:'predicted',names}};
 assert.equal(addHistory(d,batch,index,now+20000).rows.length,32);
 assert.throws(()=>addHistory(d,{...batch,rows:[{...rows[0],start}]},index,now));
 assert.equal(resolveNames(names[0].with(0,'S110'),teams[0],d.rows)[0],'Name S110');
 supplement(g,r,d,now-1000);assert.ok(!r.predicted.estimate);
 supplement(g,r,d,now);assert.equal(r.predicted.estimate.historyAt,at);
 assert.equal(r.predicted.saved,iso(now-30000));
 const snapshot=structuredClone(r);
 supplement(g,r,d,now+20000);assert.deepEqual(r,snapshot);
 const late={predicted:{...r.predicted,estimate:null}};
 supplement(g,late,d,Date.parse(start));assert.ok(!late.predicted.estimate);
});
test('Belgian editorials stay predicted and require both teams, time and 22 unique player IDs',()=>{
 const html='Composition probable "sport":"Football" "organizer":{"@type":"SportsOrganization","name":"Pro League"} "eventStatus":"https://schema.org/EventScheduled" "dateModified":"'+at+'" "homeTeam":{"@type":"SportsTeam","name":"Club Brugge KV"},"awayTeam":{"@type":"SportsTeam","name":"RC Sporting Charleroi"},"startDate":"'+start+'"'+
 names.map((list,i)=>list.map((n,j)=>{const id='player-'+(i?'away':'home')+'-'+(11*i+j);return 'aria-label="'+n+' · short" href="#'+id+'" id="'+id+'"><dt>Poste</dt><dd>'+(j?'Milieu':'Gardien')+'</dd></details>'}).join('')).join('');
 const read=h=>belgianXI(g,h,'https://mediapronos.com/pronostic-brugge-charleroi-compo-probable-26-12/',at);
 assert.equal(read(html).kind,'predicted');
 assert.ok(!read(html.replace('Pro League','Other League')));
 assert.ok(!read(html.replace(start,past)));
 assert.ok(!read(html.replace('player-home-1"','player-home-0"')));
});
import {sportsXI,portugueseXI} from '../scripts/xi-more.mjs';
test('secondary Belgian lineup is tied to an exact directory ID and two complete formations',()=>{
 const id='1234',index='rel="#lineup1234" id="lineup1234"';
 const game={...g,home:'Anderlecht',away:'Sint-Truidense'};
 const html=['Anderlecht','Sint-Truiden'].map((n,i)=>'<h3><span>'+n+' Predicted Lineup</span> <span class="lineups-toggle-formation">4-4-2</span></h3>class="lineups-'+(i?'away':'home reverse')+'">'+[1,4,4,2].map((count,j)=>'<div class="players-line">'+Array.from({length:count},(_,k)=>'<span class="player-name">Player'+i+j+k+'</span>').join('')).join('')).join('');
 assert.equal(sportsXI(game,index,html,id,at).kind,'predicted');
 assert.ok(!sportsXI(game,index,html,'4321',at));
 assert.ok(!sportsXI(game,index,html.replace('4-4-2','4-3-3'),id,at));
 assert.ok(!sportsXI(game,index,html.replace('Predicted','Confirmed'),id,at));
});
test('Portugal fallback checks kickoff, status and freshness',()=>{
 const game={...g,code:'por.1',home:'Santa Clara',away:'Estrela'};
 const url='https://nerdytips.com/match-details/santa-clara-vs-estrela-prediction-123';
 const html='https://nerdytips.com/football-predictions-for-primeira-liga-portugal data-status="Not Started" data-kick-ts="'+Date.parse(start)/1000+'">Predicted Lineups</h2>class="md-xi-when"><span data-nt-dt="'+now/1000+'"'+[game.home,game.away].map((t,i)=>'<ul class="md-xi-team" aria-label="'+t+'">'+names[i].map((n,j)=>'<li class="md-xi-pl player" title="1 '+n+' · '+(j?'ST':'GK')+' · 90%"></li>').join('')+'</ul>').join('');
 assert.equal(portugueseXI(game,html,url,at).kind,'predicted');
 assert.ok(!portugueseXI(game,html.replace('Not Started','Live'),url,at));
 assert.ok(!portugueseXI(game,html.replace('Santa Clara','Other'),url,at));
 assert.ok(!portugueseXI(game,html.replace(String(now/1000),'123'),url,at));
});
import {scoutXI} from '../dist/live/xi-scout.mjs';
test('ScoutingStats links by team field even when away comes first and never infers confirmation',()=>{
 const game={...g,code:'aus.w.1',home:'Melbourne City',away:'Sydney FC'};
 const url='https://scoutingstats.ai/a-league-women/melbourne-city-w-v-sydney-fc-w/123';
 const club=(name,i)=>({'@type':'SportsTeam',name,athlete:names[i].map((n,j)=>({'@type':'Person',name:n,url:'https://scoutingstats.ai/player/player-'+(i*11+j+1)+'/'}))});
 const event={'@type':'SportsEvent',url,sport:'Soccer',eventStatus:'https://schema.org/EventScheduled',startDate:start,
  organizer:{name:'A-League Women',url:'https://scoutingstats.ai/league/1583/a-league-women'},awayTeam:club('Sydney FC W',1),homeTeam:club('Melbourne City W',0)};
 const html='<p id="p11-board-h">Projected line-ups</p><script type="application/ld+json">'+JSON.stringify(event)+'</script>';
 const read=h=>scoutXI(game,h,url,at);
 assert.deepEqual(read(html).names,names);
 assert.equal(read(html.replace('Projected','Predicted')).kind,'predicted');
 for(const bad of [html.replace('Projected','Confirmed'),html.replace('1583','1234'),html.replace('Sydney FC W','Sydney FC'),html.replace('player-12/','player-1/'),html.replace(start,past)])assert.ok(!read(bad));
});
import {espnRow} from '../scripts/xi-history.mjs';
test('ESPN history requires matched event, team order and complete starting elevens',()=>{
 const code='afc.champions',fixture=['123',2026,past,...teams,[]];
 const payload={header:{league:{slug:code},competitions:[{id:'123',date:past,status:{type:{completed:true}},
  competitors:teams.map((id,i)=>({id,homeAway:i?'away':'home'}))}]},
  rosters:teams.map((id,i)=>({team:{id},roster:names[i].map(displayName=>({starter:true,athlete:{displayName}}))})),
  commentary:[{text:'First Half begins.',time:{value:0}},{play:{period:{number:1},clock:{value:320}}}]};
 assert.deepEqual(espnRow(payload,fixture,now).stats[1].names,names[1]);
 assert.ok(!espnRow(payload,[...fixture.slice(0,3),'22','11',[]],now));
 payload.rosters[0].roster.pop();
 assert.ok(!espnRow(payload,fixture,now));
 const match={...g,code,provider:'123'};
 assert.throws(()=>addHistory({},{code,links:[{id:g.id,start,teams,fixture:'124'}],rows:[],tried:[]},new Map([[g.id,match]]),now),/Incorrect ESPN/);
});
import {retryRoster} from '../dist/live/xi-history.mjs';
test('club short names require the correct team and an actual historical XI, with no duplicate credit',()=>{
 const match={...g,code:'aus.w.1',teams:['20283','22']};
 const record={predicted:{kind:'predicted',saved:at,names:[['Talia Younis',...names[0].slice(1)],names[1]]}};
 const rows=Array.from({length:32},(_,i)=>({id:String(i),h:'20283',a:'22',seen:at,start:past,
  stats:[['taliamarieyounis',...names[0].slice(1).map(n=>n.toLowerCase().replace(' ',''))],names[1].map(n=>n.toLowerCase().replace(' ',''))].map(xi=>({xi,shots:1,box:1,corners:0,shooters:[xi[0]]}))}));
 retryRoster({...match,teams:['99','22']},record,rows,now);
 retryRoster(match,record,rows.slice(0,4),now);
 assert.ok(!record.predicted.estimate);
 retryRoster(match,record,rows,now);
 retryRoster(match,record,rows,now);
 assert.equal(record.predicted.estimate.matched[0],11);
 assert.equal(record.predicted.names[0][0],'Talia Younis');
 assert.equal(record.revisions.length,1);
});
