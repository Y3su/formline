import {pressurePanel} from './pressure-panel.mjs';
import {pairEvidence,limitedHistory} from './first-goal-panel.mjs';
import {minutePanel} from './minute-panel.mjs';
import { e, ph, pct, number, sourceLink } from '../views.mjs';
import { openingForecast } from './opening-goal.mjs';
import teamValidation from '../data/team-opening-validation.json' with { type: 'json' };
import { openingExpansion, seasonLabel } from '../core/opening-competition.mjs';

import {savedLineups,lineupKey} from './client.mjs';
import {watchProvider} from './lineup-watch.mjs';

function backgroundStatus(event,stopped){
 const stored=savedLineups.get(lineupKey(event));
 const time=v=>e(ph(v))+' PHT';
 if(!stored)return '';
 const game=stored.game;
 const status=stored.failed?'Competition check failed.':stored.verified?'Schedule verified '+time(stored.verified)+'.':'Schedule check pending.';
 if(!game)return '<p class="source-line">Background monitoring · '+status+
  (!stopped&&Date.parse(event.start)-Date.now()<=5400000?' No saved lineup check yet.':'')+'</p>';
 const summary={confirmed:'Both XIs confirmed',reported:'Reported starters',partial:'One lineup available',pending:'Awaiting lineups',unavailable:'Sources unavailable'};

 const warnings=game.sources.summary==='failed'||game.sources.supplement==='failed'?' · Source gap':'';
 const rows=game.series.slice().reverse().map(item=>{
  const changed=Number.isFinite(item.adjusted)?' · '+pct(1-item.adjusted,2)+' no goal':'';
  return '<li><strong>'+time(item.at)+'</strong><br>'+e(summary[item.status])+changed+
   item.players.map(p=>'<p>'+sourceLink(p.source)+' · '+e(event[p.side].name)+'<br>'+e(p.names.join(' · '))+'</p>').join('')+'</li>';
 });
 return '<p class="source-line">Background check · '+time(game.checkedAt)+'<br>'+e(summary[game.status])+warnings+'</p>'+
  '<details class="match-disclosure"><summary>Saved pregame checks ('+rows.length+')</summary><p>'+status+
  ' Only changes create another entry. The lineup estimate is experimental.</p><ul>'+rows.join('')+'</ul></details>';
}

export function watchPanel(event,forecast,revision,revisions,latest,failedAt){
 const source=watchProvider(event);
 if(!source)return '';
 const stopped=Date.now()>=Date.parse(event.start);
 const archived=revision&&revision.key!==revisions.at(-1)?.key&&revisions.length;
 const data=archived||stopped?revision?.liveData:latest??revision?.liveData;
 const watch=data?.event?.start===event.start?data.lineupWatch:null;
 const report=watch?.report;
 const prior=revisions.filter(row=>Date.parse(row.at)<Date.parse(revision?.at)&&row.forecast.openingGoal?.pressure).at(-1);
 const pressure=forecast?.pressure;
 const used=pressure?.clubs.filter(c=>c.source===report?.source.url&&c.source).length;
 const failed=!archived&&!stopped&&failedAt;
 const saved=!!report&&(watch.status!=='published'||failed);
 const start=Date.parse(event.start)-5400000;
 const time=value=>e(ph(value))+' PHT';
 const stage=stopped||archived?'Saved pregame check':Date.now()<start?'Lineup window starts '+time(start):
  'Checks every '+(Date.parse(event.start)-Date.now()<=1200000?'minute':'two minutes')+' while open';
 const status=watch?.status==='summary'?'Checking explicit starter confirmations only.':failed||watch?.status==='failed'?'Check failed.':watch?.status==='pending'?'Awaiting both starting lineups.':
  watch?.status==='published'?report.official?'Official sheet published.':report.confirmed?'Confirmed starters published.':'Team news published.':
  !stopped&&!archived&&Date.now()>=start?'Waiting for a source check.':'';
 const active=pressure?.clubs.filter(c=>c.xi==='Confirmed').length;
 const movement=prior&&pressure&&prior.forecast.openingGoal.pressure.yes!==pressure.yes?
  '<p>Previous no-goal estimate '+pct(1-prior.forecast.openingGoal.pressure.yes,2)+' · '+time(prior.at)+'</p>':'';
 return '<section class="lineup-watch"><h3>Pregame lineup check</h3>'+
  (pressure?'<p><strong>'+pct(1-pressure.yes,2)+' no goal</strong> · '+pct(pressure.yes,2)+' early goal</p>'+
    '<p>Experimental · '+(active===2?'Both starting XIs confirmed':active===1?'One starting XI confirmed':used?'Reported XIs · awaiting official confirmation':'Waiting for confirmed XIs')+'</p>'+movement:'')+
  '<p class="source-line">'+sourceLink(report?.source??watch?.source??source)+' · '+stage+'<br>'+status+
   (saved?' Keeping the saved report.':'')+
   (report&&pressure&&!used&&active===2?' Using higher-priority confirmed team sheets.':'')+
   (report&&!pressure?' Player adjustment unavailable.':'')+'</p>'+
  (archived?'':backgroundStatus(event,stopped))+
  (watch?.checkedAt||failed?'<p class="source-line">Latest check '+time(failed||watch.checkedAt)+
   ((failed||watch.status==='failed')&&watch.lastSuccessAt?' · Last successful check '+time(watch.lastSuccessAt):'')+'</p>':'')+
  (pressure?pressurePanel(event,forecast,true):'')+
  (report?'<details class="match-disclosure"><summary>Source and starting players</summary><p>'+(report.sourceUpdatedAt?'Updated '+time(report.sourceUpdatedAt)+' · ':'')+'First seen '+time(report.observedAt)+'</p>'+
    report.names.map((list,i)=>'<p><strong>'+e(event[i?'away':'home'].name)+'</strong><br>'+e(list.join(' · '))+'</p>').join('')+'</details>':'')+
  '</section>';
}

