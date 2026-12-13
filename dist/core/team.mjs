import { DAYS, avg, clamp, isNumber, ms, opposite, overUnder, sides, slug, sum } from './math.mjs';
import { PLAY_CHANCE } from './profiles.mjs';

export function daysRest(team, at) {
  return team.recent.length ? clamp((ms(at) - ms(team.recent[0].event.start)) / DAYS, 0, 14) : null;
}

export function records(team, location = null) {
  return location ? team.recent.filter(game => game.side === location && !game.event.neutral) : team.recent;
}

export function box(sample, side = sample.side) {
  return sample.event.result.teams?.[side] ?? {};
}

export function attackHistory(team, venue, field) {
  return records(team, venue).slice(0, 12).map(game => ({
    own: field(game, game.side), against: field(game, opposite(game.side))
  }));
}

export function playerArchive(team, limit = 8) {
  const roster = new Map();
  const sample = team.recent.filter(record => box(record).players?.length &&
    team.at - ms(record.event.start) <= (record.event.sport === 'nfl' ? 240 : 180) * DAYS).slice(0, limit);
  for (const [index, record] of sample.entries()) {
    for (const player of box(record).players) {
      if (!roster.has(player.id)) roster.set(player.id, { id: player.id, name: player.name, role: player.role, age: index, games: [] });
      roster.get(player.id).games.push(player);
    }
  }
  return { players: [...roster.values()], games: sample.length };
}

export function withStatuses(context, side, statuses = context.availability) {
  return statuses.filter(status => status.side === side);
}

export function statusFor(player, statuses) {
  return statuses.find(status => status.playerId === player.id || slug(status.player) === slug(player.name));
}

export const chance = status => status ? status.playChance ?? PLAY_CHANCE[status.status] : 1;
export const missed = status => 1 - chance(status) + (status.status === 'limited' ? 0.16 : 0);

export function combinedTeamForecast(expected, profile, allowTie) {
  const margin = expected.home - expected.away;
  const total = expected.home + expected.away;
  const lines = overUnder(margin, profile.marginSd, 0);
  return {
    expected, margin, total, marginSd: profile.marginSd, totalSd: profile.totalSd,
    probability: allowTie ?
      { home: lines.over, draw: lines.push, away: lines.under } :
      { home: lines.over + lines.push / 2, away: lines.under + lines.push / 2 }
  };
}

export const recentValues = (games, stat) => games.map(game => game[stat]).filter(isNumber);
export const playerAverage = (player, stat) => avg(recentValues(player.games, stat));
export const uncertainty = (mean, values, floor) => {
  const variance = avg(values.map(value => (value - mean) ** 2));
  return Math.max(floor, Math.sqrt(variance));
};
export const sideMap = fn => Object.fromEntries(sides.map(side => [side, fn(side)]));

export function coveredFeatures(context, list = []) {
  const metrics = list.filter(Boolean);
  if (context.availability.length) metrics.push('Pregame availability');
  if (Object.keys(context.lineups).length) metrics.push('Starting lineups');
  return metrics;
}

export function attackRates(team, profile, weight) {
  const window = team.recent.slice(0, 12);
  return {
    scored: (sum(window.map(game => game.own)) + profile.base * weight) / (window.length + weight),
    conceded: (sum(window.map(game => game.against)) + profile.base * weight) / (window.length + weight)
  };
}
