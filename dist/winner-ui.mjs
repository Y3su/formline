import {releaseLabel} from './core/release.mjs';
import replay from './data/winner-replay.json' with {type:'json'};
import {e,ph} from './views.mjs';
const pct=x=>Number.isFinite(x)?(100*x).toFixed(1)+'%':'—';
const num=x=>Number.isFinite(x)?x.toFixed(4):'—';
export const labels={NBA:'NBA',NFL:'NFL',ATP:'ATP singles',WTA:'WTA singles',EPL:'Premier League',WC:'World Cup'};
const pair=(r,k,fmt=num)=>fmt(r.base[k])+' → '+fmt(r.trial[k]);
function table(groups,names=labels){
 return '<div class="pk-table" tabindex="0"><table><thead><tr><th>Competition</th><th>Graded</th><th>Brier</th><th>Log loss</th><th>Hit rate</th><th>Mean confidence</th></tr></thead><tbody>'+
 groups.map(([l,r])=>'<tr><td>'+e(names[l])+'</td><td>'+r.n+(r.total?' / '+r.total:'')+'</td><td>'+pair(r,'brier')+'</td><td>'+pair(r,'loss')+'</td><td>'+pair(r,'hit',pct)+'</td><td>'+pair(r,'chance',pct)+'</td></tr>').join('')+'</tbody></table></div>';
}
function fixture(g){
 const r=g.latest;
 return '<details data-row="winner-'+e(g.id)+'"><summary>'+e(g.home)+' vs '+e(g.away)+' · '+e(ph(g.start))+' PHT</summary>'+
 '<p>'+e(r.reason)+' · History '+r.history.home+' / '+r.history.away+' games</p>'+
 '<div class="pk-table"><table><thead><tr><th>Outcome</th><th>Current</th><th>Trial</th></tr></thead><tbody>'+
 Object.keys(r.base).map(k=>'<tr><td>'+e(k==='home'?g.home:k==='away'?g.away:'Draw / tie')+'</td><td>'+pct(r.base[k])+'</td><td>'+pct(r.trial[k])+'</td></tr>').join('')+
 '</tbody></table></div><p>First '+e(ph(g.first.at))+' · Latest '+e(ph(r.at))+' PHT · '+r.news+' updates</p></details>';
}
export function winnerPanel(data){
 const entries=Object.entries(data??{}).filter(([,d])=>d?.first).sort((a,b)=>b[1].upcoming.length-a[1].upcoming.length);
 const names={...labels,...Object.fromEntries(entries.filter(([,d])=>d.label).map(([k,d])=>[k,d.label]))};
 const graded=entries.filter(([,d])=>d.graded||!d.label);
 return '<details class="pk-analysis" data-row="winner-trial"><summary>Match winners · Four sports · Live comparison</summary>'+
 '<p>Current → trial on the same fixtures. Lower Brier and log loss are better. Soccer covers 90 minutes, NBA includes overtime, NFL includes regular-season ties and tennis requires a completed match.</p>'+
 (data?.partial?'<p>Some soccer reports are unavailable. Retry the refresh.</p>':'')+
 '<p>Tennis v2 tests confidence calibration. Soccer uses the current forecast for each competition. Tables include additional leagues as results arrive.</p>'+
 (entries.length?'<h3>Live · First pregame forecast</h3>'+table(graded.map(([k,d])=>[k,d.first]),names)+
 '<h3>Live · Latest pregame forecast</h3>'+table(graded.map(([k,d])=>[k,d.latest]),names)+
 entries.map(([l,d])=>'<details data-row="winner-'+e(l)+'"><summary>'+e(names[l])+' · '+d.upcoming.length+' upcoming · '+(d.failed&&d.label?'Feed unavailable':releaseLabel(d.release))+'</summary>'+
 (d.release?.at?'<p>'+e(d.release.reason)+' '+e(ph(d.release.at))+' PHT</p>':'')+
 '<p>Result check '+(d.checked?e(ph(d.checked))+' PHT':'pending')+' · '+d.waiting+' unresolved · '+(d.failed??0)+' failed checks'+(d.failed&&d.attempt?' (attempt '+e(ph(d.attempt))+' PHT)':'')+' · '+(d.graded-d.first.n)+' fallback or excluded</p>'+
 d.upcoming.map(fixture).join('')+'</details>').join(''):'<p>Live comparison unavailable. Historical results remain below.</p>')+
 '<h3>Historical replay · 60 minutes before start</h3>'+table(Object.entries(replay.report))+
 '<p>Graded / total includes only comparisons with three prior games per side in the numerator. Automatic qualification requires 200 eligible results over 30 Philippine dates, a Brier gain above 2.58 day-clustered standard errors, no worse log loss and no lower hit rate at both cutoffs. At least 50 fresh games across seven dates must confirm the gain. A subsequent decline restores the previous model.</p></details>';
}
