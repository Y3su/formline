import test from 'node:test';
import assert from 'node:assert/strict';
import {sourceTrial,estimate} from '../dist/live/source-trial.mjs';
import {competitionProfiles} from '../dist/catalog/models.mjs';
import {competition} from '../dist/live/soccer-sheets.mjs';
import {women} from '../dist/core/womens-soccer.mjs';
const day='2026-12-17',at=day+'T01:00Z',start=day+'T03:00Z',now=Date.parse(day+'T07:00Z');
const players=Array.from({length:11},(_,i)=>'player'+i);
const xi=['home','away'].map(side=>({side,players,url:'https://example.org/sheet',observedAt:at}));
const game={start,teams:['800000','800001'],code:'eng.1'};
const v={at,confirmed:true,xi,early:{yes:.1}};
test('all forecast profiles have explicit competition routes, women use distinct directories',()=>{
 const codes=competitionProfiles.filter(p=>p.sport==='soccer').map(p=>p.id);
 assert.ok(codes.every(id=>competition(id)?.[0]));
 const male=new Set(codes.filter(id=>!women[id]).map(id=>competition(id)[0]));
 for(const id of Object.keys(women))assert.ok(!male.has(competition(id)[0]));
});
test('source changes require timely history, both confirmed teams and prior player matches',()=>{
 const rows=Array.from({length:6},(_,i)=>({time:now-(i+1)*86400000,code:'eng.2',available:Date.parse(at),y:+!!i,
  xiAt:Date.parse(at),xi:i?players:players.map(x=>'other'+x)}));
 const index=new Map(game.teams.map(id=>['0/'+id,rows]));
 const a=estimate(game,v,index,at,.9);
 assert.equal(a.extraN,12);assert.equal(a.usable,true);assert.notEqual(a.both,a.h);
 assert.equal(estimate(game,{...v,xi:xi.slice(1)},index,at,.9).usable,false);
 assert.equal(estimate(game,{...v,xi:xi.map(x=>({...x,observedAt:start}))},index,at,.9).confirmed,false);
 assert.equal(estimate({...game,code:'eng.w.1'},v,index,at,.9).extraN,0);
 for(const r of rows)r.available=now;
 assert.equal(estimate(game,v,index,at,.9).both,.9);
});
test('reranking uses the locked pool only, late confirmed sheets affect probabilities only',()=>{
 const field=Array.from({length:11},(_,i)=>({id:'g'+i,p:.9-i*.01,at,versionAt:at,rank:i+1}));
 const log={_daily:{[day]:field.slice(0,10)},_study:{[day]:field}};
 const games=field.map(({id,p},i)=>({...game,id,history:[
  {at,early:{yes:1-p},sourceTest:{h:p,both:p}},
  {...v,at:day+'T02:00Z',sourceTest:{h:p,both:i===10?.99:p-.01,confirmed:true,usable:true}},
  {...v,at:start,sourceTest:{h:p,both:.2,confirmed:true,usable:true}}
 ],result:{status:'Final',at:day+'T06:00Z',clock:true,early:i===10}}));
 const a=sourceTrial(games,log,now);
 assert.equal(a.swaps,0);assert.equal(a.original.w,10);assert.equal(a.lineups.changed,10);
 assert.equal(a.prospective.current.n,10);assert.equal(a.prospective.clear,false);
 games[10].history[0].sourceTest={h:.99,both:.99};
 const b=sourceTrial(games,log,now);
 assert.equal(b.swaps,1);assert.equal(b.reranked.w,9);
 games[10].result.clock=false;
 assert.equal(sourceTrial(games,log,now).complete,0);
 assert.equal(sourceTrial(games,log,Date.parse(start)).combined.current.n,0);
});
