import { accumulate, clamp, sum } from './math.mjs';

function winGame(p) {
  const q = 1 - p;
  return p ** 4 * (1 + 4 * q + 10 * q ** 2) +
    20 * p ** 3 * q ** 3 * p ** 2 / (p ** 2 + q ** 2);
}

function breaker(homeServe, awayServe, initial, target) {
  const cache = new Map();
  const visit = (home, away) => {
    if (Math.max(home, away) >= target && Math.abs(home - away) >= 2) return Number(home > away);
    if (home === target - 1 && away === target - 1) {
      const h = homeServe * (1 - awayServe);
      const a = (1 - homeServe) * awayServe;
      return h / (h + a);
    }
    const key = home * 32 + away;
    if (cache.has(key)) return cache.get(key);
    const sameServer = Math.floor((home + away + 1) / 2) % 2 === 0;
    const p = (sameServer ? initial : 1 - initial) === 0 ? homeServe : 1 - awayServe;
    const value = p * visit(home + 1, away) + (1 - p) * visit(home, away + 1);
    cache.set(key, value);
    return value;
  };
  return visit(0, 0);
}

function setResults(homeServe, awayServe, first, breakerPoints) {
  const hold = [winGame(homeServe), winGame(awayServe)];
  const results = [];
  let scores = new Map([['0:0', 1]]);
  for (let played = 0; played <= 12; played++) {
    const server = (first + played) % 2;
    const next = {};
    for (const [key, weight] of scores) {
      const [h, a] = key.split(':').map(Number);
      if (Math.max(h, a) >= 6 && Math.abs(h - a) >= 2) {
        results.push({ winner: Number(h < a), games: played, next: server, weight });
      } else if (h === 6 && a === 6) {
        const p = breaker(homeServe, awayServe, server, breakerPoints);
        results.push({ winner: 0, games: 13, next: 1 - server, weight: weight * p });
        results.push({ winner: 1, games: 13, next: 1 - server, weight: weight * (1 - p) });
      } else {
        const p = server === 0 ? hold[0] : 1 - hold[1];
        accumulate(next, (h + 1) + ':' + a, p * weight);
        accumulate(next, h + ':' + (a + 1), (1 - p) * weight);
      }
    }
    scores = new Map(Object.entries(next));
  }
  return results;
}

export function tennisDistribution(homeServe, awayServe, bestOf, decidingBreaker = 7) {
  const h = clamp(homeServe, 0.39, 0.82);
  const a = clamp(awayServe, 0.39, 0.82);
  const ordinary = [setResults(h, a, 0, 7), setResults(h, a, 1, 7)];
  const deciding = decidingBreaker === 7 ? ordinary :
    [setResults(h, a, 0, decidingBreaker), setResults(h, a, 1, decidingBreaker)];
  const need = (bestOf + 1) / 2;
  let states = { '0:0:0:0': 0.5, '0:0:0:1': 0.5 };
  const games = {};
  const scorelines = {};
  for (let set = 0; set < bestOf; set++) {
    const next = {};
    for (const [key, weight] of Object.entries(states)) {
      const [hs, as, count, first] = key.split(':').map(Number);
      const tables = hs === need - 1 && as === need - 1 ? deciding : ordinary;
      for (const result of tables[first]) {
        const home = hs + Number(result.winner === 0);
        const away = as + Number(result.winner === 1);
        const total = count + result.games;
        const w = result.weight * weight;
        if (home === need || away === need) {
          accumulate(scorelines, home + ':' + away, w);
          accumulate(games, total, w);
        } else {
          accumulate(next, [home, away, total, result.next].join(':'), w);
        }
      }
    }
    states = next;
  }
  const scores = Object.entries(scorelines).map(([key, p]) => {
    const [home, away] = key.split(':').map(Number);
    return { home, away, p };
  }).sort((left, right) => right.p - left.p);
  const home = sum(scores.filter(score => score.home > score.away).map(score => score.p));
  return {
    scores, games, probability: { home, away: 1 - home },
    total: sum(Object.entries(games).map(([key, weight]) => Number(key) * weight))
  };
}
