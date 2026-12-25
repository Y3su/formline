import test from 'node:test';
import assert from 'node:assert/strict';
import {impact,lineupState} from '../dist/live/lineup-impact.mjs';
import {pregamePanel,comparison} from '../dist/live/pregame-panel.mjs';
const event={sport:'soccer',home:{name:'Home'},away:{name:'Away'},start:'2026-12-28T15:00Z'};
const at='2026-12-28T14:00Z',names=['Home','Away'].map(t=>Array.from({length:11},(_,i)=>t+i));
const preview={names,at:'2026-12-28T12:00Z'},confirmed={names:[['Replacement',...names[0].slice(1)],names[1]],at};
const data={checkedAt:at,lineupEvidence:{preview,confirmed,standing:{rank:12,prior:4,locked:true,changed:at}}};
test('confirmation and odds compare only complete pregame snapshots',()=>{
 const row=(n,liveData)=>({at:liveData.checkedAt,liveData,forecast:{expected:{home:1.8,away:1},probability:{home:n,draw:.2,away:.8-n},openingGoal:{yes:.1}}});
 const rows=[row(.5,{checkedAt:preview.at}),row(.6,data)];
 const html=impact(event,data,rows,comparison);
 for(const word of ['Replacement','Home0','Starting lineups confirmed','1.67','2.00','Outside Top 10','Included','Goals allowed'])assert.ok(html.includes(word),word);
 assert.match(pregamePanel(event,[],data),/Starting lineups confirmed/);
 assert.match(impact(event,data,[],comparison),/No comparable/);
});
test('partial and conflicting reports never imply both elevens confirmed',()=>{
 assert.ok(!lineupState({lineupEvidence:{confirmed:{names:[names[0],[]]}}}).confirmed);
 const conflict={...data,lineupWatch:{report:{names,official:true}}};
 assert.match(pregamePanel(event,[],conflict),/Lineup reports conflict/);
 assert.ok(!lineupState(conflict).confirmed);
});
