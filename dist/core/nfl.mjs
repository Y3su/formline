import { avg, clamp, isNumber, opposite, shrink, sum } from './math.mjs';
import { attackRates, box, chance, combinedTeamForecast, coveredFeatures, daysRest, missed,
  playerArchive, recentValues, sideMap, statusFor, uncertainty, withStatuses } from './team.mjs';

const STATS = {
  passing: { usage: 'attempts', rate: 6.7, prior: 20, floor: 44, want: ['QB'] },
  rushing: { usage: 'carries', rate: 4.25, prior: 10, floor: 15, want: ['QB', 'RB', 'FB'] },
  receiving: { usage: 'targets', rate: 7.0, prior: 9, floor: 17, want: ['RB', 'WR', 'TE', 'FB'] }
};
const POSITION_IMPACT = { QB: 6.0, OL: 0.85, LT: 1.2, RT: 0.9, WR: 1.05, RB: 0.55, TE: 0.65, DB: 0.50 };

function opponentYards(team, stat) {
  const pages = team.recent.slice(0, 8).map(game => box(game, opposite(game.side)).players ?? []).filter(list => list.length);
  const prior = stat === 'rushing' ? 115 : 222;
  return clamp(shrink(pages.map(players => sum(players.map(player => player[stat] ?? 0))), prior, 5) / prior, 0.8, 1.2);
}

function projectPlayers(context, side, variant, statuses, weatherPenalty) {
  const roster = playerArchive(context[side], 6);
  const list = withStatuses(context, side, statuses);
  const qbLoss = list.filter(entry => entry.role === 'QB').reduce((total, entry) => Math.max(total, missed(entry)), 0);
  const lineLoss = sum(list.filter(entry => ['OL', 'LT', 'RT'].includes(entry.role)).map(missed));
  const replacement = list.find(entry => entry.role === 'QB' && chance(entry) < 0.5)?.replacements?.[0];
  const receiversOut = sum(list.filter(entry => ['WR', 'TE'].includes(entry.role)).map(missed));
  const players = roster.players.map(player => {
    const status = statusFor(player, list);
    const action = chance(status);
    const rates = {};
    for (const [stat, rule] of Object.entries(STATS)) {
      if (!rule.want.includes(player.role)) continue;
      const values = recentValues(player.games, stat);
      const opportunities = recentValues(player.games, rule.usage);
      const used = sum(opportunities);
      let usage = avg(opportunities);
      if (stat === 'passing' && replacement && player.name === replacement) usage = Math.max(usage, 26);
      if (usage < 1.1) continue;
      if (variant !== 'baseline' && stat === 'receiving') usage *= 1 + Math.min(0.20, receiversOut * 0.12);
      const yardsPer = (sum(values) + rule.rate * rule.prior) / (used + rule.prior);
      const opposition = variant === 'baseline' ? 1 : opponentYards(context[opposite(side)], stat);
      const conditions = stat === 'rushing' ? 1 - lineLoss * 0.025 :
        1 - Math.min(0.30, 0.08 * qbLoss + 0.02 * lineLoss + weatherPenalty / 58);
      const activeMean = clamp(conditions, 0.65, 1.1) * usage * yardsPer * opposition;
      rates[stat] = { mean: activeMean * action, activeMean, usage, sd: uncertainty(avg(values), values, rule.floor) };
    }
    return { id: player.id, name: player.name, role: player.role, action, games: player.games.length, stats: rates };
  }).filter(player => Object.keys(player.stats).length);
  return players.sort((a, b) => Math.max(...Object.values(b.stats).map(s => s.mean)) -
    Math.max(...Object.values(a.stats).map(s => s.mean))).slice(0, 12);
}

export function nfl(context, variant) {
  const { profile, event, home, away } = context;
  const form = variant !== 'baseline';
  const statuses = variant === 'full' ? context.availability : [];
  const weather = variant === 'full' && !event.indoor ? context.weather : null;
  const weatherPenalty = weather ? Math.max(0, (weather.windMph ?? 0) - 12) * 0.15 +
    (weather.rainChance ?? 0) * 0.9 + Math.max(0, 29 - (weather.tempF ?? 45)) * 0.045 : 0;
  const elo = clamp((home.rating - away.rating) / profile.eloScale, -14, 14);
  const court = event.neutral ? 0 : profile.home;
  const rest = sideMap(side => event.restDays?.[side] ?? daysRest(context[side], event.providerId ? event.start : context.at));
  const trend = sideMap(side => attackRates(context[side], profile, 4));
  const loss = sideMap(side => sum(withStatuses(context, side, statuses).map(status =>
    (status.impact ?? POSITION_IMPACT[status.role] ?? 0.40) * missed(status))));
  const expected = sideMap(side => {
    const sign = side === 'home' ? 1 : -1;
    if (!form) return profile.base + sign * (elo + court) / 2;
    const opponent = opposite(side);
    const restFactor = rest[side] === null ? 0 : clamp((rest[side] - 6) * 0.16, -0.8, 0.5);
    return Math.max(7, profile.base + 0.43 * (trend[side].scored - profile.base) +
      0.38 * (trend[opponent].conceded - profile.base) + sign * (elo * 0.78 + court) / 2 +
      restFactor - loss[side] - weatherPenalty);
  });
  return {
    ...combinedTeamForecast(expected, profile, event.phase !== 'postseason'),
    players: sideMap(side => projectPlayers(context, side, variant, statuses, weatherPenalty)),
    features: coveredFeatures(context, ['Strength rating', form && 'Recent scoring and rest', 'Venue', weather && 'Archived forecast']),
    detail: { rest, impact: loss, weather: weather ? { ...weather, penalty: weatherPenalty } : null }
  };
}
