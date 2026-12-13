import calibrations from '../data/soccer-calibrations.json' with { type: 'json' };
import { accumulate, clamp, isNumber, opposite, pairOutcome, poisson, shrink } from './math.mjs';
import { attackHistory, box, coveredFeatures, daysRest, missed, sideMap, withStatuses } from './team.mjs';

function goalSignal(game, side) {
  const goals = side === game.side ? game.own : game.against;
  const xg = box(game, side).xg;
  return isNumber(xg) ? xg * 0.72 + goals * 0.28 : goals;
}

function profileForm(team, side, neutral, base) {
  const all = attackHistory(team, null, goalSignal);
  const local = neutral ? [] : attackHistory(team, side, goalSignal);
  return {
    attack: shrink(local.map(game => game.own), shrink(all.map(game => game.own), base, 5), 6),
    defense: shrink(local.map(game => game.against), shrink(all.map(game => game.against), base, 5), 6),
    xgCount: team.recent.slice(0, 12).filter(game => isNumber(box(game).xg)).length
  };
}

export function lowScoreFactor(homeGoals, awayGoals, homeRate, awayRate, rho) {
  if (homeGoals === 0 && awayGoals === 0) return 1 - homeRate * awayRate * rho;
  if (homeGoals === 0 && awayGoals === 1) return 1 + homeRate * rho;
  if (homeGoals === 1 && awayGoals === 0) return 1 + awayRate * rho;
  if (homeGoals === 1 && awayGoals === 1) return 1 - rho;
  return 1;
}

export function calibratedGoalRates(expected, calibration) {
  return sideMap(side => expected[side] * calibration.scale[side]);
}

// Keep the four adjusted score probabilities positive, including at extreme rates.
export function admissibleRho(rho, home, away) {
  return clamp(rho, -0.99 / Math.max(home, away), 0.99 / Math.max(1, home * away));
}

export function scoreTable(home, away, rho = 0) {
  rho = admissibleRho(rho, home, away);
  const probabilities = { home: 0, draw: 0, away: 0 };
  const totals = {};
  const scores = [];
  const h = poisson(home), a = poisson(away);
  let btts = 0;
  for (const [homeGoals, homeP] of h.entries()) {
    for (const [awayGoals, awayP] of a.entries()) {
      const p = homeP * awayP * lowScoreFactor(homeGoals, awayGoals, home, away, rho);
      probabilities[pairOutcome(homeGoals, awayGoals)] += p;
      accumulate(totals, homeGoals + awayGoals, p);
      if (homeGoals && awayGoals) btts += p;
      scores.push({ home: homeGoals, away: awayGoals, p });
    }
  }
  scores.sort((a, b) => b.p - a.p);
  return { probability: probabilities, scores: scores.slice(0, 5), totals, btts };
}

export function soccer(context, variant, calibration = calibrations[context.event.league]) {
  const { profile, event, home, away } = context;
  const form = variant !== 'baseline';
  const statuses = variant === 'full' ? context.availability : [];
  const rating = clamp((home.rating - away.rating) / 610, -0.54, 0.54);
  const venue = event.neutral ? 0 : profile.home;
  const formData = sideMap(side => profileForm(context[side], side, event.neutral, profile.base));
  const rest = sideMap(side => daysRest(context[side], event.providerId ? event.start : context.at));
  const impact = sideMap(side => withStatuses(context, side, statuses).reduce((value, status) => {
    const amount = status.impact ?? (status.role === 'FWD' ? 0.19 : 0.11);
    if (['GK', 'DEF'].includes(status.role)) value.defense += amount * missed(status);
    else value.attack += amount * missed(status);
    return value;
  }, { attack: 0, defense: 0 }));
  const rawExpected = sideMap(side => {
    const sign = side === 'home' ? 1 : -1;
    const base = profile.base * Math.exp(sign * (rating + venue) / 2);
    if (!form) return base;
    const opponent = opposite(side);
    const recovery = rest[side] === null ? 0 : Math.max(0, 4 - rest[side]) * 0.045;
    const selection = variant === 'full' ? context.lineups[side]?.attackAdjustment ?? 0 : 0;
    return clamp(base + 0.47 * (formData[side].attack - profile.base) +
      0.40 * (formData[opponent].defense - profile.base) - recovery -
      impact[side].attack + impact[opponent].defense + selection, 0.23, 4.6);
  });
  const active = form && calibration && Date.parse(context.at) >= Date.parse(calibration.effectiveFrom);
  const expected = active ? calibratedGoalRates(rawExpected, calibration) : rawExpected;
  const regulation = scoreTable(expected.home, expected.away, active ? calibration.rho : 0);
  let qualification = null;
  if (event.knockout) {
    const extra = event.directPenalties ? { home: 0, draw: 1 } :
      scoreTable(expected.home / 3, expected.away / 3).probability;
    const homeQualifies = regulation.probability.home + regulation.probability.draw * (extra.home + extra.draw / 2);
    qualification = { home: homeQualifies, away: 1 - homeQualifies };
  }
  return {
    ...regulation, expected, total: expected.home + expected.away, qualification, players: {},
    features: coveredFeatures(context, ['Strength rating', form && 'Venue form and rest',
      active && 'League goal calibration',
      form && (formData.home.xgCount + formData.away.xgCount > 0) && 'Historical shot xG']),
    detail: { rest, impact, form: formData }
  };
}
