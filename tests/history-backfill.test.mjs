import test from 'node:test';
import assert from 'node:assert/strict';
import {groups,scoreboard,report,officialReport} from '../scripts/history-collect.mjs';
import {competitionProfiles} from '../dist/catalog/models.mjs';
import {historyCache,historyResponse,mergeHistory,reconcileHistory} from '../dist/live/history-backfill.mjs';
import {historyTotals} from '../dist/live/opening-history-panel.mjs';
const now=Date.parse('2026-12-21T00:00Z');
const goal=(minute,score)=>'<div class="m-MatchDetails-history-item"><div class="m-MatchDetails-history-minute">'+minute+"'</div> icon-goal--goal &nbsp;"+score+' ';
const html='<title>SpVgg Greuther Fürth - Dynamo Dresden, 3:2, 2. Bundesliga 2025/26 · 03. August 2025, 13:30 Uhr'+goal(1,'1:0')+goal(9,'2:0')+goal(11,'2:1')+goal(51,'2:2')+goal(74,'3:2');
test('all soccer profiles participate in the backfill',()=>{
 assert.deepEqual(groups.toSorted(),competitionProfiles.filter(p=>p.sport==='soccer').map(p=>p.id).sort());
});
test('the DFB minute evidence fills an actual gap only after it was seen',()=>{
 const row=officialReport(html);
 assert.throws(()=>officialReport(html.replace('13:30','14:30')));
 assert.throws(()=>officialReport(html.replace('2:2','1:3')));
 const saved=reconcileHistory(null,{rows:[row,row]},'ger.2',now);
 assert.equal(saved.added,1);
 historyCache.set('ger.2',saved);
 const find=t=>historyTotals('ger.2','3070',2025,new Date(t).toISOString()).matches.find(g=>g.id==='747027');
 assert.equal(find(now-1),undefined);
 assert.equal(find(now).minutes,true);
 assert.deepEqual(find(now).for,[1]);
 assert.equal(mergeHistory([[...row.slice(0,5),[]]],'ger.2',new Date(now).toISOString(),new Map())[0][5].length,0);
 historyCache.clear();
 const next=reconcileHistory(saved,{failed:true,rows:[row.with(5,[])]},'ger.2',now+1000);
 assert.equal(next.conflicts,1);
 assert.equal(next.success,saved.success);
 assert.deepEqual(next.rows,saved.rows);
 assert.throws(()=>reconcileHistory(saved,{rows:[row.with(7,'https://example.org')]},'ger.2',now));
});
test('goal timestamps require closed matches, valid identities and a complete score',()=>{
 const c={id:'99',uid:'s:600~l:3906~e:99',date:'2026-12-18T10:00Z',status:{type:{completed:true,name:'STATUS_FULL_TIME'}},
 competitors:['home','away'].map((homeAway,i)=>({homeAway,id:String(i+1),team:{displayName:homeAway},score:String(1-i)})),
 details:[{scoringPlay:true,clock:{value:299},team:{id:'1'}}]};
 const body={leagues:[{slug:'aus.1',id:3906}],events:[{season:{year:2026},competitions:[c]}]};
 assert.deepEqual(scoreboard('aus.1',body,now).rows[0][5],[['1',299]]);
 assert.throws(()=>scoreboard('aus.w.1',body,now));
 c.details[0].clock.value=300;
 assert.equal(scoreboard('aus.1',body,now).rows.length,0);
 c.details=[];
 assert.equal(scoreboard('aus.1',body,now).missing.length,1);
});
test('FotMob requires matching clubs, kickoff, competition and goal sequence',()=>{
 const home={id:'1'},away={id:'2'},status={finished:true,reason:{short:'FT'},scoreStr:'0 - 1',utcTime:'2026-09-01T12:00Z'};
 const m={id:'85',home,away,status},p={general:{matchId:85,homeTeam:home,awayTeam:away,leagueId:208},header:{status},content:{matchFacts:{events:{events:[{type:'Goal',isHome:false,time:5,newScore:[0,1]}]}}}};
 assert.deepEqual(report(p,m,'ger.3',['4','5']),{goals:[['5',5]],minute:true});
 assert.throws(()=>report(p,{...m,home:away},'ger.3',['4','5']));
});
test('history writes require a service request',async()=>{
 const r=await historyResponse(new Request('https://example.org/',{method:'POST'}),{get:async()=>null},'ger.2');
 assert.equal(r.status,403);
});
