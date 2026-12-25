import {impactReview} from './impact-review.mjs';
import {e,ph} from './views.mjs';
const when=t=>e(ph(t))+' PHT',pct=p=>(100*p).toFixed(2)+'%';
const names={predicted:'Predicted XI',reported:'Reported · unconfirmed',confirmed:'Confirmed XI',conflict:'Conflicting reports'};
function score(t){
 return t.n?e(t.n)+' games over '+e(t.days)+' days · '+e(t.changed)+' changed<br>Live '+t.live.toFixed(5)+' → Trial '+t.test.toFixed(5)+' · '+(t.review?'Review evidence':'Collecting evidence'):'No graded comparisons yet';
}
function item(x){
 const a=x.estimate;
 const units=a?.groups.map(g=>[g.keeperChanged==null?'':g.keeperChanged?'Keeper changed':'Same keeper',
  g.defendersChanged==null?'':g.defendersChanged+' new defenders',g.front?'Attacking pairs started together '+pct(g.front.shared):''].filter(Boolean).join(' · '));
 return '<details><summary>'+e(x.name)+' · '+e(names[x.kind])+'</summary><p>'+when(x.start)+' · '+e(x.code)+'</p><p>'+
 (a?'No goal before 05:00<br>Live at check '+pct(a.p)+' → Trial '+pct(a.q)+'<br>Known starters '+e(a.matched.join(' / '))+
  (a.historyAt&&a.historySource==='ESPN'?'<br><a href="https://www.espn.com/soccer/match/_/gameId/'+e(a.example)+'" target="_blank" rel="noopener noreferrer">ESPN match history</a> &middot; '+e(a.historyCount)+' league games &middot; Compared '+when(a.historyAt)+'<br>Commentary before 05:00.':a.historyAt?'<br><a href="https://www.fotmob.com/match/'+e(a.example)+'" target="_blank" rel="noopener noreferrer">FotMob match history</a> · '+e(a.historyCount)+' league games · Compared '+when(a.historyAt)+'<br>Shots from minutes 1–5 are a proxy for early pressure.':'')+
  (units.some(Boolean)?'<br>'+units.map((s,i)=>s?(i?'Away · ':'Home · ')+e(s):'').filter(Boolean).join('<br>'):''):
 x.kind==='conflict'?'Forecast withheld due to conflicting confirmations.':'Lineup saved. Insufficient verified player history.')+'</p>'+
 '<p><a href="'+e(x.url)+'" target="_blank" rel="noopener noreferrer">'+e(x.source)+'</a> · Observed '+when(x.at)+
 (x.updated?' · Published or updated '+when(x.updated):'')+(x.failed?' · Latest check failed':'')+'</p></details>';
}
export function xiPanel(t){
 if(!t)return '<p class="pk-caption">Lineup trial · Waiting for first check</p>';
 return '<details class="pk-analysis" data-row="xi-trial"><summary>Lineup trial · '+e(t.fixtures.length)+' upcoming with team news</summary>'+
 '<p>No goal before 05:00 · Separate from live rankings and training. Checked '+when(t.at)+'</p>'+
 '<p>'+e(t.upcoming)+' upcoming checked · '+e(t.failed)+' unavailable · '+e(t.conflicts)+' conflicts in trial</p>'+
 '<p>Saved matches · '+e(t.counts.predicted)+' predicted · '+e(t.counts.reported)+' reported · '+e(t.counts.confirmed)+' confirmed. A match can appear in several stages.</p>'+
 (t.sources?.length?'<p>'+t.sources.map(x=>e(x.name)+' '+e(x.n)).join(' · ')+'<br>'+e(t.scored)+' with enough player history for a probability comparison</p>':'')+
 '<h3>Automatic lineup checks</h3><p>'+e(t.tracked??0)+' fixtures monitored · Up to 100 recent confirmations</p>'+
 ((t.audits??[]).map(x=>'<details><summary>'+e(x.name)+' · '+when(x.start)+'</summary>'+impactReview(x.audit)+'</details>').join('')||'<p>Waiting for confirmed starting elevens.</p>')+
 t.fixtures.map(item).join('')+'<h3>Starting lineup accuracy</h3>'+
 (t.reliability.map(s=>'<p>'+e(s.source)+' · '+e(s.matched)+' of '+e(22*s.n)+' names matched ('+pct(s.matched/(s.n*22))+') · '+e(s.independent)+' of '+e(s.n)+' matches checked against another source</p>').join('')||'<p>Waiting for paired predicted and confirmed lineups.</p>')+
 '<h3>Probability accuracy</h3><p>Lower Brier scores are better. Each comparison uses the live probability at the same check. The Top 10 subset tracks actual picks only.</p>'+
 t.comparisons.map(c=>'<p><b>'+e(names[c.stage])+'</b><br>All · '+score(c.all)+'<br>Top 10 · '+score(c.top)+'</p>').join('')+
 '<p>Review requires 200 matches over at least 30 PHT days, a clear Brier improvement and no worse log loss. No automatic promotion.</p></details>';
}
