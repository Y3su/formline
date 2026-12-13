export const HOURS = 3_600_000;
export const DAYS = 24 * HOURS;
export const ms = value => new Date(value).getTime();
export const iso = value => new Date(value).toISOString();
export const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
export const sum = values => values.reduce((total, value) => total + value, 0);
export const avg = (values, fallback = 0) => values.length ? sum(values) / values.length : fallback;
export const shrink = (values, prior, weight) => (sum(values) + prior * weight) / (values.length + weight);
export const round = (n, digits = 1) => Number(n.toFixed(digits));
export const slug = name => String(name).normalize('NFKD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '');
export const opposite = side => side === 'home' ? 'away' : 'home';
export const sides = ['home', 'away'];
export const isNumber = value => typeof value === 'number' && Number.isFinite(value);

export function normalCdf(value) {
  const x = Math.abs(value);
  const t = 1 / (1 + 0.2316419 * x);
  const tail = Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI) *
    t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + 1.330274429 * t))));
  return value >= 0 ? 1 - tail : tail;
}

// The underlying statistic is measured in integers. Whole-number lines can push.
export function overUnder(mean, deviation, line, minimum = -Infinity) {
  if (line < minimum) return { over: 1, under: 0, push: 0 };
  const upper = normalCdf((Math.floor(line) + 0.5 - mean) / deviation);
  const lower = line === minimum ? 0 : normalCdf((Math.ceil(line) - 0.5 - mean) / deviation);
  return { over: 1 - upper, under: lower, push: Math.max(0, upper - lower) };
}

export function poisson(rate, max = 18) {
  const probabilities = [Math.exp(-rate)];
  for (let goals = 1; goals <= max; goals++) probabilities.push(probabilities[goals - 1] * rate / goals);
  return probabilities;
}

export const eloChance = (home, away) => 1 / (1 + 10 ** ((away - home) / 400));

export function pairOutcome(home, away) {
  return home === away ? 'draw' : home > away ? 'home' : 'away';
}

export function accumulate(target, key, amount) {
  target[key] = (target[key] ?? 0) + amount;
}
