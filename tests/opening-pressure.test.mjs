import test from 'node:test';
import assert from 'node:assert/strict';
import {openingPressure} from '../dist/core/pressure.mjs';
import {readStyle} from '../dist/core/opening-style.mjs';
import {pressurePanel} from '../dist/live/pressure-panel.mjs';

const at='2026-12-13T12:30Z',fixture={home:'1',away:'2',eventId:'match',season:2026,phase:'league',start:'2026-12-13T14:00Z'};
const pair={yes:.11,homeFirst:.06,awayFirst:.05};
const names=id=>Array.from({length:11},(_,i)=>id+'name'+i);
const stats=(id,i)=>({shape:i%2?'4-3-3':'4-4-2',xi:names(id),shots:i%2?1:2,box:i%2?0:1,corners:0,shooters:[names(id)[0]]});
const history=Array.from({length:32},(_,i)=>({id:String(i),start:new Date(Date.parse(at)-(i+1)*86400000).toISOString(),
 seen:at,phase:'league',season:2026,h:'1',a:'2',stats:[stats('1',i),stats('2',i)]}));
const calc=(news=[],rows=history)=>openingPressure(rows,fixture,at,pair,news);
const sheet={eventId:'match',side:'home',type:'lineup',confirmed:true,observedAt:at,source:{url:'https://example.org'},formation:'4-3-3',
 players:['replacement',...names('1').slice(1)].map(name=>({name,starter:true}))};
test('confirmed starter changes affect pressure, with strict time and fixture identity',()=>{
 const proxy=calc(),actual=calc([sheet]);
 assert.equal(proxy.clubs[0].xi,'Last XI');
 assert.equal(actual.clubs[0].xi,'Confirmed');
 assert.equal(actual.clubs[0].shape,'4-3-3');
 assert.equal(actual.clubs[1].xi,'Last XI');
 assert.notEqual(actual.tactics,proxy.tactics);
 assert.notEqual(calc([{...sheet,formation:undefined}]).yes,proxy.yes);
 for(const invalid of [{observedAt:fixture.start},{sourceUpdatedAt:fixture.start},{eventId:'other'},{source:null}]){
  assert.deepEqual(calc([{...sheet,...invalid}]),proxy);
 }
 assert.equal(openingPressure(history,fixture,fixture.start,pair),null);
 assert.match(pressurePanel({home:{name:'Test'},away:{name:'Team'}},{id:'eng.1',yes:.11,pressure:actual}),/Confirmed starters/);
});
test('exclude confirmed absences, unavailable histories, wrong phase and all future reports',()=>{
 const unavailable={eventId:'match',type:'availability',side:'home',player:'1name0',status:'out',confirmed:true,observedAt:at,source:sheet.source};
 assert.equal(calc([unavailable]).clubs[0].names.includes('1name0'),false);
 assert.equal(calc([],history.slice(0,29)),null);
 const extra=[{...history[0],start:fixture.start},{...history[0],phase:'playoff'},{...history[0],available:fixture.start}];
 assert.deepEqual(calc([],history.concat(extra)),calc());
 const more=structuredClone(history);more[0].stats[0].shots+=3;
 assert.notEqual(calc([],more).pace,calc().pace);
});
test('require commentary, assign each credited attempt once, and stop before 05:00',()=>{
 const row=['10',2026,at,'1','2',[],'league'];
 const play=(type,time)=>({play:{period:{number:1},clock:{value:time},team:{id:'1'},id:type+time,type:{type}}});
 const shot=play('shot-on-target',299);
 const data={header:{league:{slug:'eng.1'},competitions:[{date:at,id:'10',status:{type:{completed:true}},
 competitors:[{id:'1',homeAway:'home'},{id:'2',homeAway:'away'}]}]},commentary:[play('kickoff',0),shot,shot,play('shot-on-target',300)]};
 assert.equal(readStyle(data,'eng.1',row,at).stats[0].shots,1);
 assert.equal(readStyle(data,'eng.2',row,at),null);
 assert.equal(readStyle({...data,commentary:[shot]},'eng.1',row,at),null);
});
