export const openingCompetitions = {
  'eng.1': 'Premier League',
  'por.1': 'Primeira Liga',
  'uefa.champions': 'UEFA Champions League'
};
const cutoff = 300;
const sides = ['home', 'away'];
export const openingFeed = 'https://site.api.espn.com/apis/site/v2/sports/soccer/';
export const lineupName = name => String(name ?? '').normalize('NFKD').replace(/\p{Mark}/gu, '')
  .toLowerCase().replace(/[^a-z0-9]/g, '');

export function readOpeningMatch(summary, fixture, fullTimeEvidence) {
  const c = summary.header?.competitions?.[0];
  if (String(c?.id) !== fixture.id || Date.parse(c.date) !== Date.parse(fixture.start) ||
      !c.status?.type?.completed || !Array.isArray(summary.keyEvents)) return null;
  const teams = c.competitors ?? [];
  if (sides.some(side => String(teams.find(t => t.homeAway === side)?.id) !== fixture[side])) return null;
  const goals = summary.keyEvents.filter(play => play.scoringPlay === true && play.period?.number !== 5);
  const end = summary.keyEvents.some(play => play.type?.type === 'end-regular-time');
  // An independently verified full-time result can cover a missing clock marker.
  const checkedFullTime = !end && c.status.type.name === 'STATUS_FULL_TIME' && fullTimeEvidence?.id === fixture.id &&
    Date.parse(fullTimeEvidence.start) === Date.parse(fixture.start) && Boolean(fullTimeEvidence.url) &&
    sides.every((side, i) => fullTimeEvidence[side] === fixture[side] && fullTimeEvidence.score?.[i] === fixture.score[i]) &&
    (summary.commentary ?? []).some(row => /^Match ends\b/i.test(row.text ?? ''));
  // Some lower tiers supply goal logs without a final-whistle event.
  // Require both the scoreboard and summary to close regulation with identical scores.
  const closed=fixture.regulationBoard && fixture.status==='STATUS_FULL_TIME' &&
    c.status.type.name==='STATUS_FULL_TIME' && (c.status.period==null||Number(c.status.period)===2) &&
    summary.keyEvents.length>0 && sides.every((side,i)=>{
      const score=teams.find(t=>t.homeAway===side)?.score;
      return /^\d+$/.test(String(score)) && Number(score)===fixture.score[i];
    });
  if (!(end || checkedFullTime || closed) || sides.some((s, i) => goals.filter(play => String(play.team?.id) === fixture[s]).length !== fixture.score[i]) ||
      goals.length !== fixture.score[0] + fixture.score[1]) return null;
  // The provider's numeric clock is in elapsed seconds. A displayed minute
  // alone cannot establish where a boundary goal belongs.
  if (goals.some(play => !Number.isInteger(play.clock?.value) || play.clock.value < 0 ||
      !Number.isInteger(play.period?.number))) return null;
  const firstHalf = goals.filter(play => play.period.number === 1).sort((a, b) => a.clock.value - b.clock.value);
  const openingGoals = firstHalf.filter(play => play.clock.value < cutoff)
    .map(play => ({ teamId: String(play.team.id), seconds: play.clock.value }));
  const shots = [0, 0], dangerous = [0, 0];
  const commentary = summary.commentary ?? [];
  const shotCoverage = commentary.some(row => row.play?.period?.number === 1 && row.time?.value >= cutoff);
  let unmappedShot = false;
  const used = new Set();
  for (const row of commentary) {
    const play = row.play;
    if (play?.period?.number !== 1 || !Number.isInteger(play.clock?.value) || play.clock.value >= cutoff ||
        !/^Attempt (?:saved|missed|blocked)\.|^Goal[.!]| hits the (?:bar|post) |^Penalty (?:saved|missed)/i.test(row.text ?? '') ||
        used.has(play.id ?? row.sequence)) continue;
    used.add(play.id ?? row.sequence);
    const index = sides.findIndex(side => lineupName(teams.find(t => t.homeAway === side)?.team?.displayName) ===
      lineupName(play.team?.displayName ?? play.team?.name) && Boolean(play.team?.displayName ?? play.team?.name));
    if (index < 0) { unmappedShot = true; continue; }
    if (/own goal/i.test(row.text)) continue;
    shots[index]++;
    if (/inside the box|side of the box|centre of the box|six yard box|close range|penalty spot|^Penalty/i.test(row.text)) dangerous[index]++;
  }
  const starters = sides.map(side => (summary.rosters?.find(r => String(r.team?.id) === fixture[side])?.roster ?? [])
    .filter(p => p.starter === true && p.athlete?.displayName)
    .map(p => lineupName(p.athlete.displayName)));
  return { ...fixture, early: Number(openingGoals.length > 0), first: firstHalf[0]?.clock.value ?? null, openingGoals,
    ...(checkedFullTime ? { fullTimeSource: fullTimeEvidence.url } : {}),
    shots: shotCoverage && !unmappedShot ? shots : null,
    dangerous: shotCoverage && !unmappedShot ? dangerous : null,
    starters: starters.map(x => new Set(x).size === 11 ? x : []) };
}

