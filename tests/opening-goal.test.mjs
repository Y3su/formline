import test from 'node:test';
import assert from 'node:assert/strict';
import { readOpeningMatch, openingLineups } from '../dist/core/opening-goal.mjs';
import { expansionForecast, openingForecast } from '../dist/live/opening-goal.mjs';
import { openingGoalPanel } from '../dist/live/opening-goal-panel.mjs';
import { historyTotals, openingHistoryPanel, soccerStandingsPanel, openingReplay, openingReplayAt } from '../dist/live/opening-history-panel.mjs';
import { normalizeStandings } from '../dist/live/soccer-standings.mjs';
import { readDirectTable } from '../dist/live/domestic-table-sources.mjs';
import { teamOpeningInputs, teamOpeningProbability } from '../dist/core/team-opening-goal.mjs';
import savedTables from '../dist/data/soccer-standings-snapshot.json' with { type: 'json' };
import { normalizeExpansionBoard, retainExpansionWindow } from '../scripts/audit-opening-expansion.mjs';
import { checkOpeningResults } from '../dist/live/opening-updates.mjs';

const start = '2026-12-12T15:00:00Z';
const fixture = { id: '123', start, home: '1', away: '2', score: [1, 0] };
const goal = seconds => ({ scoringPlay: true, team: { id: '1' }, clock: { value: seconds }, period: { number: 1 } });
const overturned = { ...goal(40), scoringPlay: false };
const fullTime = { type: { type: 'end-regular-time' } };
const summary = events => ({
  header: { competitions: [{ id: fixture.id, date: start, status: { type: { completed: true } },
    competitors: [{ id: '1', homeAway: 'home' }, { id: '2', homeAway: 'away' }] }] },
  keyEvents: [...events, fullTime]
});

test('the expansion audit requires the right competition and preserves the UEFA match phase', () => {
  const league = 'uefa.europa';
  const board = {
    leagues: [{ slug: league, id: '776' }],
    events: [{ season: { year: 2025, slug: 'round-of-16' }, competitions: [{
      uid: 's:600~l:776~e:123~c:123', id: '123', date: '2026-03-12T18:00:00Z',
      status: { type: { completed: true } }, competitors: []
    }] }]
  };
  assert.equal(normalizeExpansionBoard(board, league)[0].phase, 'round-of-16');
  assert.throws(() => normalizeExpansionBoard(board, 'uefa.europa.conf'), /mismatched scoreboard/);
  board.events[0].season.slug = 'qualifying';
  assert.throws(() => normalizeExpansionBoard(board, league), /unverified competition, season or phase/);
});

test('a failed audit refresh can retain evidence within the requested cutoff', () => {
  const check = { month: '2026-12', checkedAt: '2026-12-15T00:00:00Z', completed: 2 };
  const eligible = { ...fixture, openingGoals: [] };
  const newer = { id: '124', start: '2026-12-12T20:00:00Z', openingGoals: [] };
  const saved = { boards: [check], matches: [eligible, newer] };
  assert.deepEqual(retainExpansionWindow(saved, '2026-12', Date.parse('2026-12-12T22:00:00Z')),
    { rows: [eligible], check });
});

test('expanded forecasts fall back to the previous comparable phase and exclude later observations', () => {
  const date='2026-12-09T15:50:00Z';
  const event={sport:'soccer',league:'ph-soccer-118593',providerFeed:'soccer/uefa.europa',providerId:'23',
    start:'2026-12-10T17:45:00Z',openingPhase:'league-phase',home:{id:'1'},away:{id:'2'}};
  const match=(id,season,start,goals=[],phase='league-phase',available)=>
    [String(id),season,start,'1','2',goals,phase,null,null,available];
  const prior=Array.from({length:100},(_,i)=>match(i,2025,'2025-11-01T16:00:00Z',i<10?[['1',44]]:[]));
  const rows=[...prior,match(101,2026,'2026-12-08T16:00:00Z',[['2',299]]),
    match(102,2026,'2026-12-08T16:00:00Z',[['2',10]],'league-phase','2026-12-10T12:30:00Z'),
    match(103,2025,'2026-03-13T16:00:00Z',[['2',150]],'round-of-16'),match(104,2026,'2026-12-09T13:00:00Z',null)];
  const archive={competitions:{'uefa.europa':{through:date,rows}}};
  const result=expansionForecast(event,date,[],archive);
  assert.equal(result.average,11/101);
  assert.equal(result.kind,'matchup');
  assert.equal(result.pair.clubs[0].n,101);
  assert.deepEqual(result.seasons,[{season:2026,n:1},{season:2025,n:100}]);
  assert.equal(expansionForecast({...event,openingPhase:'round-of-16'},date,[],archive).sample,1);
  assert.equal(expansionForecast({...event,openingPhase:null},date,[],archive).kind,'unavailable');
  assert.equal(expansionForecast({...event,providerFeed:'soccer/uefa.europa.conf'},date,[],archive),null);
});

