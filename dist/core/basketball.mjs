import { avg, clamp, isNumber, opposite, shrink, slug, sum } from './math.mjs';
import { attackRates, box, chance, combinedTeamForecast, coveredFeatures, daysRest, playerArchive,
  recentValues, sideMap, statusFor, uncertainty, withStatuses } from './team.mjs';

const STATS = ['points', 'rebounds', 'assists'];

function rotations(context, side, variant, statuses) {
  const archive = playerArchive(context[side]);
  const lineup = variant === 'full' ? context.lineups[side] : null;
  const ownStatuses = withStatuses(context, side, statuses);
  const declared = lineup?.players ?? [];
  for (const starter of declared) {
    if (!archive.players.some(player => slug(player.name) === slug(starter.name))) {
      archive.players.push({ id: starter.id ?? slug(starter.name), name: starter.name, age: 0, games: [] });
    }
  }
  const depth = archive.players.map(player => {
    const status = statusFor(player, ownStatuses);
    const listed = declared.find(row => slug(row.name) === slug(player.name));
    const wasStarter = player.age === 0 && player.games[0]?.starter === true;
    const starter = status?.status === 'bench' ? false :
      status?.status === 'starter' || listed?.starter === true || (!lineup?.confirmed && wasStarter);
    const minutes = avg(recentValues(player.games, 'minutes'), starter ? 25 : 0);
    const usual = clamp(status?.minutes ?? listed?.minutes ??
      (variant === 'full' && lineup?.confirmed && starter !== wasStarter ? minutes + (starter ? 4 : -4) : minutes),
      0, context.profile.minutes);
    const action = chance(status);
    const tracked = player.age <= 1 || listed || (status && action > 0);
    const normal = tracked ? usual : 0;
    return { ...player, status, normal, usual, starter, action };
  }).filter(player => player.normal >= 4 || player.status || player.starter)
    .sort((a, b) => b.normal - a.normal).slice(0, 15);

  const budget = 5 * context.profile.minutes;
  const scale = Math.min(1, budget / (sum(depth.map(player => player.normal)) || 1));
  for (const player of depth) {
    player.normal *= scale;
    player.minutes = player.normal * player.action * (player.status?.status === 'limited' ? 0.78 : 1);
    player.ceiling = Math.min(context.profile.minutes, Math.max(context.profile.minutes * 0.78, player.normal + 7));
  }

  for (const player of depth.filter(player => player.minutes < player.normal)) {
    const lost = player.normal - player.minutes;
    const nominated = player.status?.replacements?.map(slug) ?? [];
    const sorted = depth.filter(candidate => candidate.id !== player.id && candidate.action >= 0.85 && candidate.normal >= 8)
      .sort((a, b) => {
        const priority = other => (nominated.includes(slug(other.name)) ? 50 : 0) + (other.starter ? 0 : 8) + other.normal;
        return priority(b) - priority(a);
      }).slice(0, 4);
    let left = lost;
    for (let step = 0; step < sorted.length; step++) {
      const other = sorted[step];
      const extra = Math.min(left / (sorted.length - step), Math.max(0, other.ceiling - other.minutes), 8);
      other.minutes += extra;
      left -= extra;
    }
  }
  // Assign unused minutes to active depth without exceeding the regulation team budget.
  let unassigned = budget - sum(depth.map(player => player.minutes));
  const active = depth.filter(player => player.action === 1 && player.normal > 0);
  const room = sum(active.map(player => Math.max(0, player.ceiling - player.minutes)));
  const fill = Math.min(1, unassigned / (room || 1));
  for (const player of active) player.minutes += Math.max(0, player.ceiling - player.minutes) * fill;
  unassigned = budget - sum(depth.map(player => player.minutes));
  return { depth, sample: archive.games, unassigned };
}

export function basketball(context, variant, statuses = context.availability) {
  const { profile, home, away, event } = context;
  const useNews = variant === 'full' ? statuses : [];
  const form = variant !== 'baseline';
  const roster = sideMap(side => rotations(context, side, variant, useNews));
  const rating = clamp((home.rating - away.rating) / profile.eloScale, -17, 17);
  const court = event.neutral ? 0 : profile.home;
  const trend = sideMap(side => attackRates(context[side], profile, 6));
  const paceData = [home, away].flatMap(team => team.recent.slice(0, 10).map(record => box(record).pace).filter(isNumber));
  const pace = shrink(paceData, profile.pace, 8);
  const rest = sideMap(side => daysRest(context[side], event.providerId ? event.start : context.at));
  const impact = sideMap(side => sum(withStatuses(context, side, useNews).map(status => {
    const player = roster[side].depth.find(row => statusFor(row, [status]));
    const previousAvailability = roster[side].sample ?
      clamp((player?.games.length ?? 0) / roster[side].sample, 0.15, 1) : 0.65;
    const strength = status.impact ?? (player ? clamp(player.usual * 0.10, 0.35, 4) : 0.45);
    return strength * (previousAvailability - chance(status) + (status.status === 'limited' ? 0.13 : 0));
  })));
  const expected = sideMap(side => {
    const sign = side === 'home' ? 1 : -1;
    let score = profile.base + sign * (rating + court) / 2;
    if (form) {
      const opponent = trend[opposite(side)];
      const restPenalty = rest[side] !== null && rest[side] < 1.18 ? 1.8 : 0;
      score = profile.base + 0.38 * (trend[side].scored - profile.base) + 0.38 * (opponent.conceded - profile.base)
        + sign * (rating * 0.65 + court) / 2 + (pace - profile.pace) * 0.42 - restPenalty - impact[side];
    }
    return Math.max(65, score);
  });
  const players = sideMap(side => roster[side].depth.filter(player => player.games.length || player.starter).map(player => {
    const stats = Object.fromEntries(STATS.map(stat => {
      const values = recentValues(player.games, stat);
      const played = sum(recentValues(player.games, 'minutes'));
      const prior = { points: 0.35, rebounds: 0.14, assists: 0.08 }[stat];
      const rate = (sum(values) + prior * 22) / (played + 22);
      const scale = form ? clamp(expected[side] / profile.base, 0.85, 1.15) : 1;
      const mean = rate * player.minutes * scale;
      const activeMinutes = player.action > 0 ? player.minutes / player.action : 0;
      return [stat, { mean, activeMean: rate * activeMinutes * scale, sd: uncertainty(avg(values), values, stat === 'points' ? 4 : 1.6) }];
    }));
    return { id: player.id, name: player.name, minutes: player.minutes, starter: player.starter, action: player.action, games: player.games.length, stats };
  }));
  return {
    ...combinedTeamForecast(expected, profile, false), players,
    features: coveredFeatures(context, ['Strength rating', form && 'Recent scoring and rest', form && paceData.length && 'Possession pace']),
    detail: { pace: paceData.length ? pace : null, rest, impact, rosterSamples: sideMap(side => roster[side].sample),
      unassignedMinutes: sideMap(side => roster[side].unassigned) }
  };
}
