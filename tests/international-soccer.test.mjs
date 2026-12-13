import test from 'node:test';
import assert from 'node:assert/strict';
import { internationalSoccer, isIndependentSoccer } from '../dist/catalog/international-soccer.mjs';
import { competitionProfiles, majorSoccerAliases, buildCompetitionProfile, fallbackModelFixtures, enrichCompetition } from '../dist/catalog/models.mjs';
import { mergeSchedules } from '../dist/catalog/library.mjs';
import { catalogSoccerEvent } from '../dist/catalog/soccer-forecast.mjs';
import { apiResponse } from '../dist/live/api.mjs';

test('UEFA club and national-team competitions are selectable without inventing a Philippine listing', () => {
  for (const id of ['118587', '118593', '2252762']) assert.ok(majorSoccerAliases.has('ph-soccer-' + id));
  for (const league of internationalSoccer) {
    assert.ok(majorSoccerAliases.has(league.id));
    assert.equal(isIndependentSoccer(league.id), true);
    assert.equal(league.listed, false);
    assert.equal(new URL(league.url).hostname, 'www.espn.com');
  }
  assert.equal(isIndependentSoccer('feed-soccer-unknown'), false);
});

test('UEFA sportsbook aliases merge with the independent fixture once', () => {
  for (const [id, profile, boardNames, names] of [
    ['118587', 'uefa.champions', ['Viking', 'Feyenoord'], ['Viking FK', 'Feyenoord Rotterdam']],
    ['118587', 'uefa.champions', ['Borussia Dortmund', 'Internazionale Milano'], ['Borussia Dortmund', 'Internazionale']],
    ['118593', 'uefa.europa', ['Anderlecht', 'TSG 1899 Hoffenheim'], ['Anderlecht', 'TSG Hoffenheim']],
    ['2252762', 'uefa.europa.conf', ['Kairat', 'CS Universitatea Craiova'], ['Kairat Almaty', 'Universitatea Craiova']]
  ]) {
    const path = competitionProfiles.find(row => row.id === profile).path;
    const start = '2026-12-10T17:45:00Z';
    const league = { id: 'ph-soccer-' + id, sport: 'soccer', name: profile,
      url: 'https://1xbet-ph-mobi.com/en/line/' + path,
      fixtures: [{ id: 'board-1', home: boardNames[0], away: boardNames[1], start }] };
    const data = { profiles: { [profile]: { id: profile, fixtures: [{
      id: '1234', home: { name: names[0] }, away: { name: names[1] }, start
    }] } } };
    const enriched = enrichCompetition(league, data);
    assert.equal(enriched.fixtures[0].providerId, '1234');
    assert.equal(mergeSchedules(enriched, fallbackModelFixtures(league, data)).length, 1);
  }
});

test('Nations League keeps an upcoming fixture searchable with sparse history and rejects a different tournament', async () => {
  const league = internationalSoccer.find(row => row.providerProfile === 'uefa.nations');
  const spec = competitionProfiles.find(row => row.competitionId === league.id);
  const now = Date.parse('2026-11-10T00:00:00Z');
  const start = '2026-11-12T19:45:00Z';
  const fixture = {
    id: '12345', uid: 's:600~l:2395~e:12345~c:12345', date: start, timeValid: true,
    status: { type: { name: 'STATUS_SCHEDULED' } },
    competitors: [
      { homeAway: 'home', team: { id: '1', displayName: 'Portugal', abbreviation: 'POR' } },
      { homeAway: 'away', team: { id: '2', displayName: 'France', abbreviation: 'FRA' } }
    ]
  };
  const board = { leagues: [{ slug: 'uefa.nations', id: '2395', name: 'UEFA Nations League' }],
    events: [{ competitions: [fixture] }] };
  const profile = await buildCompetitionProfile(spec, { now, get: async () => board });
  assert.equal(profile.fixtures.length, 1);
  assert.equal(profile.fixtures[0].projection, undefined);
  const rows = fallbackModelFixtures(league, { profiles: { [spec.id]: profile } });
  assert.equal(rows[0].independent, true);
  assert.equal(rows[0].providerId, '12345');
  const event = catalogSoccerEvent(league, rows[0]);
  assert.equal(event.league, 'feed-soccer-uefa.nations');
  assert.equal(event.knockout, undefined);
  assert.match(spec.rule, /90 minutes/);
  await assert.rejects(buildCompetitionProfile(spec, { now, get: async () => ({
    ...board, leagues: [{ slug: 'uefa.champions', id: '775', name: 'UEFA Champions League' }]
  }) }), /Scoreboard unavailable/);
  const response = await apiResponse(new Request('https://formline.test/api/context/feed-soccer-unknown/12345'));
  assert.equal(response.status, 503);
});
