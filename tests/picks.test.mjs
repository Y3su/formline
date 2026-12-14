import test from 'node:test';
import assert from 'node:assert/strict';
import {selections,fair,money,metrics,ranks,grade,dayKey,quoteFor,challenger,rows} from '../dist/core/picks.mjs';
import {detailQuotes,finalResult} from '../dist/live/pick-evidence.mjs';
import {record} from '../dist/live/pick-service.mjs';
const at='2026-10-10T15:00:00Z',start='2026-10-10T16:00:00Z';
const v={at,expected:{home:1.6,away:1.2},early:{yes:.11},halfShare:.45};
const game={start,provider:'11',code:'eng.1',teams:['a','b'],history:[v],id:'a'};
const pick=(market,side)=>selections(v).find(m=>m.market===market&&m.side===side);
function source(seconds){
 return {header:{league:{slug:'eng.1'},competitions:[{id:'11',date:start,status:{period:2,type:{completed:true,name:'STATUS_FULL_TIME'}},competitors:[{id:'a',homeAway:'home',score:'1'},{id:'b',homeAway:'away',score:'0'}]}]},
 keyEvents:[{scoringPlay:true,period:{number:1},clock:{value:seconds},team:{id:'a'}},{type:{type:'end-regular-time'}}]};
}
test('settlement requires a reconciled second clock, correct event and regulation',()=>{
 for(const [seconds,want] of [[299,'Lost'],[300,'Won'],[undefined,'Settlement unverified']]){
  const result=finalResult(game,source(seconds),'url',at);
  assert.equal(grade({...game,result},pick('five','no')),want);
 }
 const d=source(200);d.keyEvents[0].text='Goal disallowed';
 assert.ok(!finalResult(game,d,'url',at).clock);
 d.header.competitions[0].status.period=4;
 assert.equal(finalResult(game,d,'url',at),null);
 assert.equal(finalResult({...game,teams:['b','a']},source(199),'url',at),null);
});
test('joint markets, first score and draw refunds use consistent probabilities',()=>{
 const a=selections(v);
 assert.equal(new Set(a.map(m=>m.market)).size,12);
 for(const k of ['h2h','first','five','half','home','away','total','btts']){
  const items=a.filter(m=>m.market===k&&(!m.line||m.line===.5));
  assert.ok(Math.abs(items.reduce((s,m)=>s+m.p,0)-1)<.000001);
 }
 const draw=pick('dnb','home');
 assert.ok(Math.abs(money(draw,fair(draw)))<1e-8);
 assert.equal(grade({result:{score:[2,2],status:'Final'}},draw),'Push');
 assert.equal(grade({result:{status:'Void'}},draw),'Void');
 assert.equal(grade({result:{status:'Postponed'}},draw),'Postponed');
});
test('quotes require market labels, explicit boundary and fresh complete prices',()=>{
 const html='<section><h3>First to Happen - Goal 5 Mins</h3><p>00:00–04:59</p><button>Yes 7.7</button><button>No 1.12</button></section>';
 const quotes=detailQuotes(html,'https://1xbet-ph-mobi.com/en/line/football/',at);
 assert.equal(quotes.length,0);
 quotes.push({market:'five',rule:'elapsed_lt_300',status:'observed',prices:{yes:7.7,no:1.12},observedAt:at});
 assert.equal(detailQuotes(html.replace('04:59','05:00'),'url',at).length,0);
 const m=pick('five','no');
 assert.ok(quoteFor({...v,quotes},m,Date.parse(at)).ev<0);
 assert.equal(quoteFor({...v,quotes},m,Date.parse(start)).ev,null);
 quotes[0].status='suspended';
 assert.equal(quoteFor({...v,quotes},m,Date.parse(at)).ev,null);
 delete quotes[0].prices.yes;
 assert.equal(quoteFor({...v,quotes},m,Date.parse(at)),null);
});
test('daily positions reflect changed lineups, original frozen at kickoff and never overwritten',()=>{
 const g=structuredClone(game),other={...game,id:'b',history:[{...v,early:{yes:.13}}]};
 const top=()=>ranks([g,other],Date.parse(at)).find(r=>r.m.market==='five'&&r.m.side==='no'&&r.rank===1);
 assert.equal(top().id.split('|')[0],'a');
 const rev={...v,at:'2026-10-10T15:50Z',confirmed:true,early:{yes:.16}};
 record(g,rev);record(g,rev);record(g,{...v,at:start});
 assert.equal(g.history.length,2);
 assert.equal(g.history[0].early.yes,.11);
 assert.equal(top().g.id,'b');
 assert.equal(dayKey(start),'2026-10-11');
 assert.equal(ranks([g],Date.parse(start)).length,0);
});
test('unpriced, push, void and unverified outcomes cannot fabricate profit',()=>{
 const base=rows(game).find(r=>r.m.market==='five'&&r.m.side==='no');
 const sample=(early,paid)=>({...base,g:{...game,result:{status:'Final',early,clock:true,score:[1,0]}},q:paid?{status:'active',d:1.12}:null});
 const trial=[sample(false,true),sample(true,false),{...base,g:{result:{status:'Void'}}}];
 const t=metrics(trial);
 assert.equal(t.n,2);assert.equal(t.stake,1);assert.ok(Math.abs(t.roi-.12)<.00001);
 assert.equal(challenger(Array(80).fill({...sample(true,false),g:{...game,result:{status:'Final',clock:true,early:true,score:[1,0],at:start}}})).n,0);
});
import {capturedMarket,observationHistory,renderedFive} from '../dist/live/pick-evidence.mjs';
test('PH observations remain timestamped and an unverified cutoff never creates value',()=>{
 const g={code:'ita.2',home:'Sudtirol',away:'Hellas Verona',provider:'401899491',start:'2026-12-13T14:00Z',history:[{...v,at:'2026-12-13T12:55:00Z'}]};
 const now=Date.parse('2026-12-13T13:00:00Z');
 const doc=observationHistory(g,now);
 assert.equal(doc.history.length,2);
 const head=doc.history.at(-1);
 assert.equal(head.observedFive.no,1.083);
 assert.equal(quoteFor(head,pick('five','no'),now),null);
 assert.equal(quoteFor(head,pick('h2h','draw'),now).d,3.35);
 assert.equal(quoteFor(head,pick('h2h','draw'),now+3600000).ev,null);
 assert.equal(capturedMarket({...g,home:'Another'},now),null);
 assert.equal(capturedMarket(g,now-600000),null);
 assert.deepEqual(observationHistory(doc,now),doc);
 const text='1xBet Philippines First To Happen To Happen In First 5 Minutes Goal - Yes 7 Goal - No 1.083';
 assert.equal(renderedFive(text,'url',at).rule,null);
 assert.equal(renderedFive(text.replace('5 Minutes','15 Minutes'),'url',at),undefined);
});

test('ESPN missing period requires an end marker or a matching final scoreboard',()=>{
 const d=source(299);
 delete d.header.competitions[0].status.period;
 assert.equal(finalResult(game,d,'summary',at).early,true);
 d.keyEvents.pop();
 assert.equal(finalResult(game,d,'summary',at),null);
 const board={status:'Final',source:'https://example.org/scoreboard',score:[1,0]};
 assert.equal(finalResult(game,d,'summary',at,board).seconds,299);
 assert.equal(finalResult(game,d,'summary',at,{...board,score:[2,0]}),null);
 d.keyEvents[0].clock.value=300;
 assert.equal(finalResult(game,d,'summary',at,board).early,false);
 d.header.competitions[0].status.period=4;
 assert.equal(finalResult(game,d,'summary',at,board),null);
});