test('expanded domestic history appears on the existing Champions League matchup without depending on a table', () => {
  const event={sport:'soccer',league:'ph-soccer-118587',providerId:'401915368',start:'2026-12-09T20:00:00Z',
    home:{name:'Borussia Dortmund',id:'124'},away:{name:'Internazionale',id:'110'}};
  const panel=openingHistoryPanel(event,false,'2026-12-09T15:50:00Z');
  assert.match(panel,/<h4>Bundesliga<\/h4><p class="source-line">\d+ verified matches/);
  assert.match(panel,/<h4>Serie A<\/h4><p class="source-line">\d+ verified matches/);
  assert.match(panel,/Goal-clock source/);
  assert.match(openingHistoryPanel(event,true,'2026-12-09T15:50:00Z'),/Season 2025\/26/);
});

test('a failed current-season provider check leaves saved live clocks and timestamps intact',async()=>{
  const result=['123',2026,'2026-12-08T12:00:00Z','1','2',[['1',100]],'league'];
  const checked='2026-12-10T08:00:00Z';
  const previous={through:checked,lastSuccess:checked,records:{123:result},names:{1:'Home'}};
  const state=await checkOpeningResults('esp.1',previous,Date.parse('2026-12-10T09:00:00Z'),async()=>{throw Error('Provider unavailable');});
  assert.deepEqual(state.records,previous.records);
  assert.equal(state.lastSuccess,checked);
  assert.equal(state.attemptedAt,'2026-12-10T09:00:00.000Z');
  assert.match(state.error,/Saved goal clocks/);
});

test('a live check uses ESPN’s supported month format and keeps a verified quiet window',async()=>{
  const at='2026-12-10T09:00:00Z';
  const state=await checkOpeningResults('esp.1',null,Date.parse(at),async url=>{
    assert.equal(new URL(url).searchParams.get('dates'),'202612');
    return {leagues:[{id:'740',slug:'esp.1'}],events:[]};
  });
  assert.equal(state.error,undefined);
  assert.equal(state.through,'2026-12-10T09:00:00.000Z');
  assert.deepEqual(state.records,{});
});

test('the five-minute label uses the numeric clock and excludes overturned or unauditable goals', () => {
  assert.equal(readOpeningMatch(summary([goal(299)]), fixture).early, 1);
  assert.equal(readOpeningMatch(summary([overturned, goal(300)]), fixture).early, 0);
  assert.equal(readOpeningMatch(summary([goal(undefined)]), fixture), null);
  assert.equal(readOpeningMatch(summary([]), fixture), null);
  assert.equal(readOpeningMatch(summary([]), { ...fixture, score: [0, 0] }).early, 0);
  assert.equal(readOpeningMatch(summary([goal(100)]), { ...fixture, away: '3' }), null);
});

test('archive preserves every credited goal before 05:00, including on both sides', () => {
  const awayOwnGoal = { ...goal(138), team: { id: '2' }, type: { type: 'own-goal' } };
  const shootout = { ...goal(0), period: { number: 5 } };
  const later = { ...goal(120), period: { number: 2 } };
  const record = readOpeningMatch(summary([goal(299), later, awayOwnGoal, goal(27), goal(300), shootout]),
    { ...fixture, score: [4, 1] });
  assert.deepEqual(record.openingGoals, [{ teamId: '1', seconds: 27 }, { teamId: '2', seconds: 138 }, { teamId: '1', seconds: 299 }]);
  assert.equal(record.first, 27);
  assert.deepEqual(readOpeningMatch(summary([goal(303)]), fixture).openingGoals, []);
});

