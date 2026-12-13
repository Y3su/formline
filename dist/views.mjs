import { ms, pairOutcome, sides } from './core/math.mjs';
import { actualOutcome, compare, mainMarket, marketModel, marketTitle, RULE_LABELS, selectionLabel } from './core/markets.mjs';
import { STAT_LABELS, STATUS } from './core/profiles.mjs';

const timezone = 'Asia/Manila';
const fullDate = new Intl.DateTimeFormat('en-PH', {
  timeZone: timezone, day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit'
});
const shortDate = new Intl.DateTimeFormat('en-PH', { timeZone: timezone, day: 'numeric', month: 'short' });
const dateOnly = new Intl.DateTimeFormat('en-PH', { timeZone: timezone, day: 'numeric', month: 'short', year: 'numeric' });
export const ph = value => fullDate.format(ms(value)).replace(' at ', ' · ');
export const day = value => shortDate.format(ms(value));
export const fullDay = value => dateOnly.format(ms(value));
export const pct = (n, digits = 0) => Number.isFinite(n) ? (100 * n).toFixed(digits) + '%' : '—';
export const number = (n, digits = 1) => Number.isFinite(n) ? n.toFixed(digits) : '—';
export const signed = (n, digits = 1) => (n > 0 ? '+' : n < 0 ? '−' : '') + number(Math.abs(n), digits);
export const e = (value = '') => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
export function crest(participant,sport,league){
 const id=String(participant.id??''),abbr=String(participant.abbr||participant.name?.slice(0,2)||'').toUpperCase();
 const logo=sport==='soccer'&&/^\d+$/.test(id)?'soccer/500/'+id:
  ['NBA','NFL'].includes(league)&&/^[A-Z]{2,4}$/.test(abbr)?league.toLowerCase()+'/500/'+abbr.toLowerCase():null;
 return '<span class="crest" aria-hidden="true">'+e(abbr)+(logo?'<img class="team-art" width="48" height="48" loading="lazy" referrerpolicy="no-referrer" src="https://a.espncdn.com/i/teamlogos/'+logo+'.png" alt="">':'')+'</span>';
}
export const empty = (title, message, extra = '') => '<div class="empty"><h2>' + e(title) + '</h2><p>' + e(message) + '</p>' + extra + '</div>';
export const small = (label, color = '') => '<span class="tag ' + color + '">' + e(label) + '</span>';
export const winner = forecast => Object.entries(forecast.probability).sort((a, b) => b[1] - a[1])[0][0];

export function sourceLink(source) {
  if (!source) return '';
  let valid = false;
  try { valid = ['http:', 'https:'].includes(new URL(source.url).protocol); } catch {}
  return valid ? '<a target="_blank" rel="noopener noreferrer" href="' + e(source.url) + '">' + e(source.name) + '</a>' : e(source.name);
}

export function fixture(event, selected, label, state) {
  return '<button class="fixture ' + (selected ? 'active' : '') + '" data-action="fixture" data-id="' + e(event.id) +
    '" aria-pressed="' + selected + '"><div class="fixture-meta"><span>' + e(label) + '</span><span>' + (state==='upcoming' ? e(ph(event.start).replace(/,? 20\d{2}/,'')) : fullDay(event.start)) + '</span></div>' +
    sides.map(side => '<div class="fixture-row">' + crest(event[side], event.sport, event.league) + '<span>' + e(event[side].name) + '</span><span>' +
      (state === 'replay' && event.result ? e(event.result[side]) : '') + '</span></div>').join('') + '</button>';
}

const score = pair => number(pair.home, 0) + ' – ' + number(pair.away, 0);
const versus = (event, pair) => e(event.home.abbr) + ' ' + score(pair) + ' ' + e(event.away.abbr);
const sideName = (event, side) => event[side]?.short ?? event[side]?.name ?? 'Draw';
const totalUnit = event => ({ basketball: 'points', tennis: 'games', nfl: 'points', soccer: 'goals' })[event.sport];
const scope = event => ({ basketball: 'Full game probability', nfl: 'Full game probability',
  soccer: '90 min + stoppage time', tennis: 'Match winner probability' })[event.sport];

function soccerGoalChance(forecast) {
  return Object.entries(forecast.totals).reduce((chance, [goals, p]) => chance + (Number(goals) >= 3 ? p : 0), 0);
}

