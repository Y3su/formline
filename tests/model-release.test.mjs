import test from 'node:test';
import assert from 'node:assert/strict';
import {winnerRelease,fiveRelease} from '../dist/core/release.mjs';
import {publishedGames} from '../dist/live/pick-service.mjs';
import {liveWinners,findWinner} from '../dist/live/winner-trial.mjs';
const date=(i,offset=0)=>new Date(1767225600000+i*86400000+offset).toISOString();
for(const type of ['winner','five'])test(type+' needs a fresh holdout and reverts on decline',()=>{
 const rows=[];
 const update=(state,i)=>type==='winner'?winnerRelease({rows,release:state},date(i)):
  fiveRelease(state,{all:rows,published:rows,locked:rows,shots:[]},date(i));
 function add(i,y){
  const at=date(i),f={at,enough:true,trial:{home:.85,away:.15},base:{home:.65,away:.35}};
  rows.push({start:date(i,1000),latest:f,first:f,final:{at:date(i,2000),y:y?'home':'away'},at,day:at.slice(0,10),current:.65,original:.7,league:.7,enhanced:.85,y});
 }
 for(let i=0;i<199;i++)add(i,1);
 assert.equal(update(null,199).stage,'testing');
 add(199,1);
 let state=update(null,200);
 assert.equal(state.stage,'confirming');
 assert.equal(update(state,201).stage,'confirming');
 for(let i=201;i<=250;i++)add(i,1);
 state=update(state,251);
 assert.equal(state.stage,'active');
 for(let i=252;i<=301;i++)add(i,0);
 state=update(state,302);
 assert.equal(state.stage,'reverted');
 assert.equal(update(state,303).stage,'reverted');
 assert.equal(state.events.length,3);
});
test('approved revisions leave the control and locked Top 10 untouched',()=>{
 const g={id:'a',start:date(4),fixed:{rank:1,p:.8},history:[{at:date(0),early:{yes:.2}}]};
 const lab={published:{a:[{at:date(1),p:.95,versionAt:date(0)}]}};
 assert.equal(1-publishedGames([g],lab)[0].history.at(-1).early.yes,.95);
 assert.equal(g.history.length,1);
 lab.release={events:[{stage:'reverted',at:date(2)}]};
 const [after]=publishedGames([g],lab);
 assert.equal(after.history.at(-1).early.yes,.2);
 assert.equal(after.fixed.p,.8);
 assert.equal(after.history[1].at,date(1));
});
test('winner adoption only for the exact fixture',async()=>{
 const g={id:'1',start:new Date(Date.now()+3600000).toISOString(),home:{id:'A'},away:{id:'B'}};
 const trial={home:.6,draw:.25,away:.15};
 const doc={release:{stage:'active'},rows:[{provider:'1',start:g.start,teams:['A','B'],latest:{at:new Date().toISOString(),enough:true,trial}}]};
 const bucket={get:async()=>({json:async()=>doc})};
 const map=await liveWinners(bucket,'eng.2');
 assert.deepEqual(findWinner(map,g).trial,trial);
 assert(!findWinner(map,{...g,start:date(1)}));
 doc.release.stage='reverted';
 assert.equal((await liveWinners(bucket,'eng.2')).size,0);
});

import {alerts,remember,switches} from '../dist/live/release-alerts.mjs';
import {tracker,unread} from '../dist/release-ui.mjs';
test('alerts only follow actual changes and survive repeated saves',async()=>{
 const events=['confirming','reverted','confirming','active','reverted'].map((stage,i)=>({stage,at:date(i)}));
 const release={events};
 assert.deepEqual(switches('NBA',release).map(x=>x.stage),['active','reverted']);
 let stored,tries=0;
 const bucket={get:async()=>stored&&{etag:'old',json:async()=>JSON.parse(stored)},put:async(k,v)=>{
  if(!tries++)return null;
  stored=v;return true;
 }};
 await remember(bucket,'NBA','NBA',release);
 await remember(bucket,'NBA','NBA',release);
 const all=await alerts(bucket);
 assert.equal(all.length,2);
 assert.equal(all[0].stage,'reverted');
 assert.equal(unread(all,new Set([all[0].id])).length,1);
});
test('progress changes denominators and flags failed accuracy after sample fills',()=>{
 const first={n:203,days:32,review:false};
 const d={NBA:{first,latest:first,release:{stage:'testing'}}};
 assert.match(tracker(null,d,'NBA'),/Accuracy requirement unmet/);
 d.NBA.release={stage:'confirming',progress:[{name:'first',n:11,days:3}]};
 const html=tracker(null,d,'NBA');
 assert.match(html,/11 \/ 50/);
 assert.match(html,/3 \/ 7/);
 assert.match(html,/0 \/ 50/);
});