test('a missing full-time marker requires matching independent evidence', () => {
  const data = summary([goal(138)]);
  data.header.competitions[0].status.type.name = 'STATUS_FULL_TIME';
  data.keyEvents.pop();
  data.commentary = [{ text: 'Match ends, Home 1, Away 0.' }];
  const official = { ...fixture, url: 'https://example.org/report' };
  assert.equal(readOpeningMatch(data, fixture), null);
  assert.equal(readOpeningMatch(data, fixture, { ...official, score: [0, 1] }), null);
  assert.equal(readOpeningMatch(data, fixture, { ...official, id: '456' }), null);
  const record = readOpeningMatch(data, fixture, official);
  assert.equal(record.fullTimeSource, official.url);
  assert.deepEqual(record.openingGoals, [{ teamId: '1', seconds: 138 }]);
});

test('the team-history model uses earlier results and exactly preserves the average with zero weights', () => {
  const rows=Array.from({length:8},(_,i)=>[String(i),2026,'2026-11-0'+(i+1)+'T16:00:00Z',
    i<4?'1':'2',String(i+3),i%2?[]:[[i<4?'1':'2',90]]]);
  const league='uefa.champions';
  const event={home:'1',away:'2',start:'2026-11-12T20:00:00Z'};
  const at='2026-11-12T18:30:00Z';
  const makeHistory=source=>({competitions:{[league]:{rows:source}}});
  const original=teamOpeningInputs(makeHistory(rows),league,event,at);
  const future=['later',2026,event.start,'1','2',[['2',10]]];
  assert.deepEqual(teamOpeningInputs(makeHistory([...rows,future]),league,event,at),original);
  assert.ok(original.features.some(value=>value!==0));
  assert.equal(teamOpeningProbability(66/464,original.features,[0,0]),66/464);
  assert.notEqual(teamOpeningProbability(66/464,original.features,[0.5,0.5]),66/464);
});

test('the Champions League forecast explains the fallback and keeps the original audit in its sources', () => {
  const saved=openingForecast(openingReplay,openingReplayAt);
  const markup=openingGoalPanel(openingReplay,{forecast:{openingGoal:saved}});
  assert.equal(saved.kind,'average');
  assert.match(markup,/team-history model tied the average on 172 later matches/);
  assert.match(markup,/<summary>Cutoff and sources<\/summary><p>398 of 464/);
});

test('PSV–Atlético replay shows dated club evidence and both verified league tables', () => {
  const current = historyTotals('ned.1', '148', 2026, openingReplayAt);
  assert.equal(current.matches.length, 15);
  assert.equal(current.goalsFor, 3);
  assert.equal(current.goalsAgainst, 0);
  assert.ok(current.matches.every(match => Date.parse(match.start) < Date.parse(openingReplayAt)));
  assert.ok(current.matches.some(match => match.for.includes(46)));
  assert.equal(historyTotals('ned.1', '1068', 2026, openingReplayAt), null);
  const markup = openingHistoryPanel(openingReplay, false, openingReplayAt);
  assert.match(markup, /Goals before 05:00 by team/);
  assert.match(markup, /3 scored · 3\/15 matches/);
  assert.match(markup, /0–0 at 05:00/);
  assert.match(openingHistoryPanel(openingReplay, true, openingReplayAt), /Season 2025\/26/);
  const standings = soccerStandingsPanel(openingReplay);
  assert.match(standings, /31 of 36/);
  assert.match(standings, /1 of 18/);
  assert.match(standings, /20 of 36/);
  assert.match(standings, /3 of 20/);
  assert.doesNotMatch(standings, /Check standings/);
});

test('the standings feed validates both competition and season', () => {
  const stats = Object.entries({ rank: 1, gamesPlayed: 7, points: 15, pointDifferential: 5 }).map(([name,value])=>({name,value}));
  const body = { id: '11', season: { year: 2026, displayName: '2026-27 Dutch Eredivisie' },
    children: [{ standings: { entries: [{ team: { id: '148', displayName: 'PSV Eindhoven' }, stats }] } }] };
  assert.deepEqual(normalizeStandings(body, 'ned.1', 2026, openingReplayAt).rows[0],
    { id: '148', team: 'PSV Eindhoven', rank: 1, played: 7, points: 15, goalDifference: 5 });
  assert.throws(()=>normalizeStandings(body, 'esp.1', 2026, openingReplayAt), /mismatch/);
  assert.throws(()=>normalizeStandings(body, 'ned.1', 2025, openingReplayAt), /mismatch/);
});