export function soccerGoalSummary(forecast, exact = forecast.scores[0]) {
  return '<dl class="soccer-goals">' +
    '<div><dt>Likeliest exact score</dt><dd>' + score(exact) + ' <small>(' + pct(exact.p, 1) + ')</small></dd></div>' +
    '<div><dt>Expected total goals</dt><dd>' + number(forecast.total, 2) + '</dd></div>' +
    '<div><dt>Chance of 3+ goals</dt><dd>' + pct(soccerGoalChance(forecast), 1) + '</dd></div></dl>';
}

function heroSide(event, side) {
  const label = event.sport === 'tennis' ? 'SINGLES' : event.neutral ? 'NEUTRAL VENUE' : side;
  return '<section class="hero-side ' + side + '">' + crest(event[side], event.sport, event.league) + '<h2>' + e(event[side].name) +
    '</h2><span class="kicker">' + e(label) + '</span></section>';
}

export function hero(event, label, forecast, {lineups=''}={}) {
  const leading = winner(forecast);
  const options = forecast.probability.draw === undefined || event.sport === 'nfl' ?
    sides : ['home', 'draw', 'away'];
  const rule = event.sport === 'tennis' ? 'Best of ' + forecast.detail.bestOf + ' · ' + forecast.detail.surface :
    event.sport === 'soccer' ? '90 minutes' : 'Includes overtime';
  const main = event.sport === 'soccer' ? forecast.scores[0] : forecast.expected;
  const isSoccer = event.sport === 'soccer';
  const caption = event.sport === 'tennis' ? 'Projected sets' : 'Projected score';
  const subtitle = event.venue ? e(event.venue) : e(rule);
  const displayed = Object.fromEntries(options.map(side => [side, forecast.probability[side] /
    (event.sport === 'nfl' ? 1 - (forecast.probability.draw ?? 0) : 1)]));
  return '<article class="hero' + (isSoccer ? ' soccer-hero' : '') + '" aria-label="Match projection"><div class="pitch" aria-hidden="true"></div>' +
    '<div class="hero-meta"><span class="tag"><span class="state-dot"></span>' + e(label) + (event.stage ? ' · ' + e(event.stage) : '') +
    '</span><span class="hero-time">' + e(ph(event.start)) + ' PHT</span></div><div class="hero-teams">' + heroSide(event, 'home') +
    (isSoccer ? '' : '<div class="hero-score"><span class="kicker">' + caption + '</span><div class="big-score">' +
      score(main) + '</div><small>' + e(rule) + '</small></div>') + heroSide(event, 'away') + '</div>' +
    (isSoccer ? soccerGoalSummary(forecast) : '') +
    lineups +
    '<div class="prob-lines">' + options.map(side => '<div class="' + (side === leading ? 'lead' : '') +
      '"><span>' + e(sideName(event, side)) + '</span><strong>' + pct(displayed[side]) + '</strong></div>').join('') +
    '</div><div class="bar" aria-hidden="true">' + options.map(side => '<span class="' + (side === leading ? 'lead ' : '') + side +
      '" style="flex:' + Math.max(0, displayed[side]) + '"></span>').join('') + '</div>' +
    '<div class="hero-foot"><span>' + scope(event) + (event.sport === 'nfl' && forecast.probability.draw ? ' · tie void' : '') +
    '</span><span>' + subtitle + '</span></div></article>';
}

export function quick(event, forecast) {
  const finalist = winner(forecast);
  const spread = Number.isFinite(forecast.margin) ?
    (forecast.margin === 0 ? 'Pick’em' : e(event[forecast.margin > 0 ? 'home' : 'away'].abbr) + ' −' + number(Math.abs(forecast.margin))) : '';
  const third = event.sport === 'basketball' ? ['Projected pace', number(forecast.detail.pace), 'Estimated possessions'] :
    event.sport === 'nfl' ? ['Kickoff forecast', Number.isFinite(forecast.detail.weather?.tempF) ?
      number(forecast.detail.weather.tempF, 0) + '°F' : '—', forecast.detail.weather ? number(forecast.detail.weather.windMph, 0) + ' mph wind' :
      event.indoor ? 'Indoor venue' : 'Forecast unavailable at cutoff'] :
    event.sport === 'tennis' ? ['Court surface', e(event.surface), 'Best of ' + forecast.detail.bestOf] :
    ['Both teams score', pct(forecast.btts), '90-minute market'];
  const metrics = [
    event.sport === 'soccer' ? ['Match lean', e(sideName(event, finalist)), '90-minute result'] :
      event.sport === 'tennis' ? ['Match lean', e(sideName(event, finalist)), 'Projected winner'] :
        ['Model spread', spread, 'Expected point margin'],
    ['Projected total', number(forecast.total), totalUnit(event)], third
  ];
  return '<div class="card quick">' + metrics.map(([title, value, label]) => '<div class="quick-cell"><span class="kicker">' + title +
    '</span><strong>' + value + '</strong><small>' + label + '</small></div>').join('') + '</div>';
}

