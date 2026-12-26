import test from 'node:test';
import assert from 'node:assert/strict';
import {priceTargets,attachChecks,topGames,parsePanel,validate,target,fixtureMatch} from '../dist/live/top-prices.mjs';
test('domestic PH aliases still require exact league, opponent and time',()=>{
 for(const [code,home,away,alias] of [
  ['aus.1','Adelaide United FC','Central Coast Mariners FC','Central Coast Mariners'],
  ['bel.1','RAAL La Louvière','Waasland-Beveren','S.K. Beveren'],
  ['ita.2','Modena','Palermo','Citta di Palermo'],
  ['ita.1','Napoli','AC Milan','Milan'],['ita.2','Modena','Catanzaro','Catanzaro 1929'],
  ['fra.1','Lyon','Marseille','Olympique de Marseille'],['ger.1','Werder Bremen','Bayer Leverkusen','Bayer 04 Leverkusen']
 ]){
  const game=target({code,home,away,start:'2026-12-13T19:45:00Z'});
  const fixture={home,away:alias,start:game.start,url:game.league+'/123-match'};
  assert.ok(fixtureMatch(game,fixture));
  for(const change of [{home:'Other'},{away:alias+' II'},{start:'2026-12-13T19:46:00Z'},{url:game.league+'-youth/123-match'}])
   assert.equal(fixtureMatch(game,{...fixture,...change}),false);
 }
});
const now=Date.parse('2026-12-13T13:48Z');
const g={code:'ita.2',id:'exact',home:'Virtus Entella',away:'Arezzo',start:'2026-12-13T14:00Z',history:[{at:'2026-12-13T13:00Z',early:{yes:.08}}]};
const t=target(g);
const f={start:g.start,home:g.home,away:'A.S.D. Atletico Arezzo',url:t.league+'/123-entella-arezzo'};
const quote={id:g.id,at:new Date(now).toISOString(),source:t.league+'/456-entella-arezzo',fixture:f,yes:7,no:1.083,status:'observed'};
test('only the top ten upcoming no-goal games are selected for the PHT day',()=>{
 const games=Array.from({length:14},(_,i)=>({...g,id:String(i),history:[{early:{yes:(i+1)/20}}]}));
 const x=topGames([...games,{...g,start:new Date(now).toISOString()},{...g,missing:true}],now);
 assert.equal(x.length,10);assert.equal(x[0].id,'0');assert.equal(x[9].id,'9');
});
test('require a complete market, exact competition, fixture and kickoff',()=>{
 const text='1XBET PHILIPPINES\nFirst To Happen\nTo Happen In First 5 Minutes\nGoal - Yes\n7\nGoal - No\n1.083';
 assert.deepEqual(parsePanel(text),{yes:7,no:1.083});
 for(const bad of ['5 Minutes','Goal - No','First To Happen','1XBET PHILIPPINES'])assert.equal(parsePanel(text.replace(bad,'Other')),undefined);
 assert.equal(validate(t,quote,now).rule,null);
 for(const delta of [{source:'https://example.org'},{fixture:{...f,away:'Arezzo U21'}},{fixture:{...f,start:quote.at}},{no:0},{at:g.start}])assert.equal(validate(t,{...quote,...delta},now),undefined);
 assert.equal(validate(t,quote,Date.parse(g.start)),undefined);
});
test('failed checks preserve timestamps and quiet checks do not duplicate revisions',()=>{
 const doc=attachChecks(g,[quote,{...quote,at:new Date(now+60000).toISOString()},{status:'suspended',at:new Date(now+120000).toISOString()}]);
 assert.equal(doc.history[1].at,quote.at);assert.equal(doc.priceCheck.status,'suspended');
 assert.equal(doc.history.length,2);assert.equal(g.history.length,1);
});

test('rolling and daily prices share fixtures but include future days',()=>{
 const current={...g,provider:'1'};
 const later={...g,provider:'2',id:'later',start:'2026-12-15T14:00Z'};
 assert.deepEqual(priceTargets([current],[current,later],now).map(x=>x.id),['exact','later']);
});
