import test from 'node:test';
import assert from 'node:assert/strict';
import {sheetTime,replayLineup} from '../scripts/lineup-replay.mjs';
import archive from '../dist/data/lineup-archive.json' with {type:'json'};
import report from '../dist/data/pressure-validation.json' with {type:'json'};
import {pressureReport} from '../dist/pressure-report.mjs';
import {metric,paired} from '../scripts/validate-team-opening-goals.mjs';

test('reject late, undated, duplicate or incomplete starting sheets',()=>{
 for(const provider of ['Guardian','UEFA']){
  const s=archive.sheets.find(x=>x.source===provider);
  assert.ok(Date.parse(sheetTime(s))<Date.parse(s.start));
  assert.equal(sheetTime({...s,modified:s.start}),null);
  assert.equal(sheetTime({...s,modified:null}),null);
  assert.equal(sheetTime({...s,url:'https://example.org/'}),null);
  assert.equal(sheetTime({...s,players:[s.players[0],s.players[1].slice(1)]}),null);
  assert.equal(sheetTime({...s,players:[s.players[0],Array(11).fill('Dup')]}),null);
 }
});
test('match ordered teams, competition, kickoff and season, exclude same-game player evidence',()=>{
 const s=archive.sheets.find(x=>x.source==='Guardian'&&x.key==='401879209');
 const row=[s.key,s.year,s.start,s.home,s.away,[],'league'];
 const labels={[s.away]:{davidraya:'David Raya',otherraya:'Other Raya'}};
 const match={season:s.year,start:s.start,h:s.home,a:s.away,phase:'league',stats:[{xi:[]},{xi:['davidraya']}]};
 const play=(history,fixture=row,id=s.league)=>replayLineup(s,id,fixture,history,labels);
 assert.equal(play([],row,'eng.2'),null);
 assert.equal(play([],[s.key,s.year,s.start,s.away,s.home,[],'league']),null);
 assert.equal(play([],[s.key,s.year,s.modified,...row.slice(3)]),null);
 assert.equal(play([],[s.key,s.year-1,...row.slice(2)]),null);
 assert.equal(play([match]).updates[1].players[0].name,'Raya');
 const earlier={...match,start:'2026-10-22T08:00Z'};
 assert.equal(play([earlier]).updates[1].players[0].name,'davidraya');
 assert.equal(play([earlier,{...earlier,stats:[{xi:[]},{xi:['otherraya']}]}]).updates[1].players[0].name,'Raya');
 assert.equal(play([earlier]).at,s.modified);
});
test('same games, same timestamp, reproducible scores and sources',()=>{
 const c=report.confirmed;
 assert.ok(c.bySource.UEFA.full.n&&c.bySource.Guardian.full.n);
 assert.equal(new Set(c.audit.map(x=>x.id+'-'+x.key)).size,c.full.n);
 for(const x of c.audit){
  assert.ok(Date.parse(x.at)<Date.parse(x.start));
  assert.ok(x.matched.every(n=>n>=6&&n<=11));
  if(x.source==='Formline snapshot')continue;
  const sheet=archive.sheets.find(s=>s.league===x.id&&s.key===x.key);
  assert.equal(sheetTime(sheet),x.at);
  assert.equal(sheet.url,x.url);
 }
 for(const variant of ['full','team','average','proxy']){
  assert.equal(metric(c.audit,variant).n,c.full.n);
  assert.ok(Math.abs(metric(c.audit,variant).brier-c[variant].brier)<1e-12);
 }
 assert.ok(Math.abs(paired(c.audit,'full','proxy').delta-c.vsProxy.delta)<1e-12);
 assert.match(pressureReport(()=>''),/League results and lineup sources/);
});