export function finalResult(event, forecast) {
  if (!event.result) return '';
  const actual = pairOutcome(event.result.home, event.result.away);
  const text = event.result.void ? 'Void' : actual === winner(forecast) ? 'Correct outcome' : 'Missed outcome';
  const hasExtra = event.result.extraTime;
  const sets = event.result.sets?.map(set => set.join('–')).join(', ');
  const sub = event.result.qualified ? event[event.result.qualified].name + ' advanced' +
    (event.result.penalties ? ' · ' + event.result.penalties.join('–') + ' on penalties' :
      hasExtra ? ' · ' + hasExtra.join('–') + ' after extra time' : '') :
    sets ?? '';
  return '<div class="card final-row"><div><span class="kicker">' + (event.sport === 'soccer' ? 'FINAL · 90 MIN' : 'FINAL RESULT') +
    '</span><strong>' + versus(event, event.result) + '</strong>' + (sub ? '<small class="source-line">' + e(sub) + '</small>' : '') +
    '</div>' + small(text, text === 'Correct outcome' ? 'green' : 'quiet') + '</div>';
}

const group = (title, body, note = '') => '<section class="card card-pad"><div class="block-title"><h3>' + e(title) +
  '</h3>' + (note ? '<p>' + e(note) + '</p>' : '') + '</div>' + body + '</section>';
  const atSource = update => sourceLink(update.source) + ' · ' + e(ph(update.sourceUpdatedAt ?? update.at)) + ' PHT';

function news(event, context, scenarios, forecast) {
  const details = context.availability.length ? '<ul class="news-list">' + context.availability.map(row => '<li><div><strong>' +
    e(row.player) + '</strong> <small>' + e(event[row.side].abbr) + (row.role ? ' · ' + e(row.role) : '') +
    (row.note ? ' · ' + e(row.note) : '') +
    '</small><small>' + atSource(row) + '</small></div>' +
    small(STATUS[row.status], ['out', 'suspended'].includes(row.status) ? 'out' :
      ['questionable', 'doubtful', 'limited'].includes(row.status) ? 'warn' : 'green') + '</li>').join('') + '</ul>' :
    '<p class="muted">No sourced availability reports by this cutoff.</p>';
  const split = scenarios.length ? scenarios.map((scenario, i) => {
    const side = scenario.status.side;
    const view = forecast => '<strong>' + pct(forecast.probability[side], 1) + '</strong><p>' +
      versus(event, forecast.scores?.[0]??forecast.expected) + '</p>' +
      (event.sport==='soccer'?'<p>'+e(event[side==='home'?'away':'home'].abbr)+' win '+
        pct(forecast.probability[side==='home'?'away':'home'],1)+' · Draw '+pct(forecast.probability.draw,1)+'</p>':'');
    return '<details class="scenario"' + (i === 0 ? ' open' : '') + '><summary>' + e(scenario.status.player) +
      ' · plays vs sits</summary><div class="two"><div><span class="kicker">Plays · ' + e(event[side].abbr) +
      ' win</span><br>' + view(scenario.plays) + '</div><div><span class="kicker">Sits · ' + e(event[side].abbr) +
      ' win</span><br>' + view(scenario.sits) + '</div></div>' + (event.sport==='basketball'?'<p>' + (scenario.gain.length ? 'Projected minutes gained if out' :
      'Replacement minutes could not be allocated from the available box scores.') + '</p><div class="token-list">' +
      scenario.gain.map(row => small(row.name + ' ' + signed(row.minutes) + ' min')).join('') + '</div>':'')+'</details>';
  }).join('') : '';
  const weather = context.weather ? '<p class="source-line"><strong>Pregame forecast</strong> · ' + e(context.weather.note ?? '') +
    ' · ' + atSource(context.weather) + '</p>' : '';
  const impact = ['basketball','nfl'].includes(event.sport) && context.availability.length ?
    '<p class="source-line"><strong>Expected points change from availability</strong> · ' +
    sides.map(side => e(event[side].abbr) + ' ' + signed(-(forecast.detail.impact?.[side] ?? 0))).join(' · ') + '</p>' : '';
  return group('Availability and scenarios', details + impact + split + weather, 'Status at the selected forecast cutoff.');
}

