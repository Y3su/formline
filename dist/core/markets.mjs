import { overUnder, pairOutcome, sides, slug, sum } from './math.mjs';
import { STAT_LABELS } from './profiles.mjs';

export const MARKET_LABELS = {
  h2h: 'Winner', spread: 'Spread', total: 'Total', btts: 'Both teams to score',
  qualify: 'To qualify', prop: 'Player total'
};

export const RULE_LABELS = {
  incl_ot: 'Full game · includes overtime · tie void',
  incl_ot_3way: 'Full game · includes overtime · draw is an outcome',
  '90_min': '90 minutes + stoppage time',
  tennis_completed: 'Completed match required · retirements void',
  tennis_one_set: 'Match winner · one set must finish · retirement counts',
  tennis_retire_refund: 'Match winner · after one set the advancing player wins and the retiring side is refunded',
  tennis_determined: 'Total games · retirement void unless already determined',
  qualify: 'Includes extra time and penalties',
  player_action: 'Player must participate · full game including overtime'
};

export function outcomes(event, quote) {
  const { market, rule } = quote;
  if (market === 'h2h') {
    if (event.sport === 'soccer' && rule === '90_min') return ['home', 'draw', 'away'];
    if (event.sport === 'nfl' && rule === 'incl_ot_3way' && event.phase !== 'postseason') return ['home', 'draw', 'away'];
    if (['basketball', 'nfl'].includes(event.sport) && rule === 'incl_ot') return sides;
    if (event.sport === 'tennis' && ['tennis_completed', 'tennis_one_set', 'tennis_retire_refund'].includes(rule)) return sides;
  }
  if (market === 'qualify' && event.sport === 'soccer' && event.knockout && rule === 'qualify') return sides;
  if (market === 'btts' && event.sport === 'soccer' && rule === '90_min') return ['yes', 'no'];
  if (market === 'spread' && ['basketball', 'nfl'].includes(event.sport) && rule === 'incl_ot') return sides;
  if (market === 'total' && (
    (event.sport === 'soccer' && rule === '90_min') ||
    (event.sport === 'tennis' && ['tennis_completed','tennis_determined'].includes(rule)) ||
    (['basketball', 'nfl'].includes(event.sport) && rule === 'incl_ot'))) return ['over', 'under'];
  if (market === 'prop' && rule === 'player_action' && ({
    basketball: ['points', 'rebounds', 'assists'], nfl: ['passing', 'rushing', 'receiving']
  }[event.sport] ?? []).includes(quote.stat)) return ['over', 'under'];
  throw new Error('This market and settlement rule are incompatible with the event.');
}

const grouped = (table, line) => {
  const groups = { over: 0, under: 0, push: 0 };
  for (const [value, p] of Object.entries(table)) groups[value > line ? 'over' : value < line ? 'under' : 'push'] += p;
  return groups;
};

export function marketModel(event, forecast, quote) {
  const names = outcomes(event, quote);
  const { market, line } = quote;
  let selection;
  let availability = null;
  if (market === 'h2h') selection = { ...forecast.probability };
  if (market === 'qualify') selection = forecast.qualification;
  if (market === 'btts') selection = { yes: forecast.btts, no: 1 - forecast.btts };
  if (market === 'spread') {
    const result = overUnder(forecast.margin, forecast.marginSd, -line);
    selection = event.sport === 'basketball' && line === 0 ? forecast.probability :
      { home: result.over, away: result.under, push: result.push };
  }
  if (market === 'total') {
    if (event.sport === 'soccer') selection = grouped(forecast.totals, line);
    else if (event.sport === 'tennis') selection = grouped(forecast.games, line);
    else selection = overUnder(forecast.total, forecast.totalSd, line, 0);
  }
  if (market === 'prop') {
    const player = Object.values(forecast.players).flat().find(row => row.id === quote.playerId || slug(row.name) === slug(quote.player));
    const stat = player?.stats[quote.stat];
    if (!stat || player.action === 0) return null;
    availability = player.action;
    selection = overUnder(stat.activeMean, stat.sd, line, event.sport === 'basketball' ? 0 : -Infinity);
  }
  if (!selection) return null;
  const actionable = sum(names.map(name => selection[name]));
  return {
    action: availability,
    push: market === 'h2h' && !names.includes('draw') ? selection.draw ?? 0 : selection.push ?? 0,
    prices: names.map(name => {
      const p = selection[name];
      const conditional = actionable > 0 ? p / actionable : null;
      return { name, probability: p, conditional, fair: conditional > 0 ? 1 / conditional : null };
    })
  };
}

