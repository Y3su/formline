import assert from 'node:assert/strict';
import test from 'node:test';
import { scoreTable } from '../dist/core/soccer.mjs';
import { sum } from '../dist/core/math.mjs';
import { soccerGoalSummary } from '../dist/views.mjs';

test('soccer headline shows the mode probability, mean and chance of three or more goals together', () => {
  const rate = { home: 1.34, away: 1.49 };
  const forecast = { ...scoreTable(rate.home, rate.away), total: rate.home + rate.away };
  const markup = soccerGoalSummary(forecast);
  assert.match(markup, /1 – 1 <small>\(11\.8%\)/);
  assert.match(markup, /Expected total goals<\/dt><dd>2\.83/);
  assert.match(markup, /Chance of 3\+ goals<\/dt><dd>53\.8%/);
});

test('low-score correction changes exact outcomes while preserving goal means and total probability', () => {
  const base = scoreTable(1.34, 1.49);
  const corrected = scoreTable(1.34, 1.49, 0.12);
  assert.notEqual(corrected.probability.draw, base.probability.draw);
  assert.ok(Math.abs(sum(Object.values(corrected.totals)) - 1) < 1e-10);
  assert.ok(Math.abs(sum(Object.entries(corrected.totals).map(([goals, p]) => Number(goals) * p)) - 2.83) < 1e-10);
  const over = forecast => sum(Object.entries(forecast.totals).filter(([goals]) => Number(goals) >= 3).map(([, p]) => p));
  assert.ok(Math.abs(over(corrected) - over(base)) < 1e-10);
});