function teamLineups(event, context, forecast) {
  const any = Object.values(context.lineups).length;
  if (!any && event.sport !== 'basketball') return '';
  const body = sides.map(side => {
    const lineup = context.lineups[side];
    const projected = forecast.players[side]?.filter(row => row.starter && row.action > 0).slice(0, 5);
    const names = lineup?.players.filter(player => player.starter).map(row => row.name) ?? projected?.map(row => row.name) ?? [];
    return '<div><h4>' + e(event[side].name) + '</h4><p class="source-line">' + (lineup ?
      (lineup.confirmed ? 'Confirmed' : 'Projected') + ' · ' + atSource(lineup) : 'Projected from prior box scores') +
      '</p><div class="token-list">' + (names.length ? names.map(name => small(name)).join('') : '<p class="muted">No lineup supplied.</p>') +
      '</div>' + (lineup?.note ? '<p class="source-line">' + e(lineup.note) +
        (Number.isFinite(lineup.attackAdjustment) ? ' ' + signed(lineup.attackAdjustment, 2) + ' projected goals.' : '') + '</p>' : '') + '</div>';
  }).join('');
  return group('Starting lineups', '<div class="two">' + body + '</div>');
}

function recent(event, context) {
  const lists = sides.map(side => '<div><h4>' + e(event[side].name) + '</h4><ul class="recent-list">' +
    (context[side].recent.slice(0, 5).map(row => '<li><span><span class="muted">' + day(row.event.start) + ' · </span>' +
      e(row.opponent.short ?? row.opponent.name) + '</span><strong class="' + (row.own > row.against ? 'result-w' :
        row.own < row.against ? 'result-l' : '') + '">' + (row.own > row.against ? 'W ' : row.own < row.against ? 'L ' : 'D ') +
      row.own + '–' + row.against + '</strong></li>').join('') || '<li class="muted">No prior results supplied.</li>') +
    '</ul></div>').join('');
  const stale = sides.map(side => ({
    name: event[side].name,
    age: context[side].recent[0] ? (ms(context.at) - ms(context[side].recent[0].event.start)) / 86_400_000 : null
  })).filter(side => side.age > 90);
  const meetings=context.home.recent.filter(row=>event.away.id!=null&&row.opponent.id===event.away.id).slice(0,5);
  const h2h=meetings.length?'<h4>Head to head</h4><ul class="recent-list">'+meetings.map(r=>
    '<li><span>'+e(day(r.event.start))+' · '+e(event.home.name)+' vs '+e(event.away.name)+'</span><strong>'+r.own+'–'+r.against+'</strong></li>').join('')+'</ul>':
    '<p class="source-line">No head-to-head games in the supplied recent history.</p>';
  return group('Recent results', (stale.length ? '<p class="source-line">' +
    stale.map(side => e(side.name) + ' latest result is ' + Math.floor(side.age) + ' days old').join(' · ') + '</p>' : '') +
    '<div class="two">' + lists + '</div>' + h2h, 'Only results available before the selected cutoff are shown.');
}

const wrapTable = (headers, rows, caption) => '<div class="table-scroll" tabindex="0" aria-label="' + e(caption) +
  '"><table><caption class="sr-only">' + e(caption) + '</caption><thead><tr>' +
  headers.map(([header, type]) => '<th scope="col" class="' + (type ?? '') + '">' + e(header) + '</th>').join('') +
  '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>';
const td = (text, style = '') => '<td class="' + style + '">' + text + '</td>';