test('every captured Champions League club matches one domestic table, including Slovan and Shakhtar', () => {
  const { ['uefa.champions']: champions, ...domestic } = savedTables;
  assert.equal(champions.rows.length, 36);
  for (const club of champions.rows) {
    assert.equal(Object.values(domestic).filter(table=>table.rows.some(row=>row.id===club.id)).length, 1, club.team);
  }
  const slovan = { ...openingReplay, openingReplay:false, providerId:'401915282', start:'2026-12-09T17:45:00Z',
    home:{id:'521',name:'Slovan Bratislava'},away:{id:'493',name:'Shakhtar Donetsk'} };
  const markup=soccerStandingsPanel(slovan);
  assert.match(markup,/Official Niké liga table/);
  assert.match(markup,/Official Ukrainian Premier League table/);
  assert.match(markup,/2 of 12<\/strong> · 35 pts/);
  assert.match(markup,/2 of 16<\/strong> · 32 pts/);
  assert.doesNotMatch(markup,/Verified standings unavailable/);
  assert.doesNotMatch(soccerStandingsPanel({...slovan,start:'2026-12-09T11:00:00Z'}),/35 pts|32 pts/);
});

test('the Niké liga adapter rejects the wrong season and duplicate or incomplete rows', () => {
  const headers=['#','','Klub','Z','V','R','P','G+','G-','RG','B'];
  const row=(id,rank)=>'<tr><td>'+rank+'</td><td></td><td><img alt="Club '+id+'" src="crest"><a href="/tim/2026/'+id+'-club">Club</a></td>'+
    '<td>17</td><td>10</td><td>5</td><td>2</td><td>37</td><td>16</td><td>21</td><td>35</td></tr>';
  const build=(rows,year='2026/2027')=>'<select><option selected>'+year+'</option></select><table><tr>'+headers.map(h=>'<th>'+h+'</th>').join('')+'</tr>'+rows.join('')+'</table>';
  const rows=Array.from({length:12},(_,i)=>row(i+1,i+1));
  const parsed=readDirectTable(build(rows),'svk.1',2026,'2026-12-09T12:00:00Z');
  assert.equal(parsed.rows.find(row=>row.team==='Club 6').id,'521');
  assert.throws(()=>readDirectTable(build(rows,'2025/2026'),'svk.1',2026,openingReplayAt),/season/);
  assert.throws(()=>readDirectTable(build(rows.slice(1)),'svk.1',2026,openingReplayAt),/partial/);
  assert.throws(()=>readDirectTable(build([...rows.slice(1),rows[1]]),'svk.1',2026,openingReplayAt),/Duplicate/);
});

test('lineups confirmed before kickoff revise the display and preserve the released competition rate', () => {
  const event = { league: 'EPL', sport: 'soccer', start, home: { id: '1', name: 'Home' }, away: { id: '2', name: 'Away' } };
  const before = '2026-12-12T12:00:00Z', after = '2026-12-12T14:00:00Z';
  const sheets = ['home','away'].map(side => ({
    type: 'lineup', side, confirmed: true, observedAt: after, source: { name: 'Team sheet', url: 'https://example.org/lineup' },
    players: Array.from({ length: 11 }, (_, i) => ({ name: 'Player ' + i, starter: true }))
  }));
  assert.deepEqual(openingLineups(sheets, before), [null, null]);
  const original = openingForecast(event, before, sheets);
  assert.equal(original.stage, 'provisional');
  assert.equal(openingForecast(event, after, [{ ...sheets[0], confirmed: false }, sheets[1]]).stage, 'provisional');
  const updated = openingForecast(event, after, sheets);
  assert.equal(updated.stage, 'confirmed');
  assert.equal(updated.kind, 'average');
  assert.equal(updated.yes, original.yes);
  assert.equal(openingForecast(event, start, sheets), null);
  assert.equal(openingForecast({ ...event, league: 'ph-soccer-118593' }, before), null);
  const markup = openingGoalPanel(event, { forecast: { openingGoal: updated } }, [{ forecast: { openingGoal: original } }]);
  assert.match(markup, /Starting lineups confirmed/);
  assert.match(markup, /unchanged/);
  assert.match(markup, /matching price and rules unverified/);
});
