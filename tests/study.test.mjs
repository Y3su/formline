import test from 'node:test';
import assert from 'node:assert/strict';
import {study,dates,firstDay,lastDay} from '../dist/core/study.mjs';
import {freeze} from '../dist/core/daily-five.mjs';
const at='2026-12-15T16:01:00.000Z',start='2026-12-16T04:00:00.000Z',now=Date.parse('2026-12-16T09:00:00Z');
const v={at,early:{yes:.08,average:.1,clubs:Array(2).fill({n:20,scoredFirst:1,concededFirst:1})}};
const slots=Array.from({length:12},(_,i)=>({id:String(i).padStart(2,'0'),start,history:[{...v,early:{...v.early,yes:i>8?.15:.08}}]}));
const field=freeze(slots,at,false,Infinity),day=dates[1];
const log={_daily:{[day]:field.slice(0,10)},_study:{[day]:field}};
const games=slots.map((g,i)=>({...g,result:{at:new Date(now).toISOString(),status:'Final',clock:i!==11,early:i===10}}));
test('30 fixed Philippine dates, one entry per locked fixture, ungraded excluded',()=>{
 assert.equal(dates[0],firstDay);assert.equal(dates.at(-1),lastDay);
 const s=study(games,log,now);
 assert.equal(s.groups['Top 10'].n,10);
 assert.equal(s.groups['All eligible'].n,11);
 assert.equal(s.groups['Outside Top 10'].w,0);
 assert.equal(s.groups.Qualified.n,9);
 assert.equal(s.groups.Watchlist.n,2);
 assert.equal(s.bands['90–95%'].w,9);
 assert.equal(study(games,log,now-1).groups.Qualified.n,0);
 assert.deepEqual(study(games,log,now),s);
});
test('price rules, stale observations and kickoff constrain one-unit returns',()=>{
 const obs=(at,no)=>({at,observedFive:{at,bookmaker:'1xBet Philippines',source:'https://example.org',yes:6,no}});
 const g=games[0],cost=(...events)=>study([{...g,history:[...events,v].sort((a,b)=>a.at.localeCompare(b.at))}],log,now).groups.Qualified;
 const fresh=obs('2026-12-15T17:00:00.000Z',1.125);
 const q=cost(obs('2026-12-15T15:00:00.000Z',1.8),fresh,obs(start,1.9));
 assert.equal(q.observed.roi,.125);
 assert.equal(q.exact.roi,null);
 const quote={market:'five',rule:'elapsed_lt_300',prices:{yes:6,no:1.25},status:'observed',sourceUrl:'https://example.org',bookmaker:'1xBet Philippines',observedAt:at};
 assert.equal(cost({...v,quotes:[quote]},fresh).exact.roi,.25);
 assert.equal(cost({...v,quotes:[{...quote,rule:'90_min'}]}).exact.count,0);
 assert.equal(cost(obs(start,1.9)).observed.count,0);
});
test('daily record exposes only the locked field with matching grades and probabilities',()=>{
 const updated=games.map(g=>({...g,history:[v,{...v,at:'2026-12-16T01:00:00Z',early:{yes:.5}}]}));
 const s=study([...updated,{...games[0],id:'late'}],log,now);
 const d=s.days[1];
 assert.deepEqual(d.matches.map(x=>x.id),field.map(x=>x.id));
 assert.deepEqual(d.matches.map(x=>x.p),field.map(x=>x.p));
 for(const [rows,total] of [[d.matches,d.all],[d.matches.filter(x=>x.top),d.top]]){
  assert.equal(rows.length,total.total);
  assert.equal(rows.filter(x=>x.y===1).length,total.w);
  assert.equal(rows.filter(x=>x.y!=null).length,total.n);
 }
 assert.deepEqual(s.days[0].matches,[]);
});