const hour = 3600000;
const priorWeight = 8;
const smoothing = (total, count, prior) => (total + priorWeight * prior) / (count + priorWeight);
const total = values => values.reduce((a, b) => a + b, 0);
const probability = (cohort, prior) => (cohort.early + prior * priorWeight) / (cohort.matches + priorWeight);

export function openingInputs(state, event, at, lineups) {
  const cutoff = Date.parse(at) - 6 * hour;
  const club = side => (state.teams?.[event[side]] ?? []).filter(row => Date.parse(row.start) <= cutoff).slice(-16);
  const home = club('home'), away = club('away');
  if (home.length < 3 || away.length < 3) return null;
  const average = state.early / state.matches;
  const form = [home, away].map(rows => {
    const timed = rows.filter(row => row.shots !== null);
    const attack = smoothing(total(timed.map(row => row.shots)), timed.length, 0.8);
    const defense = smoothing(total(timed.map(row => row.allowed)), timed.length, 0.8);
    const danger = smoothing(total(timed.map(row => row.dangerous)), timed.length, 0.35);
    const dangerAgainst = smoothing(total(timed.map(row => row.dangerAgainst)), timed.length, 0.35);
    return [attack, defense, danger, dangerAgainst, smoothing(total(rows.map(row => row.early)), rows.length, average),
      smoothing(total(rows.map(row => row.diff)), rows.length, 0)];
  });
  const [h, a] = form;
  const values = [h[0] + a[0] - 1.6, h[1] + a[1] - 1.6, h[2] + a[2] - 0.7,
    h[3] + a[3] - 0.7, (h[4] + a[4] - 2 * average) * 5, Math.abs(h[5] - a[5]),
    Number(Boolean(event.neutral))];
  const lineupValues = [home, away].map((rows, i) => {
    const expected = lineups?.[i] ?? rows.findLast(row => row.starters.length === 11)?.starters;
    if (!expected || new Set(expected).size !== 11) return 0;
    // Give a previous match more weight when more of those starters return.
    const shared = rows.filter(row => row.starters.length === 11).map(row => ({
      weight: (row.starters.filter(name => expected.includes(name)).length / 11) ** 2,
      early: row.early
    }));
    return 5 * (smoothing(total(shared.map(row => row.weight * row.early)),
      total(shared.map(row => row.weight)), average) - form[i][4]);
  });
  return { values: [...values, total(lineupValues)], shotMatches: [home, away].map(rows => rows.filter(row => row.shots !== null).length) };
}

export function addOpeningResult(state, match) {
  state.matches++;
  state.early += match.early;
  for (const [i, side] of sides.entries()) {
    const rows = state.teams[match[side]] ??= [];
    rows.push({ start: match.start, early: match.early, shots: match.shots?.[i] ?? null,
      allowed: match.shots?.[1 - i] ?? null, dangerous: match.dangerous?.[i] ?? null,
      dangerAgainst: match.dangerous?.[1 - i] ?? null, diff: match.score[i] - match.score[1 - i],
      starters: match.starters[i] });
    if (rows.length > 16) rows.shift();
  }
}

export function openingProbability(cohort, prior, inputs, coefficients) {
  if (!cohort.matches) return null;
  const p = probability(cohort, prior);
  if (!inputs || !coefficients) return p;
  const logOdds = Math.log(p / (1 - p)) + total(coefficients.map((weight, i) => weight * inputs.values[i]));
  return 1 / (1 + Math.exp(-logOdds));
}

export function openingLineups(updates, at) {
  return sides.map(side => {
    const row = updates.findLast(row => row.type === 'lineup' && row.side === side && row.confirmed === true &&
      row.source?.url?.startsWith('https://') && Date.parse(row.observedAt ?? row.at) <= Date.parse(at) &&
      (!row.sourceUpdatedAt || Date.parse(row.sourceUpdatedAt) <= Date.parse(at)));
    const names = [...new Set(row?.players?.filter(p => p.starter && p.name).map(p => lineupName(p.name)) ?? [])];
    return names.length === 11 ? { names, source: row.source, at: row.sourceUpdatedAt ?? row.observedAt ?? row.at } : null;
  });
}