function projections(event, forecast) {
  const nba = event.sport === 'basketball';
  const fields = nba ? ['points', 'rebounds', 'assists'] : ['passing', 'rushing', 'receiving'];
  const playerTables = sides.map(side => {
    const list = forecast.players[side] ?? [];
    const rows = list.slice(0, 10).map(player => {
      const actual = event.result?.teams?.[side]?.players?.find(row => row.id === player.id);
      const projected = fields.map(stat => td(number(player.stats[stat]?.mean) +
        (Number.isFinite(actual?.[stat]) ? ' <span class="muted">/ ' + e(actual[stat]) + '</span>' : ''), 'num')).join('');
      const role = nba ? number(player.minutes) : e(player.role);
      return '<tr>' + td('<strong>' + e(player.name) + '</strong>') + td(role, 'num') + projected + '</tr>';
    });
    return '<h4 class="block-title">' + e(event[side].name) + '</h4>' + (rows.length ?
      wrapTable([['Player'], [nba ? 'Min' : 'Role', 'num'], ...fields.map(stat => [STAT_LABELS[stat], 'num'])],
        rows, event[side].name + ' player projections') : '<p class="muted">Import recent player box scores for this team.</p>');
  }).join('<br>');
  return group('Player projections', playerTables,
    event.result ? 'Projection / actual where a box score is available. Projections include expected availability.' :
      'Projected playing time and output include expected availability.');
}

function surface(event, forecast) {
  const rows = sides.map(side => {
    const record = forecast.detail.records[side];
    return '<tr>' + td('<strong>' + e(event[side].name) + '</strong>') +
      td(record.record.won + '–' + (record.record.matches - record.record.won), 'num') +
      td(pct(record.observedServe, 1), 'num') + td(pct(record.observedReturn, 1), 'num') + td(String(record.gamesWeek), 'num') + '</tr>';
  });
  return group(event.surface + ' court profile', wrapTable([['Player'], ['W–L', 'num'], ['Serve won', 'num'],
    ['Return won', 'num'], ['Games last 7d', 'num']], rows, 'Surface statistics'),
  'Surface record uses up to 35 known matches. Workload includes other surfaces.');
}

function scoreMarkets(event, forecast) {
  const options = forecast.scores.slice(0, 4).map(row => '<li style="--shade-pct:'+Math.round(22*row.p/(forecast.scores[0].p||1))+'%"><strong>' + score(row) + '</strong><span>' + pct(row.p, 1) + '</span></li>').join('');
  const over = event.sport === 'soccer' ? soccerGoalChance(forecast) : null;
  const qualification = forecast.qualification ? '<p class="source-line"><strong>To qualify:</strong> ' +
    sides.map(side => e(event[side].name) + ' ' + pct(forecast.qualification[side], 1)).join(' · ') + '</p>' : '';
  const goals = over !== null ? '<p class="source-line"><strong>2.5 goals:</strong> Over ' + pct(over, 1) +
    ' · Under ' + pct(1 - over, 1) + '</p>' : '';
  const samples=forecast.detail.form;
  const form = event.sport === 'soccer' ? '<p class="source-line">Projected goals ' + number(forecast.expected.home, 2) + ' – ' +
    number(forecast.expected.away, 2) + (samples?' · Recent games with xG '+samples.home.xgCount+' / '+samples.away.xgCount:'')+'</p>' : '';
  return group(event.sport === 'soccer' ? 'Scoreline and goal markets' : 'Set score probabilities',
    '<ul class="score-list">' + options + '</ul>' + goals + qualification + form,
    event.sport === 'soccer' ? 'Scorelines and goal markets use regulation plus stoppage time.' : 'The probabilities assume a completed match.');
}

export function analysisPanel(event, forecast, context, scenarios) {
  const main = ['basketball', 'nfl'].includes(event.sport) ? projections(event, forecast) :
    (event.sport === 'tennis' ? surface(event, forecast) : '') + scoreMarkets(event, forecast);
  return news(event, context, scenarios, forecast) + main + teamLineups(event, context, forecast) + recent(event, context) +
    group('Forecast inputs', '<div class="token-list">' + forecast.features.map(label => small(label)).join('') +
      '</div><p class="source-line">Event source · ' + sourceLink(event.source) + '</p>');
}

