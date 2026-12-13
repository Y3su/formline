import { DAYS, clamp, ms, sum } from './math.mjs';
import { box, coveredFeatures, missed, sideMap, withStatuses } from './team.mjs';
import { tennisDistribution } from './tennis.mjs';

function surfaceProfile(context, side) {
  const player = context[side];
  const recent = player.recent.filter(record => ms(context.at) - ms(record.event.start) < 540 * DAYS);
  const onSurface = recent.filter(game => context.event.surface !== 'Unreported' && game.event.surface === context.event.surface).slice(0, 35);
  const played = onSurface.map(sample => box(sample));
  const served = sum(played.map(row => row.servePoints ?? 0));
  const returned = sum(played.map(row => row.returnPoints ?? 0));
  const serve = sum(played.map(row => row.serveWon ?? 0));
  const returning = sum(played.map(row => row.returnWon ?? 0));
  const recentWeek = recent.filter(sample => ms(context.at) - ms(sample.event.start) < 7 * DAYS);
  const games = sum(recentWeek.map(sample => sample.event.result.totalGames ?? 0));
  return {
    record: { won: onSurface.filter(game => game.own > game.against).length, matches: onSurface.length },
    serve: (serve + 170 * context.profile.serve) / (served + 170),
    returning: (returning + 170 * (1 - context.profile.serve)) / (returned + 170),
    surfaceElo: player.surfaceRating,
    observedServe: served ? serve / served : null,
    observedReturn: returned ? returning / returned : null,
    matchesWeek: recentWeek.length, gamesWeek: games
  };
}

export function tennis(context, variant) {
  const { profile, event, home, away } = context;
  const form = variant !== 'baseline';
  const records = sideMap(side => surfaceProfile(context, side));
  const overall = home.rating - away.rating;
  const surface = records.home.surfaceElo - records.away.surfaceElo;
  const strength = form ? 0.65 * overall + 0.35 * surface : overall;
  const skill = clamp(strength / 4000, -0.105, 0.105);
  const surfaceShift = event.surface === 'Grass' ? 0.017 : event.surface === 'Clay' ? -0.013 : 0;
  const statuses = variant === 'full' ? context.availability : [];
  const serve = sideMap(side => {
    const own = records[side], opponent = records[side === 'home' ? 'away' : 'home'];
    const statusImpact = sum(withStatuses(context, side, statuses).map(status => (status.impact ?? 0.022) * missed(status)));
    const fatigue = form ? clamp((own.gamesWeek - 72) * 0.00017, 0, 0.020) : 0;
    const skillTerm = (side === 'home' ? 1 : -1) * skill;
    const points = form ? 0.40 * (own.serve - profile.serve) - 0.42 * (opponent.returning - (1 - profile.serve)) : 0;
    return clamp(profile.serve + surfaceShift + skillTerm + points - fatigue - statusImpact, 0.40, 0.81);
  });
  const bestOf = event.bestOf ?? profile.bestOf;
  const forecast = tennisDistribution(serve.home, serve.away, bestOf, event.decidingBreaker ?? 7);
  return {
    ...forecast, expected: { home: forecast.scores[0].home, away: forecast.scores[0].away },
    detail: { surface: event.surface, bestOf, records, serve }, players: {},
    features: coveredFeatures(context, ['Overall Elo', form && 'Surface Elo',
      form && 'Recent workload', form && (records.home.observedServe !== null || records.away.observedServe !== null) && 'Serve and return'])
  };
}