export function openingGoalPanel(event, revision, revisions = [],latest,failedAt) {
  const saved = revision?.forecast.openingGoal;
  const forecast = saved ?? openingForecast(event, new Date().toISOString());
  const monitor=watchPanel(event,forecast,revision,revisions,latest,failedAt);
  if (!forecast&&monitor)return '<section class="card card-pad opening-goals"><h2>No goal before 05:00</h2>'+monitor+'<p>Five-minute estimate unavailable.</p></section>';
  if (!forecast) return event.sport==='soccer'&&/^(eg|bl3|as|stv|fm)-/.test(event.providerId)?
    '<section class="card card-pad opening-goals"><h2>No goal before 05:00</h2><p>Probability unavailable. This schedule has results but no verified goal times in seconds.</p></section>':'';
  if(forecast.version==='minute-v1'||forecast.kind==='minute'||forecast.kind==='minute-gap')return monitor+minutePanel(forecast,event);
  const expansion = forecast.seasons && openingExpansion[forecast.id];
  const auditPath = forecast.exactFotmob?'./api/soccer-opening/'+forecast.id:forecast.clockAudit?'./data/verified-clocks.json':forecast.extra?'./data/additional-clocks.json':forecast.pair ? './data/first-goal-validation.json' : forecast.version ? './data/early-validation.json' : expansion ? './data/opening-expansion.json' : './data/opening-goals.json';
  const sample = forecast.seasons?.map(({season,n})=>seasonLabel(season)+' · '+n.toLocaleString()+' matches').join(' + ');
  const phase = forecast.phase&&forecast.phase!=='league' ? ' · '+forecast.phase.replaceAll('-',' ') : '';
  if(forecast.clockAudit&&forecast.kind==='unavailable')return '<section class="card card-pad opening-goals"><h2>No goal before 05:00</h2><p>'+forecast.sample+' verified matches. Automatic activation requires 100 matches, at least 90% coverage and a verified clock source.</p>'+monitor+'</section>';
  if(forecast.kind==='unavailable')return '<section class="card card-pad opening-goals" aria-labelledby="opening-goal-heading">'+
    '<h2 id="opening-goal-heading">No goal before 05:00</h2>'+monitor+'<p>'+e(forecast.phase?
      'Probability unavailable. This phase has '+forecast.sample+' verified matches. Formline needs '+forecast.minimum+'.':
      'Probability unavailable until the competition phase is verified.')+'</p>'+
    (sample?'<p class="source-line">'+e(sample+phase)+'</p>':'')+'</section>';
  const no = 1 - forecast.yes;
  const evaluation=teamValidation.leagues[forecast.id];
  const tested=evaluation?.comparisons.teamVsAverage;
  const usingAverage=forecast.kind==='average';
  const testReason=expansion?(forecast.tested===1?'One later match is too few to validate the matchup model.':forecast.tested?
    'The matchup model did not clearly beat the average in '+forecast.tested+' tests.':
    'There were too few comparable test matches to validate a team-specific adjustment.'):
    tested?.n&&evaluation.selected==='average'?(tested.delta===0?
    'The team-history model tied the average on '+tested.n+' later matches.':
    'The team-history model did not reliably improve on the average across '+tested.n+' later matches.'):
    'This forecast uses the historical competition rate.';
  const provisional = forecast.stage === 'confirmed' && revisions
    .map(row => row.forecast.openingGoal).find(row => row?.stage === 'provisional' && Number.isFinite(row.yes) && row.at <= forecast.at);
  const delta = provisional && 100 * (provisional.yes - forecast.yes);
  const labels = [forecast.method??(forecast.kind === 'average' ? 'Competition average' : 'Matchup estimate'),
    forecast.pair ? 'Team history' : forecast.stage === 'confirmed' ? 'Starting lineups confirmed' : 'Provisional', 'Pregame'];
  const line = (outcome, p) => '<tr><th scope="row">'+outcome+'</th><td>'+pct(p, 1)+
    '</td><td>'+(p > 0 ? number(1 / p, 2) : '—')+'</td></tr>';
  const sources = forecast.sheets.flatMap((sheet, i) => sheet ? ['<li>'+e(event[i ? 'away' : 'home'].name)+' · '+
    sourceLink(sheet.source)+' · '+e(ph(sheet.at))+' PHT</li>'] : []);
  return '<section class="card card-pad opening-goals" aria-labelledby="opening-goal-heading"><h2 id="opening-goal-heading">No goal before 05:00</h2>'+
    monitor+'<p class="source-line">'+(monitor&&forecast.pressure?'Team baseline · Fair odds before lineup adjustment':labels.join(' · '))+'</p>'+
    (sample?'<p class="source-line">'+e((expansion?.name??forecast.id)+(forecast.scope?" · "+forecast.scope:phase)+' · '+sample)+'</p>':'')+
    '<div class="table-scroll" tabindex="0" role="region" aria-label="First five minutes probabilities">'+
    '<table><thead><tr><th scope="col">Outcome</th><th scope="col">Chance</th><th scope="col">Fair odds</th></tr></thead><tbody>'+
    line('No goal', no)+line('Either team scores', forecast.yes)+'</tbody></table></div>'+
    (forecast.pair?pairEvidence(event,forecast):forecast.limited?'<p>'+limitedHistory+'</p>':usingAverage ? '<p><strong>Why this uses the competition average</strong><br>'+e(testReason)+
      ' <a href="#accuracy">See the five-minute accuracy tests</a>.</p>' :
      '<p>'+ (forecast.confirmedInputs ? 'Uses confirmed starters and prior results.' :
        forecast.inputs === 'expected' ? 'Uses recent starting elevens and prior matches.' :
        forecast.inputs === 'team-history' ? 'Pairs each attack with the other team’s early conceding record. Competition average for no goal '+pct(1-forecast.average,1)+'.' :
        'Uses early shots, chances created or conceded, and opponent strength.')+'</p>')+
    (monitor&&forecast.pressure?'':pressurePanel(event,forecast))+
    (!forecast.pair && provisional ? '<p><strong>No goal probability</strong> · '+pct(1-provisional.yes, 1)+' provisional → '+pct(no, 1)+
      ' after both lineups'+(Math.abs(delta) < 0.05 ? ' · unchanged' : ' · '+(delta > 0 ? '+' : '')+number(delta, 1)+' pp')+'</p>' : '')+
    '<p class="source-line">1xBet Philippines · matching price and rules unverified.</p>'+
    '<details class="match-disclosure"><summary>Cutoff and sources</summary>'+
    (usingAverage?'<p>'+forecast.noGoals.toLocaleString()+' of '+forecast.sample.toLocaleString()+
      ' audited matches in this forecast’s reference reached 05:00 at 0–0.</p>':'')+
    '<p>Only valid goals before 05:00 count. An overturned goal is excluded. A goal at exactly 05:00 is outside the window.</p>'+
    '<p>'+(saved ? 'Forecast recorded '+e(ph(forecast.at))+' PHT. ' : '')+(forecast.exactFotmob?'FotMob results cutoff ':'ESPN results cutoff ')+e(ph(forecast.asOf))+
    ' PHT. <a href="'+auditPath+'">'+(forecast.exactFotmob?'FotMob reports':forecast.extra||forecast.clockAudit?'ESPN clock archive':'Audit and backtest data')+'</a></p>'+
    (forecast.clockAudit?'<p>'+forecast.sample+' verified results · Last successful check '+e(ph(forecast.success))+' PHT'+
      (forecast.clockStatus?' · '+e(forecast.clockStatus)+' Attempt '+e(ph(forecast.attempt))+' PHT':'')+'</p>'+
      '<p>Sample comparison · <a href="'+e(forecast.check.url)+'">ESPN seconds</a> · <a href="'+e(forecast.check.fotmob)+'">FotMob minute</a></p>':'')+
    (sources.length ? '<ul>'+sources.join('')+'</ul>' : '')+'</details></section>';
}
