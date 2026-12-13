import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createEngine} from '../dist/core/engine.mjs';
import {articleReports,officialReports,nbaAvailability} from '../dist/live/nba-availability.mjs';
import {currentReports,reportsSignature} from '../dist/live/pregame.mjs';
import {pregamePanel} from '../dist/live/pregame-panel.mjs';
const data=JSON.parse(await readFile(new URL('../dist/data/availability-replay.json',import.meta.url),'utf8'));
const {event}=data,cutoff=Date.parse(data.checkedAt);
const haliburton=row=>row.player==='Tyrese Haliburton';

test('real Haliburton sources resolve to the Cleveland team announcement despite later ESPN and probable reports',()=>{
  const resolved=currentReports([],data.updates,cutoff),selected=resolved.find(haliburton);
  assert.equal(selected.status,'in');
  assert.equal(selected.authority,'team');
  assert.ok(selected.evidence.some(r=>r.status==='out'&&r.source.name==='ESPN matchup report'));
  assert.ok(selected.evidence.some(r=>r.status==='probable'&&r.source.name==='Official NBA injury report'));
  const repeated=data.updates.filter(haliburton).map(u=>({...u,at:data.checkedAt,observedAt:data.checkedAt}));
  assert.equal(currentReports(resolved,repeated,cutoff).find(haliburton).status,'in');
  assert.equal(reportsSignature(currentReports(resolved,repeated,cutoff)),reportsSignature(resolved));
  const model=createEngine({events:[event,...data.history],updates:data.updates});
  assert.equal(model.context(event,data.checkedAt).availability.find(haliburton).status,'in');
  assert.ok(!model.scenarios(event,data.checkedAt).some(s=>haliburton(s.status)));
});

test('reconstructed publications respect each cutoff and a later confirmed out can revise an available player',()=>{
  const reports=data.updates.filter(haliburton).map(u=>({...u,at:u.sourceUpdatedAt,observedAt:u.sourceUpdatedAt}));
  const first=reports.find(r=>r.authority==='team');
  assert.equal(currentReports([],reports,Date.parse(first.at)-1).length,0);
  assert.equal(currentReports([],reports,Date.parse(first.at)).find(haliburton).status,'in');
  const later={...first,status:'out',sourceUpdatedAt:data.checkedAt,observedAt:data.checkedAt,at:data.checkedAt};
  assert.equal(currentReports(reports,[later],cutoff).find(haliburton).status,'out');
});

test('unconfirmed reporter case shows both scores and probabilities through the shared matchup panel',()=>{
  const source=data.updates.find(haliburton);
  const updates=[{...source,status:'probable',authority:'reporter',confirmed:false,gameSpecific:true}];
  const liveData={...data,updates};
  const model=createEngine({events:[event,...data.history],updates});
  const scenarios=model.scenarios(event,data.checkedAt);
  assert.equal(scenarios.length,1);
  assert.notDeepEqual(scenarios[0].plays.probability,scenarios[0].sits.probability);
  const latest={at:data.checkedAt,liveData,forecast:model.forecast(event,data.checkedAt)};
  const html=pregamePanel(event,[latest],liveData,null);
  assert.match(html,/If he plays/);assert.match(html,/If he sits/);
  assert.match(html,/CLE win/);assert.match(html,/IND win/);
});

test('article and official report require the exact date, matchup and player',()=>{
  const url='https://ak-static.cms.nba.com/referee/injury/Injury-Report_2026-12-01_06_45AM.pdf';
  const text='12/01/2026 07:00 (ET) IND@CLE Indiana Pacers Haliburton, Tyrese Probable Injury/Illness';
  assert.equal(officialReports(event,text,url,data.checkedAt)[0].status,'probable');
  assert.equal(officialReports({...event,start:'2026-12-04T00:00:00Z'},text,url,data.checkedAt).length,0);
  const article={date:'2026-11-30T20:16:05Z',permalink:'https://www.nba.com/news/example',title:'Pacers at Cavaliers Tuesday',
    taxonomy:{teams:{ind:'Indiana Pacers'},players:{h:'Tyrese Haliburton'}},contentText:'Tyrese Haliburton will play tomorrow against the Cavaliers, per Coach Carlisle.'};
  assert.equal(articleReports(event,article,data.checkedAt)[0].status,'in');
  assert.equal(articleReports({...event,start:'2026-12-03T00:00:00Z'},article,data.checkedAt).length,0);
  assert.equal(articleReports(event,{...article,contentText:'Tyrese Haliburton hopes to play tomorrow.'},data.checkedAt).length,0);
});

test('source failures are explicit and leave saved confirmation usable',async()=>{
  const failed=await nbaAvailability(event,data.checkedAt,async()=>{throw Error('503');});
  assert.ok(failed.checks.every(c=>!c.ok));
  assert.equal(currentReports(data.updates,failed.updates,cutoff).find(haliburton).status,'in');
});