export function oddsPanel(event, quotes, key, engine, activeForecast) {
  const header = '<div class="card-heading"><div class="block-title"><h3>Sportsbook comparison</h3><p>Fair decimal odds and margin-adjusted prices from complete snapshots.</p></div>' +
    '<button class="button small" data-action="odds">+ Add odds</button></div>';
  if (!quotes.length) {
    const quotesNeeded = '<p class="dl-note">Import every outcome from a single 1xBet, Winver, or other book snapshot to enable comparison.</p>';
    const fair = marketModel(event, activeForecast, mainMarket(event));
    const rows = fair.prices.map(row => '<tr>' + td('<strong>' + e(selectionLabel(event, row.name)) + '</strong>') +
      td(pct(row.conditional, 1), 'num strong-cell') + td(number(row.fair, 2), 'num strong-cell') + '</tr>');
    return '<section class="card card-pad">' + header + wrapTable([['Outcome'], ['Model %', 'num'], ['Fair odds', 'num']], rows,
      'Fair odds at the selected cutoff') + quotesNeeded + '</section>';
  }
  const quote = quotes.find(row => row.id === key) ?? quotes[0];
  const forecast = engine.forecast(event, quote.at);
  const result = compare(event, forecast, quote);
  const options = quotes.map(row => '<option value="' + e(row.id) + '"' + (row.id === quote.id ? ' selected' : '') + '>' +
    e(row.bookmaker + ' · ' + marketTitle(event, row) + ' · ' + ph(row.at)) + '</option>').join('');
  const rows = result.rows.map(row => '<tr>' + td('<strong>' + e(selectionLabel(event, row.name)) + '</strong>') +
    td(pct(row.model?.conditional, 1), 'num strong-cell') + td(number(row.model?.fair, 2), 'num strong-cell') +
    td(number(row.decimal, 2), 'num') + td(pct(row.raw, 1), 'num') + td(pct(row.noVig, 1), 'num') + '</tr>');
  const actual = actualOutcome(event, quote);
  return '<section class="card card-pad">' + header + '<label for="quote-select" class="kicker">Book, market and timestamp</label>' +
    '<select class="text-input" id="quote-select">' + options + '</select>' +
    wrapTable([['Outcome'], ['Model %', 'num'], ['Fair odds', 'num'], ['Book odds', 'num'], ['Raw implied', 'num'],
      ['No-vig', 'num']], rows, 'Sportsbook odds comparison') + '<p class="source-line"><strong>Book margin ' +
    pct(result.margin, 1) + '</strong> · ' + e(RULE_LABELS[quote.rule]) +
    (Number.isFinite(result.model?.push) && result.model.push > 0.0001 ? ' · Model push ' + pct(result.model.push, 1) : '') +
    (result.model?.action != null ? ' · Model participation ' + pct(result.model.action, 1) : '') + '</p>' +
    '<p class="source-line">Comparison cutoff ' + e(ph(quote.at)) + ' PHT' + (quote.timeKind === 'publication' ? ' · source publication time' : '') +
    ' · settled ' + e(selectionLabel(event, actual)) +
    (quote.rule === 'tennis_retire_refund' && event.result?.void && ['home','away'].includes(actual) ? ' · retiring side refunded' : '') +
    ' · ' + sourceLink(quote.source) + '</p>' +
    '<p class="source-line">' + (event.sport === 'tennis' ? 'The model prices completed matches. Any retirement follows the selected settlement rule.' :
      'Model and no-vig probabilities use outcomes that produce a decision. Pushes refund the stake.') + '</p></section>';
}

export function historyPanel(event, revisions, selected) {
  const rows = [...revisions].reverse().map((revision, index, order) => {
    const previous = order[index + 1];
    const forecasts = revision.forecast;
    const outcomes=event.sport==='soccer'?['home','draw','away']:sides;
    const change = previous ? outcomes.map(side => e(side==='draw'?'Draw':event[side].abbr) + ' ' +
      signed(100 * (forecasts.probability[side] - previous.forecast.probability[side])) + ' pp').join(' · ') : 'First saved pregame forecast';
    const update = revision.summaries?.length ? revision.summaries.map(e).join(' · ') + ' · ' : '';
    return '<button class="timeline-item' + (revision.key === selected.key ? ' active' : '') +
      '" data-action="revision" data-id="' + e(revision.key) + '"><div class="history-flex"><strong>' +
      e(revision.label) + ' · ' + e(ph(revision.at)) + '</strong>' + small(versus(event, forecasts.scores?.[0]??forecasts.expected).replaceAll('&amp;', '&')) +
      '</div><small>' + update + change + '</small></button>';
  }).join('');
  return group('Prediction history', '<div class="timeline">' + rows + '</div>' +
    '<p class="source-line">Forecast timestamps are as-of cutoffs in PHT. Historical snapshots are reconstructed from archived inputs.</p>' +
    '<div class="toolbar"><button class="button small" data-action="event-export">Download matchup records</button>' +
    (!event.result && ms(event.start) > Date.now() ? '<button class="button small" data-action="save-now">Save forecast now</button>' : '') +
    '</div>', 'Select a forecast to compare its projection with the previous revision and the final result.');
}
