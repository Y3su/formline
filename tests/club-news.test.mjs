import test from 'node:test';
import assert from 'node:assert/strict';
import {clubArticleUpdates,parseClubArticle,clubChecks,mergeClubChecks} from '../dist/live/club-news.mjs';
import {currentReports,reportsSignature} from '../dist/live/pregame.mjs';
import {createEngine} from '../dist/core/engine.mjs';
import replays from '../dist/data/club-replays.json' with {type:'json'};
import registry from '../dist/data/club-sources.json' with {type:'json'};
import audit from '../dist/data/club-source-audit.json' with {type:'json'};

test('pilot accounts for every team in the two audited league directories',()=>{
  for(const membership of audit.memberships){
    assert.deepEqual(membership.missingIds,[]);
    assert.deepEqual(membership.extraIds,[]);
    const clubs=registry.clubs.filter(c=>c.league===membership.league);
    assert.equal(clubs.length,membership.providerCount);
    assert.equal(audit.checks.filter(c=>c.league===membership.league).length,clubs.length);
    assert.ok(clubs.every(c=>c.verificationUrl&&c.url&&c.newsUrl));
  }
});

for(const replay of replays.cases){
  test('dated club report replays '+replay.id+' before kickoff',()=>{
    assert.ok(Date.parse(replay.afterAt)<Date.parse(replay.event.start));
    const engine=createEngine({events:[replay.event,...replay.history],updates:replay.reports,leagues:replay.leagues});
    assert.equal(engine.context(replay.event,replay.beforeAt).availability.length,0);
    assert.ok(engine.context(replay.event,replay.afterAt).availability.some(r=>r.status==='out'));
    assert.notDeepEqual(engine.forecast(replay.event,replay.beforeAt).probability,engine.forecast(replay.event,replay.afterAt).probability);
  });
}
const event=replays.cases[0].event,at='2026-01-02T15:00:00Z';
const row=(status,sourceUpdatedAt,extra={})=>({id:'news',eventId:event.id,type:'availability',side:'away',player:'Riccardo Calafiori',
  status,at,observedAt:at,sourceUpdatedAt,source:{name:'Club',url:'https://www.arsenal.com/news/one'},
  gameSpecific:true,confirmed:true,authority:'team',clubReport:true,...extra});

test('club confirmation overrides general feed, preserves conflicts, and accepts a later resolution',()=>{
  const club=row('in','2026-01-02T12:00:00Z');
  const stale=row('out','2026-01-01T10:00:00Z',{gameSpecific:false,confirmed:false,clubReport:false,authority:undefined,source:{name:'ESPN',url:'https://espn.com/'}});
  assert.equal(currentReports([stale],[club])[0].status,'in');
  assert.equal(currentReports([club],[stale])[0].status,'in');
  const opposing=row('out','2026-01-02T12:15:00Z',{source:{name:'Club second statement',url:'https://www.arsenal.com/news/two'}});
  const conflict=currentReports([club],[opposing])[0];
  assert.equal(conflict.status,'questionable');
  assert.equal(conflict.playChance,0.5);
  const resolved={...opposing,status:'in',sourceUpdatedAt:'2026-01-02T14:00:00Z'};
  const after=currentReports([conflict],[resolved])[0];
  assert.equal(after.status,'in');
  assert.equal(reportsSignature([after]),reportsSignature(currentReports([after],[resolved])));
});

test('training news yields no availability and club failures keep last success',async()=>{
  const article={url:'https://www.arsenal.com/news/training',title:'Bournemouth Saturday preparation',
    body:'Riccardo Calafiori joined the squad for training ahead of Bournemouth on Saturday.',publishedAt:'2026-01-02T12:00:00Z'};
  assert.deepEqual(clubArticleUpdates(event,'away',article,[{name:'Riccardo Calafiori'}],at),[]);
  assert.deepEqual(clubArticleUpdates({...event,start:'2026-02-03T17:30:00Z'},'away',
    {...article,body:'Riccardo Calafiori is out for Bournemouth on Saturday.'},[{name:'Riccardo Calafiori'}],at),[]);
  const result=await clubChecks(event,{}, {now:Date.parse(at),read:async()=>{throw Error('503');}});
  assert.ok(result.checks.every(c=>!c.ok));
  const before=result.checks.map(c=>({...c,lastSuccessAt:'2026-01-01T12:00:00Z'}));
  assert.ok(mergeClubChecks(before,result.checks).every(c=>c.lastSuccessAt==='2026-01-01T12:00:00Z'));
  assert.deepEqual(currentReports([row('out','2026-01-02T12:00:00Z')],result.updates).map(r=>r.status),['out']);
});

test('original article markup provides a dated confirmation without training inference',()=>{
  const html='<article><h1>Bournemouth on Saturday</h1><time datetime="2026-01-02T10:40:00Z"></time><p>We will be definitely without defenders Riccardo Calafiori and Cristhian Mosquera.</p></article>';
  const article=parseClubArticle(html,'https://www.arsenal.com/news/one');
  const updates=clubArticleUpdates(event,'away',article,[{name:'Riccardo Calafiori'},{name:'Cristhian Mosquera'}],at);
  assert.deepEqual(updates.map(r=>r.status),['out','out']);
});
