import assert from 'node:assert/strict';
import test from 'node:test';
import { regulationScore } from '../scripts/soccer-results.mjs';

const fixture = { id: '401858765', start: '2026-02-25T20:00:00Z', status: 'STATUS_FINAL_AET',
  home: { id: '111' }, away: { id: '432' }, score: [3, 2] };
const goal = (team, period) => ({ scoringPlay: true, team: { id: team }, period: { number: period } });
const end = { type: { type: 'end-regular-time' }, period: { number: 2 } };
const summary = (match, plays) => ({ header: { competitions: [{ id: match.id, date: match.start,
  status: { type: { name: match.status } }, competitors: [{ id: '111', homeAway: 'home' }, { id: '432', homeAway: 'away' }] }] },
keyEvents: plays });

test('regulation results exclude extra-time goals and shootout kicks', () => {
  assert.deepEqual(regulationScore(fixture, summary(fixture,
    [goal('111', 1), goal('111', 2), goal('111', 2), end, goal('432', 3), goal('432', 4)])), [3, 0]);
  const penalties = { ...fixture, status: 'STATUS_FINAL_PEN', score: [1, 1] };
  assert.deepEqual(regulationScore(penalties, summary(penalties,
    [goal('111', 1), goal('432', 2), end, goal('111', 5), goal('432', 5), goal('111', 5)])), [1, 1]);
  assert.deepEqual(regulationScore({ ...fixture, status: 'STATUS_FULL_TIME' }), [3, 2]);
});

test('a mismatched or incomplete knockout timeline cannot establish the regulation score', () => {
  const plays = [goal('111', 1), goal('111', 2), goal('111', 2), end, goal('432', 3), goal('432', 4)];
  assert.equal(regulationScore(fixture, summary({ ...fixture, id: '999' }, plays)), null);
  assert.equal(regulationScore(fixture, summary(fixture, plays.slice(0, -1))), null);
  assert.equal(regulationScore(fixture, summary(fixture, plays.filter(play => play !== end))), null);
});
