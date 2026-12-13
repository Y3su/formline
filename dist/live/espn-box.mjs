import { slug } from '../core/math.mjs';

const stat = value => value == null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);

export function basketballBoxes(summary, contestants, periods = 4) {
  const attempts = value => Number(value?.split('-')[1]);
  const teams = {};
  for (const side of contestants) {
    const t = summary?.boxscore?.teams?.find(item => item.team.id === side.team.id);
    const p = summary?.boxscore?.players?.find(item => item.team.id === side.team.id)?.statistics[0];
    if (!t || !p) continue;
    const nums = Object.fromEntries(t.statistics.map(field => [field.name, field.displayValue]));
    const pace = attempts(nums['fieldGoalsMade-fieldGoalsAttempted']) +
      0.44 * attempts(nums['freeThrowsMade-freeThrowsAttempted']) - Number(nums.offensiveRebounds) + Number(nums.totalTurnovers);
    const players = p.athletes.filter(entry => entry.stats.length && !entry.didNotPlay).map(entry => {
      const data = Object.fromEntries(p.names.map((name, index) => [name, entry.stats[index]]));
      const minutes = String(data.MIN).split(':').map(Number);
      return { id: slug(entry.athlete.displayName), name: entry.athlete.displayName, minutes: minutes[0] + (minutes[1] ?? 0) / 60,
        points: stat(data.PTS), rebounds: stat(data.REB), assists: stat(data.AST), starter: entry.starter };
    }).filter(player => player.minutes > 0);
    const gameLength = 48 + Math.max(0, periods - 4) * 5;
    teams[side.homeAway] = { pace: Number.isFinite(pace) ? 48 * pace / gameLength : null, players };
  }
  return teams;
}

export function nflBoxes(summary, contestants) {
  const categories = {
    passing: { volume: 'attempts', column: 'C/ATT', role: 'QB' },
    rushing: { volume: 'carries', column: 'CAR', role: 'RB' },
    receiving: { volume: 'targets', column: 'TGTS', role: 'WR' }
  };
  return Object.fromEntries(contestants.map(side => {
    const page = summary.boxscore?.players?.find(row => row.team.id === side.team.id);
    const players = new Map();
    for (const category of page?.statistics ?? []) {
      const rule = categories[category.name];
      if (!rule) continue;
      for (const row of category.athletes) {
        const name = row.athlete.displayName;
        const id = slug(name);
        const cells = Object.fromEntries(category.labels.map((label, index) => [label, row.stats[index]]));
        const player = players.get(id) ?? { id, name, played: true, role: row.athlete.position?.abbreviation ?? rule.role };
        player[category.name] = stat(cells.YDS);
        player[rule.volume] = stat(category.name === 'passing' ? cells[rule.column]?.split('/').at(-1) : cells[rule.column]);
        players.set(id, player);
      }
    }
    return [side.homeAway, { players: [...players.values()] }];
  }));
}

