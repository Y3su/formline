import { MARKET_LABELS } from './core/markets.mjs';
import { STAT_LABELS } from './core/profiles.mjs';
import { e, empty, fullDay, number, pct, signed, small, sourceLink } from './views.mjs';
import soccerValidation from './data/soccer-goals-validation.json' with { type: 'json' };
import openingGoals from './data/opening-goals.json' with { type: 'json' };
import teamOpeningValidation from './data/team-opening-validation.json' with { type: 'json' };
import openingExpansionReport from './data/opening-expansion.json' with { type: 'json' };
import { openingExpansion } from './core/opening-competition.mjs';

import {earlyReport} from './early-report.mjs';
const variantName = { baseline: 'Baseline', form: 'With form', full: 'Full model' };

function openingGoalAccuracy() {
  const table = (label, headings, rows) => '<div class="table-scroll" tabindex="0" role="region" aria-label="'+
    e(label)+'"><table><thead><tr>'+headings.map(h=>'<th scope="col">'+e(h)+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(([head,...cells])=>'<tr><th scope="row">'+e(head)+'</th>'+
      cells.map(cell=>'<td>'+e(cell)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  const leagues = Object.entries(openingGoals.profiles).map(([id,{name, audit, metrics, selected, comparison}])=>{
    const models = [['Competition average',metrics.comparableAverage],['Early match patterns',metrics.form],
      ['With expected starters',metrics.expected],['With confirmed starters',metrics.confirmed]];
    const result = models.map(([model,row])=>[model,row.n,row.early,number(row.brier,4)]);
    const calibration = models.filter(([,row])=>row.n).flatMap(([model,row])=>row.bins.map(bin=>
      [model,pct(bin.from)+'–'+pct(bin.to),pct(bin.forecast,1),pct(bin.observed,1),bin.n]));
    const intervals = [['Early patterns vs average',comparison.form],['Expected starters vs average',comparison.expected],
      ['Expected starters vs early patterns',comparison.playerEffect],['Confirmed vs expected starters',comparison.lineupEffect]]
      .filter(([,ci])=>ci.low!==null).map(([label,ci])=>[label,signed(ci.delta,5),signed(ci.low,5)+' to '+signed(ci.high,5)]);
    const teamTest=teamOpeningValidation.leagues[id];
    const teamReport=teamTest?(()=>{
      const data=teamTest.metrics;
      const comparisons=[['Competition average',data.average],['Team scoring and conceding',data.team]];
      if(data.domestic.n)comparisons.push(['Average on domestic sample',data.domesticAverage],
        ['Team history on domestic sample',data.domesticTeam],['Team and domestic history',data.domestic]);
      const values=comparisons.map(([label,value])=>[label,value.n,value.early,number(value.brier,5)]);
      const calibration=comparisons.flatMap(([label,value])=>value.bins.map(bin=>
        [label,pct(bin.from)+'–'+pct(bin.to),pct(bin.forecast,1),pct(bin.observed,1),bin.n]));
      const changes=[['Team history vs average',teamTest.comparisons.teamVsAverage],
        ['Team and domestic history vs average',teamTest.comparisons.domesticVsAverage],
        ['Team and domestic history vs team only',teamTest.comparisons.domesticVsTeam]]
        .filter(([,ci])=>ci.low!==null).map(([label,ci])=>[label,signed(ci.delta,5),signed(ci.low,5)+' to '+signed(ci.high,5)]);
      return '<h4>Team scoring and conceding test</h4><p>'+teamTest.audited+' audited goal clocks. '+
        (teamTest.selected==='average'?'The competition average remains the published forecast.':'The matchup estimate cleared the test.')+'</p>'+
        table(name+' team-history Brier scores',['Model','Matches','Early goals','Brier'],values)+
        (data.domestic.n?'<p>Domestic history was available for at least one club in '+data.domestic.n+
          ' of these matches and both clubs in '+teamTest.domesticBoth+'. The domestic comparison needs at least 100 matched games.</p>':'')+
        '<details><summary>Team-history calibration and uncertainty</summary>'+
        '<p>Differences use the same matches for each model and benchmark. Negative differences favor the candidate.</p>'+
        table(name+' team-history uncertainty',['Comparison','Brier difference','95% interval'],changes)+
        table(name+' team-history calibration',['Model','Forecast range','Mean forecast','Actual rate','Matches'],calibration)+'</details>';
    })():'';
    return '<section class="goal-validation-league"><h3>'+e(name)+'</h3><p><strong>'+
      (selected==='average'?'Competition average in Forecasts':'Matchup model in Forecasts')+'</strong> · '+
      audit.usable+' of '+audit.scheduled+' completed matches had verifiable goal clocks. '+
      metrics.average.n+' later matches tested the average.</p>'+
      table(name+' five-minute Brier scores',['Model','Matches','Early goals','Brier'],result)+
      '<details><summary>Calibration and model comparison</summary>'+
      table(name+' five-minute calibration',['Model','Forecast range','Mean forecast','Actual rate','Matches'],calibration)+
      '<p>Negative Brier differences favor the first model listed. The 95% intervals resample matches in weekly groups.</p>'+
      table(name+' five-minute uncertainty',['Comparison','Difference','95% interval'],intervals)+
      '<p>Early shot logs were usable in '+audit.shots+' matches. Earlier starting elevens were available for both teams in '+
      audit.priorXis+' matches. '+metrics.confirmed.n+' later matches had both starters documented in a pregame archive.'+
      (audit.failedBoards.length?' Scoreboard gaps: '+e(audit.failedBoards.join(', '))+'.':'')+'</p></details>'+teamReport+'</section>';
  });
  const expanded=Object.entries(openingExpansionReport.competitions).map(([id,league])=>{
    const name=openingExpansion[id].name;
    const {validation}=league;
    const models=[['Competition average',validation.metrics.average],['Average on paired games',validation.metrics.comparable],
      ['Team scoring and conceding',validation.metrics.team]];
    const scores=models.map(([label,row])=>[label,row.n,row.early,row.n?number(row.brier,5):'—']);
    const calibration=models.flatMap(([label,row])=>row.bins.map(bin=>
      [label,pct(bin.from)+'–'+pct(bin.to),pct(bin.forecast,1),pct(bin.observed,1),bin.n]));
    const ci=validation.comparison;
    return '<section class="goal-validation-league"><h3>'+e(name)+'</h3><p><strong>'+
      (validation.selected==='team'?'Matchup estimate in Forecasts':'Competition average in Forecasts')+'</strong> · '+
      league.audited+' verified goal clocks · '+league.clockGaps+' clock gaps.</p>'+
      '<details><summary>Five-minute accuracy · '+ci.n+' paired matches</summary><p>'+e(validation.phase.replaceAll('-',' '))+
      ' · 90 minutes before kickoff. '+(ci.n<100||ci.early<10||ci.weeks<12?'Small test sample. ':'')+
      (Number.isFinite(ci.low)?'Paired Brier difference '+signed(ci.delta,5)+' · 95% interval '+signed(ci.low,5)+' to '+signed(ci.high,5)+'.':'')+'</p>'+
      table(name+' five-minute Brier scores',['Model','Matches','Early goals','Brier'],scores)+
      table(name+' five-minute calibration',['Model','Forecast range','Mean forecast','Actual rate','Matches'],calibration)+'</details></section>';
  });
  return '<section class="card card-pad goal-validation" id="opening-goal-accuracy"><div class="block-title">'+
    '<h2>No goal before 05:00 accuracy</h2><p>Lower Brier scores mean better probability forecasts. '+
    'Calibration compares the forecast chance of an early goal with how often it happened.</p></div>'+
    earlyReport(table)+'<details><summary>Earlier model tests</summary>'+leagues.join('')+expanded.join('')+'</details>'+'<details><summary>Test method</summary><p>ESPN goal clocks and completed scores establish the outcome. '+
    'Training uses earlier matches, with a six-hour delay before a result can enter history. Matches from August 2025 onward '+
    'provide the held-out test for the original three competitions. The seven newer competitions use 2025/26 for training and 2026/27 for testing. '+
    'The model needs a lower paired Brier score with a 95% interval below zero, at least 100 test matches, '+
    'ten early goals and 12 weeks. Expected starters must also improve on the model that uses early match patterns.</p>'+
    '<p>Shot location descriptions indicate dangerous chances. Archived pregame team sheets are required to measure '+
    'confirmed-lineup changes. Match results alone cannot provide that timestamp.</p></details>'+
    '<p><a href="./data/opening-goals.json" download="formline-opening-goal-audit.json">Five-minute audit JSON</a> · '+
    '<a href="./data/team-opening-validation.json" download="formline-team-opening-validation.json">Team-history test JSON</a> · '+
    '<a href="./data/opening-expansion.json" download="formline-opening-expansion.json">Seven-competition audit and test JSON</a></p></section>';
}

function soccerValidationView() {
  const models = { current: 'Current Formline', baseline: 'League scoring average', candidate: 'League calibration candidate' };
  const measures = { exactLogLoss: 'Exact score log loss', totalMAE: 'Total goal error', overBrier: '3+ goals Brier score' };
  const { protocol, leagues } = soccerValidation;
  const calibrationRows = (metrics, key) => Object.entries(metrics).flatMap(([model, values]) =>
    values.calibration[key].map(bin => '<tr><th scope="row">' + models[model] + '</th><td>' + pct(bin.from) +
      '–' + pct(bin.to) + '</td><td>' + pct(bin.forecast, 1) + '</td><td>' + pct(bin.observed, 1) +
      '</td><td>' + bin.n + (bin.n < 30 ? ' · small' : '') + '</td></tr>')).join('');
  const calibrationTable = (title, league, key) => '<h4>' + title + '</h4><div class="table-scroll"><table>' +
    '<thead><tr><th scope="col">Model</th><th scope="col">Range</th><th scope="col">Mean forecast</th>' +
    '<th scope="col">Actual rate</th><th scope="col">Matches</th></tr></thead><tbody>' +
    calibrationRows(league.metrics, key) + '</tbody></table></div>';
  const leagueReport = league => {
    const metricRows = Object.entries(league.metrics).map(([key, value]) => '<tr><th scope="row">' + models[key] +
      '</th><td>' + number(value.exactLogLoss, 4) + '</td><td>' + number(value.totalMAE, 4) +
      '</td><td>' + signed(value.totalBias, 3) + '</td><td>' + number(value.overBrier, 4) + '</td></tr>').join('');
    const intervals = Object.entries(league.comparison.current).map(([key, range]) =>
      '<tr><th scope="row">' + measures[key] + '</th><td>' + signed(range.delta, 5) + '</td><td>' +
      signed(range.low, 5) + ' to ' + signed(range.high, 5) + '</td></tr>').join('');
    return '<section class="goal-validation-league"><h3>' + e(league.label) + '</h3><p>' + league.n +
      ' tested matches · ' + e(fullDay(league.from)) + ' to ' + e(fullDay(league.to)) + '</p><p><strong>' +
      (league.qualifies ? 'League calibration qualifies for release.' : 'Current model retained. The candidate did not meet the release rule.') +
      '</strong></p><div class="table-scroll"><table><thead><tr><th scope="col">Model</th><th scope="col">Exact score log loss</th>' +
      '<th scope="col">Total goal error</th><th scope="col">Goal bias</th><th scope="col">3+ goals Brier score</th></tr></thead><tbody>' +
      metricRows + '</tbody></table></div><details><summary>Uncertainty and probability calibration</summary>' +
      '<p>Candidate minus current model. Negative differences reduce error. Intervals resample the same fixtures in weekly groups.</p>' +
      '<div class="table-scroll"><table><thead><tr><th scope="col">Measure</th><th scope="col">Difference</th>' +
      '<th scope="col">95% interval</th></tr></thead><tbody>' + intervals + '</tbody></table></div>' +
      calibrationTable('1–1 exact score', league, 'oneOne') + calibrationTable('Three or more goals', league, 'over') +
      '<p class="source-line">Football-Data results · ' + league.sources.map(source => sourceLink({
        url: source.url, name: '20' + source.season.slice(0, 2) + '/' + source.season.slice(2)
      })).join(' · ') + '</p></details></section>';
  };
  return '<section class="card card-pad goal-validation" id="soccer-goal-validation" tabindex="-1"><div class="block-title">' +
    '<h2>Football score and goal accuracy</h2><p>Each model forecasts the same games 60 minutes before kickoff. ' +
    'Lower errors are better. Positive goal bias means the model predicted too many goals on average.</p></div>' +
    leagues.map(leagueReport).join('') + '<details><summary>Test method and release rule</summary>' +
    '<p>The candidate adjusts expected goals and the probabilities of 0–0, 0–1, 1–0 and 1–1 using 2022/23 and 2023/24 results. ' +
    'The held-out seasons are 2024/25 and 2025/26. The simple baseline uses the previous year’s league scoring averages.</p>' +
    '<p>Release requires a clear improvement in exact score log loss or total goal error. The other metric’s upper ' +
    '95% bound must stay within ' + protocol.margins.exactLogLoss + ' in log loss or ' + protocol.margins.totalMAE +
    ' goals, respectively. The 3+ goals Brier score upper bound must stay within ' + protocol.margins.overBrier + '.</p>' +
    '<p>These forecasts were reconstructed from completed league results. The archive does not include timed injuries, lineups, ' +
    'shot xG or live feed gaps. Exact score log loss rewards assigning more probability to the score that actually occurred.</p></details>' +
    '<a href="./data/soccer-goals-validation.json" download="formline-soccer-goals-validation.json">Football validation JSON</a></section>';
}

export function reportView(report, requested, lateReport) {
  if (!report?.leagues.length) return empty('No backtest available', 'Run the local backtest or import a completed evaluation cohort.');
  const league = report.leagues.find(row => row.id === requested) ?? report.leagues.find(row => row.id === 'NBA') ?? report.leagues[0];
  const main = league.markets.find(row => row.key === 'winner');
  const best = (row, measure) => ['baseline', 'form', 'full'].reduce((pick, name) =>
    measure(row[name]) < measure(row[pick]) ? name : pick);
  const outperform = main && best(main, row => row.brier);
  const bins = main?.full.bins ?? [];
  const useful = bins.filter(bin => bin.n >= report.minSample);
  const example = (useful.length ? useful : bins).reduce((candidate, row) =>
    !candidate || Math.abs(row.forecast - 0.70) < Math.abs(candidate.forecast - 0.70) ? row : candidate, null);
  const ranking = ['baseline', 'form', 'full'].map(key =>
    '<td class="num ' + (key === outperform ? 'strong-cell' : '') + '">' + number(main?.[key].brier, 4) + '</td>').join('');
  const rows = league.markets.map(row => '<tr><td><strong>' + e(row.label) + '</strong></td><td class="num">' + row.full.n +
    (row.full.small ? ' ' + small('Small', 'warn') : '') + '</td>' + (row.key === 'winner' ? ranking :
      ['baseline', 'form', 'full'].map(key => '<td class="num ' + (best(row, value => value.brier) === key ? 'strong-cell' : '') +
        '">' + number(row[key].brier, 4) + '</td>').join('')) +
    '<td class="num">' + pct(row.full.accuracy, 1) + '</td></tr>').join('');
  const errorRows = league.errors.map(row => '<tr><td><strong>' + e(STAT_LABELS[row.key] ?? row.label) + '</strong></td><td class="num">' +
    row.n + '</td><td class="num">' + row.events + (row.small ? ' ' + small('Small', 'warn') : '') + '</td>' +
    ['baseline', 'form', 'full'].map(key => '<td class="num ' + (key === best(row, value => value) ? 'strong-cell' : '') + '">' +
      number(row[key], 2) + '</td>').join('') + '</tr>').join('');
  const news = league.news ? league.news.full.n + ' fixtures with sourced updates at the standard cutoff. Brier ' +
    number((league.news.withoutNews??league.news.form).brier, 4) + ' without player news and ' + number(league.news.full.brier, 4) +
    ' with player news. ' + (league.news.full.small ? 'Small sample.' : '') :
    'Zero fixtures had archived pregame news at the one-hour cutoff. No news effect can be measured here.';
  const late = league.latestNews ? ' At the last sourced pregame update, Brier was ' + number((league.latestNews.withoutNews??league.latestNews.form).brier, 4) +
    ' without player news and ' + number(league.latestNews.full.brier, 4) + ' with player news across ' + league.latestNews.full.n +
    (league.latestNews.full.n === 1 ? ' event.' : ' events.') + (league.latestNews.full.small ? ' Small sample.' : '') : '';
  const markets = league.matched.length ? '<div class="table-scroll"><table><thead><tr><th>Sportsbook / market</th><th class="num">Events</th>' +
    '<th class="num">Model Brier</th><th class="num">Book Brier</th></tr></thead><tbody>' + league.matched.map(row =>
      '<tr><td><strong>' + e(row.bookmaker) + '</strong> · ' + e(STAT_LABELS[row.stat] ?? MARKET_LABELS[row.market]) +
      '</td><td class="num">' + row.events + (row.events < report.minSample ? ' ' + small('Small', 'warn') : '') +
      '</td><td class="num">' + number(row.model.brier, 4) + '</td><td class="num">' + number(row.book.brier, 4) +
      '</td></tr>').join('') + '</tbody></table></div>' : '<p class="muted">No complete and timestamped quotes for this league in the replay.</p>';
  const leadRows=[report,lateReport].flatMap(result=>{
    const checked=result?.leagues.find(row=>row.id===league.id);
    if(!checked)return [];
    return checked.markets.filter(row=>row.withoutNews).map(row=>'<tr><th scope="row">'+
      e(result.minutesBefore+' min · '+row.label)+'</th><td>'+row.full.n+'</td><td>'+checked.withNews+
      '</td><td>'+number(row.withoutNews.brier,4)+'</td><td>'+number(row.full.brier,4)+'</td></tr>');
  }).join('');
  return '<div class="page-head"><div><h1>Model accuracy</h1><p>Walk-forward results on unseen matches, by league and market.</p></div>' +
    '<a class="button small" href="./data/backtest.json" download="formline-backtest.json">Report JSON</a></div><div class="page-stack">' +
    '<div><button class="button small" type="button" data-action="soccer-goal-validation">Football score and goal accuracy</button></div>' +
    '<div class="report-leagues" aria-label="League">' + report.leagues.map(row => '<button class="button small ' +
      (row.id === league.id ? 'active' : '') + '" data-action="report-league" data-id="' + e(row.id) + '" aria-pressed="' +
      (row.id === league.id) + '">' + e(row.label) + '</button>').join('') + '</div>' +
    '<div class="metric-grid"><article class="card card-pad"><span class="kicker">Events tested</span><strong>' +
    league.n + '</strong><small class="muted">Since ' + e(fullDay(league.from)) + '</small></article>' +
    '<article class="card card-pad"><span class="kicker">Full model Brier</span><strong>' + number(main?.full.brier, 4) +
    '</strong><small class="muted">Lower is better</small></article><article class="card card-pad"><span class="kicker">Best winner forecast</span>' +
    '<strong>' + (variantName[outperform] ?? '—') + '</strong><small class="muted">Same tested events</small></article></div>' +
    '<section class="card card-pad"><div class="block-title"><h2>Winner calibration</h2><p>How often the model’s most likely result actually happened.</p></div>' +
    '<div class="calibration-grid"><div><canvas id="calibration-chart" aria-hidden="true"></canvas><div class="legend"><span><b></b> Forecast</span><span><b class="observed"></b> Actual</span></div></div>' +
    '<div>' + (example ? '<h3>' + pct(example.forecast, 0) + ' forecast, ' + pct(example.observed, 0) + ' observed</h3><p class="dl-note">In the ' +
      pct(example.from) + '–' + pct(example.to) + ' bin, the predicted outcome happened in ' + pct(example.observed, 1) +
      ' of ' + example.n + ' matches.' + (example.small ? ' This bin has a small sample.' : '') + '</p>' : '') +
    '<details><summary>Calibration numbers</summary><div class="table-scroll"><table><thead><tr><th>Forecast</th><th>Actual</th><th>n</th></tr></thead><tbody>' +
    bins.map(bin => '<tr><td>' + pct(bin.forecast, 1) + '</td><td>' + pct(bin.observed, 1) + '</td><td>' + bin.n +
      (bin.small ? ' · small' : '') + '</td></tr>').join('') + '</tbody></table></div></details></div></div></section>' +
    soccerValidationView() + openingGoalAccuracy() +
    '<section class="card card-pad"><div class="block-title"><h2>Probability scores</h2><p>Brier sums squared probability errors over all outcomes. Winner markets with different outcome counts need separate comparisons.</p></div>' +
    '<div class="table-scroll"><table><thead><tr><th>Market</th><th class="num">Events</th><th class="num">Baseline</th><th class="num">With form</th>' +
    '<th class="num">Full</th><th class="num">Full accuracy</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
    '<p class="source-line">' + e(news + late) + '</p></section>' +
    (leadRows?'<section class="card card-pad"><div class="block-title"><h2>Effect of player news</h2>'+
    '<p>Each row compares the same games at the same time before play. Very few games have archived player news, so the results are inconclusive.</p></div>'+
    '<div class="table-scroll"><table><thead><tr><th>Cutoff and market</th><th>Events</th><th>Games with news</th><th>Brier without news</th><th>Brier with news</th></tr></thead><tbody>'+
    leadRows+'</tbody></table></div><a href="./data/backtest-15.json" download="formline-backtest-15.json">15-minute report JSON</a></section>':'')+
    '<section class="card card-pad"><div class="block-title"><h2>Projection error</h2><p>Mean absolute error. Player rows count matched observations and also show the distinct event count.</p></div>' +
    '<div class="table-scroll"><table><thead><tr><th>Projection</th><th class="num">Observations</th><th class="num">Events</th>' +
    '<th class="num">Baseline</th><th class="num">With form</th><th class="num">Full</th></tr></thead><tbody>' + errorRows +
    '</tbody></table></div></section><section class="card card-pad"><div class="block-title"><h2>Model vs sportsbook</h2>' +
    '<p>The model reruns at the exact quote cutoff. Book probabilities have the margin removed. Pushes and voids are excluded.</p></div>' +
    markets + '</section><p class="source-line">Small = fewer than ' + report.minSample +
    ' distinct events. Standard cutoff is 60 minutes before start. Archive result availability is conservatively modeled.</p></div>';
}

export function drawCalibration(canvas, report, leagueId) {
  if (!canvas) return;
  const league = report.leagues.find(row => row.id === leagueId) ?? report.leagues.find(row => row.id === 'NBA') ?? report.leagues[0];
  const bins = league?.markets.find(row => row.key === 'winner')?.full.bins ?? [];
  if (!bins.length) return;
  const width = Math.max(275, canvas.clientWidth);
  const height = Math.max(150, canvas.clientHeight);
  const scale = window.devicePixelRatio || 1;
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  const design=getComputedStyle(canvas);
  const theme=token=>design.getPropertyValue(token).trim();
  ctx.scale(scale, scale);
  ctx.font = '12px '+theme('--font');
  const bottom = height - 24;
  const grid = bottom - 9;
  for (const tick of [0, 0.25, 0.50, 0.75, 1]) {
    const y = bottom - tick * grid;
    ctx.strokeStyle = theme('--line');
    ctx.beginPath(); ctx.moveTo(41, y); ctx.lineTo(width - 4, y); ctx.stroke();
    ctx.fillStyle = theme('--muted');
    ctx.fillText(Math.round(tick * 100) + '%', 1, y + 4);
  }
  const step = (width - 47) / bins.length;
  const bar = Math.min(21, step * 0.31);
  for (const [i, bin] of bins.entries()) {
    const x = 41 + step * (i + 0.5);
    ctx.globalAlpha = bin.small ? 0.66 : 1;
    ctx.fillStyle = theme('--neutral-bar');
    ctx.fillRect(x - bar - 1, bottom - bin.forecast * grid, bar, bin.forecast * grid);
    ctx.fillStyle = theme('--chart-accent');
    ctx.fillRect(x + 1, bottom - bin.observed * grid, bar, bin.observed * grid);
    ctx.globalAlpha = 1;
    ctx.fillStyle = theme('--muted');
    ctx.textAlign = 'center';
    ctx.fillText(Math.round(bin.from * 100) + 's', x, bottom + 17);
  }
}