export function compare(event, forecast, quote) {
  const names = outcomes(event, quote);
  const raw = Object.fromEntries(names.map(name => [name, 1 / quote.prices[name]]));
  const bookTotal = sum(Object.values(raw));
  const model = marketModel(event, forecast, quote);
  return {
    margin: bookTotal - 1, model,
    rows: names.map(name => ({
      name, decimal: quote.prices[name], raw: raw[name], noVig: raw[name] / bookTotal,
      model: model?.prices.find(row => row.name === name)
    }))
  };
}

export function actualOutcome(event, quote) {
  const score = event.result;
  if (!score) return 'pending';
  if (score.void) {
    if (quote.rule === 'tennis_determined') return score.totalGames > quote.line ? 'over' : 'void';
    if (!(['tennis_one_set', 'tennis_retire_refund'].includes(quote.rule) && score.completedSets >= 1 && score.officialWinner)) return 'void';
  }
  if (quote.market === 'h2h') {
    const result = score.officialWinner ?? pairOutcome(score.home, score.away);
    return result === 'draw' && !outcomes(event, quote).includes('draw') ? 'push' : result;
  }
  if (quote.market === 'qualify') return score.qualified ?? 'pending';
  if (quote.market === 'btts') return score.home > 0 && score.away > 0 ? 'yes' : 'no';
  if (quote.market === 'spread') {
    const value = score.home + quote.line - score.away;
    return value === 0 ? 'push' : value > 0 ? 'home' : 'away';
  }
  let value = event.sport === 'tennis' ? score.totalGames : score.home + score.away;
  if (quote.market === 'prop') {
    if (!score.teams?.home?.players || !score.teams?.away?.players) return 'pending';
    const player = Object.values(score.teams).flatMap(team => team.players ?? [])
      .find(row => row.id === quote.playerId || slug(row.name) === slug(quote.player));
    if (!player) return 'pending';
    if (player.played === false) return 'void';
    value = player[quote.stat];
  }
  return Number.isFinite(value) ? value === quote.line ? 'push' : value > quote.line ? 'over' : 'under' : 'pending';
}

export function mainMarket(event) {
  return { market: 'h2h', rule: { basketball: 'incl_ot', nfl: 'incl_ot', tennis: 'tennis_completed', soccer: '90_min' }[event.sport] };
}

export const selectionLabel = (event, name) => event[name]?.name ?? ({
  over: 'Over', under: 'Under', yes: 'Yes', no: 'No', draw: 'Draw', push: 'Push', void: 'Void', pending: 'Pending'
}[name] ?? name);

export function actualSettlement(event, quote, name) {
  const result = actualOutcome(event, quote);
  if (quote.rule === 'tennis_retire_refund' && event.result?.void && name !== result) return 'void';
  return ['push', 'void', 'pending'].includes(result) ? result : name === result ? 'won' : 'lost';
}

export function marketTitle(event, quote) {
  if (quote.market === 'h2h' && event.sport === 'soccer') return '90-minute result';
  if (quote.market === 'spread') return 'Spread · ' + event.home.abbr + ' ' + (quote.line > 0 ? '+' : '') + quote.line;
  if (quote.market === 'prop') return quote.player + ' · ' + STAT_LABELS[quote.stat] + ' ' + quote.line;
  if (quote.market === 'total') return (event.sport === 'soccer' ? 'Goals' :
    event.sport === 'tennis' ? 'Games' : 'Points') + ' · ' + quote.line;
  return MARKET_LABELS[quote.market];
}
