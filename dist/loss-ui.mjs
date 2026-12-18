import {e,ph} from './views.mjs';
import {labels} from './core/loss-factors.mjs';
const pct=p=>(p*100).toFixed(2)+'%';
const ratio=r=>r.n?r.lost+'/'+r.n+' lost ('+pct(r.lost/r.n)+')':'No comparison games';
const time=t=>e(ph(t))+' PHT';
const score=n=>Number.isFinite(n)?n.toFixed(5):'—';
// Dated source checks are display-only. They never enter a lock or training row.
function followUp(r){
 const fields=r.id.split(':');
 const key=[fields[0],...fields.slice(-3,-1),Date.parse(r.start)].join('/');
 const notes={
  ['esp.copa_del_rey/4438/2737/'+Date.parse('2026-12-16T18:00Z')]:[
   'LaLiga','https://www.laliga.com/es-US/partido/temporada-2026-2027-copa-del-rey-cd-castellon-albacete-bp-5',
   'Both starting elevens verified. A replay using 17 domestic matches for Castellón and 18 for Albacete put early-goal risk at 7.90%.'],
  ['uefa.europa.conf/20710/19246/'+Date.parse('2026-12-17T20:00Z')]:[
   'UEFA','https://match.uefa.com/v5/matches/2050410/lineups',
   'Both starting elevens verified. Five more qualifying games for Borac and three for Riga passed the timing checks.']
 };
 const note=notes[key];
 return note?'<p><b>Post-match check · 19 Dec 2026 PHT</b><br>'+e(note[2])+' This evidence did not change the locked pick. <a target="_blank" rel="noopener noreferrer" href="'+note[1]+'">'+note[0]+' lineups</a></p>':'';
}
function evidence(r){
 const gaps=r.codes.filter(k=>['average','noPressure','noXI','thin'].includes(k));
 const signals=r.codes.filter(k=>!gaps.includes(k));
 const goal=Number.isFinite(r.seconds)?[Math.floor(r.seconds/60),r.seconds%60].map(n=>String(n).padStart(2,'0')).join(':'):'before 05:00';
 return '<div class="record-review"><p><b>First goal · '+e(r.first??'Team unavailable')+' · '+goal+'</b></p>'+
 '<p>Locked '+time(r.at)+' · '+pct(r.p)+' no goal · '+pct(1-r.p)+' early goal.</p>'+
 (r.context?'<p>'+e(r.context)+'</p>':'')+
 '<p><b>At lock</b> · '+(r.confirmed?'Lineups confirmed':'Lineups unconfirmed')+'</p>'+
 '<p>'+e(signals.map(c=>labels[c]).join(' · ')||'No tracked warning crossed its threshold.')+'</p>'+
 (gaps.length?'<p><b>Data limits</b> · '+e(gaps.map(k=>labels[k]).join(' · '))+'</p>':'')+
 (r.latest!=null?'<p><b>After lock</b> · '+pct(r.latest)+' no goal at '+time(r.finalAt)+'. '+e(r.changes.join(' '))+'</p>':'<p>No later pregame estimate recorded.</p>')+
 followUp(r)+'<p>These signals describe the forecast. They cannot establish what caused the goal.</p>'+
 (/^https:\/\//.test(r.source)?'<a href="'+e(r.source)+'" target="_blank" rel="noopener noreferrer">Result source</a>':'')+'</div>';
}
export function matchLoss(report,x){
 const r=x.top&&x.y===0&&report?.losses.find(r=>r.id===x.id);
 return r?'<h4>Automatic loss review</h4>'+evidence(r):'';
}
export function lossPanel(report,training){
 if(!report)return '<p class="pk-caption">Top 10 loss review · Awaiting the next results check.</p>';
 const m=training?.review;
 return '<details class="pk-analysis" data-row="loss-report"><summary>Top 10 loss review · '+report.lost+' losses in '+report.n+' graded picks</summary>'+
 '<p>All saved daily lists · No goal before 05:00 · Updated '+time(report.at)+'</p>'+
 '<p>Expected losses from the locked probabilities · '+report.expected.toFixed(1)+'. Actual losses · '+report.lost+'. Pending and reconstructed picks are excluded.</p>'+
 '<h3>Learning progress</h3>'+
 (m?'<p>'+m.trained+' eligible matches with team history at lock, including '+m.losses+' losses. Trained '+time(training.savedAt)+'.</p>'+
 '<p>'+m.paired+' prospective Top 10 comparisons over '+m.dates+' PHT dates. Brier score · challenger '+score(m.candidate)+' / published '+score(m.current)+'. Lower is better.</p>':'<p>Waiting for the first training run with lock data.</p>')+
 '<p>'+(training?.active==='review'?'The validated adjustment is active.':'Testing separately. A change requires clear gains on both overall and Top 10 forecasts, each across at least 200 games and 30 dates, without worse log loss.')+'</p>'+
 '<h3>Signals at lock</h3><p>Compare losses with and without each signal. Groups overlap. Small samples can be misleading.</p>'+
 (report.factors.map(f=>'<p><b>'+e(labels[f.code])+'</b><br>With · '+ratio(f)+'<br>Without · '+ratio(f.without)+'</p>').join('')||'<p>No flagged losses yet.</p>')+
 '<h3>Reviewed matches</h3>'+report.losses.map(r=>'<details data-row="loss:'+e(r.id)+'"><summary>'+e(r.day)+' · #'+r.rank+' · '+e(r.home)+' vs '+e(r.away)+'</summary>'+evidence(r)+'</details>').join('')+'</details>';
}
