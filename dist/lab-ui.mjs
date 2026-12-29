import {releaseLabel} from './core/release.mjs';
import {e,ph} from './views.mjs';
import {dayKey} from './core/picks.mjs';
import {shortlist} from './core/match-lab.mjs';
const stamp=t=>t?e(ph(t))+' PHT':'Awaiting check';
const pct=p=>(100*p).toFixed(2)+'%';
const points=d=>(d>0?'+':'')+(100*d).toFixed(2)+' pp';
const score=n=>Number.isFinite(n)?n.toFixed(5):'—';
const detail=(id,title,body)=>'<details class="pk-analysis" data-row="'+e(id)+'"><summary>'+e(title)+'</summary>'+body+'</details>';
const metrics=(label,m)=>'<p><b>'+label+'</b> · '+m.w+'/'+m.n+' hits · '+m.days+' dates<br>Published '+score(m.scores.current)+' · Trial '+score(m.scores.enhanced)+' · League '+score(m.scores.league)+'</p>';
function report(m,release){
 return '<p><b>'+e(releaseLabel(release))+'</b> '+(release?.at?e(release.reason)+' '+stamp(release.at):'')+'</p>'+
 '<p>Lower Brier scores mean better probabilities. Each row compares the same fixtures. The first three use the last saved pregame estimates. The shortlist uses its original trial snapshot.</p>'+
 metrics('All forecasts',m.all)+(m.partial?metrics('Shot maps only',m.partial)+'<p>Same matches without shot adjustment '+score(m.partial.scores.historyP)+' · With adjustment '+score(m.partial.scores.pace)+' · Experimental only</p>':'')+metrics('Published Top 10 matches',m.published)+metrics('Qualified',m.qualified)+metrics('Locked trial shortlist',m.locked)+
 '<p>History '+score(m.all.scores.historyP)+' → pressure '+score(m.all.scores.pace)+' → tactics '+score(m.all.scores.tactics)+' → players '+score(m.all.scores.enhanced)+
 '. Pressure data available for '+m.all.pressure+' matches. Starter impact available for '+m.all.lineups+'.</p>'+
 '<p>'+(m.all.clear&&m.published.clear&&m.locked.clear&&(!m.partial?.n||m.partial.clear)?'Initial checks passed.':'Still testing.')+' Each of the full field, published Top 10, shot-only sample and trial shortlist needs 200 results across 30 PHT dates, a clear Brier gain and no worse log loss against the comparison models. Automatic switching requires fresh confirmation on at least 50 matches over seven dates. A subsequent decline restores the previous model.</p>';
}
function card(r,g,pickLink){
 const x=r.model;
 return detail('lab-'+r.id,r.home+' vs '+r.away+' · '+r.score+'/100',
 (r.exposure?'<p>Opening risk trial · '+pct(r.attack)+' no goal · '+(r.exposure.shotsOnly?'Shot map proxy':'Shots, box attempts and corners')+' · '+r.exposure.teams.map(t=>t.n).join(' / ')+' prior matches</p>':'')+
 '<p>'+e(r.competition)+' · '+stamp(r.start)+'</p><div class="lab-values"><span>Published<b>'+pct(r.current)+'</b></span><span>Trial<b>'+pct(r.enhanced)+'</b></span><span>Evidence<b>'+r.score+'/100</b></span></div>'+
 '<p>'+r.n+' matches for the less observed team · Model spread '+points(r.disagreement).replace('+','')+'<br>'+Object.entries(r.parts).map(([k,n])=>e(k)+' '+n).join(' · ')+'</p>'+
 '<p>'+e(r.warnings.join(' · ')||'No active data warnings')+'</p>'+
 (x?.kind==='shots'?'<p>Shot-only adjustment '+points(r.pace-r.historyP)+' · FotMob minutes 1–5</p>'+
 x.teams.map((t,i)=>'<p><b>'+e(i?r.away:r.home)+'</b> · '+t.n+' games · '+t.shots+' shots, '+t.box+' inside the box · '+t.allowed+' conceded<br><a href="https://www.fotmob.com/match/'+e(t.latest)+'">Latest match</a> · Checked '+stamp(t.seen)+'</p>').join(''):x?'<p>Pressure '+points(r.pace-r.historyP)+' · Tactics '+points(r.tactics-r.pace)+' · Players '+(x.player===null?'insufficient data':points(r.enhanced-r.tactics))+'</p>'+
 x.teams.map((t,i)=>'<p><b>'+e(i?r.away:r.home)+'</b> · '+t.n+' prior starts<br>'+t.shots+' shots, '+t.box+' inside the box, '+t.corners+' corners before 05:00<br>'+e(t.shape??'Shape unknown')+(t.shape?(t.reported?' reported':' from prior matches'):'')+' · '+t.matched+'/11 starters matched</p>').join(''):'')+
 '<p>Saved '+stamp(r.at)+' · <a href="'+e(pickLink(g))+'">Open matchup</a></p>');
}
function collectionInfo(c){
 if(!c)return '';
 return '<p><b>Trial shortlist · '+e(c.day)+' PHT</b><br>'+c.locked+' of 10 locked · '+c.later+' added after the first check. '+
  (c.paused?e(c.paused)+'. ':c.capped?c.capped+' more blocked by the three-per-league cap. ':'')+
  'Open slots can fill before kickoff. Saved matches never get replaced.</p>';
}
export function labPanel(data,pickLink,home=false,day=dayKey(Date.now())){
 const lab=data.lab;
 if(!lab)return home?'':'<p>Five-minute lab · Awaiting the first cloud check.</p>';
 const h=lab.health,now=Date.now(),games=new Map(data.games.map(g=>[g.id,g]));
 const lag=(t,m)=>!(Date.parse(t)>now-m*60000);
 const delayed=[['Trial',lab.at,45],['Pregame',h.monitor,45],['Results',data.lastResultSweep,45],['Training',data.training?.savedAt,2160]].filter(([,t,m])=>lag(t,m)).map(([k])=>k);
 const rows=lab.current.filter(r=>r.day===day&&Date.parse(r.start)>now&&games.has(r.id)&&!games.get(r.id).missing&&!games.get(r.id).result);
 const kept=shortlist(rows.filter(r=>!lag(r.checked,45)&&!lag(lab.at,45)&&(r.confirmed||Date.parse(r.start)>now+4500000)));
 const row=r=>card(r,games.get(r.id),pickLink);
 const tools=detail('lab-list','Five-minute lab · '+kept.length+' qualified · '+day,
 '<p>Experimental only · No goal before 05:00. Updated '+stamp(lab.at)+'. The published Top 10 stays separate.</p>'+
 '<p>Minimum 90% trial probability, 75 evidence points and 12 prior matches each. Fresh sources, no conflicting lineups, confirmed starters in the last 75 minutes and at most three matches per competition.</p>'+
 '<p>Evidence measures coverage, not the chance of winning. Team history contributes 25, clock quality 15, freshness 15, starters 15, pressure 10, model agreement 10 and prior calibration 10.</p>'+
 (kept.length?kept.map(row).join(''):'<p>No current matches meet every requirement.</p>')+
 detail('lab-field','Inspect all '+rows.length+' upcoming trials',rows.sort((a,b)=>b.score-a.score).map(row).join('')));
 if(home)return tools;
 return riskView(lab.risk)+detail('lab-health','Data health · '+(delayed.length?'Delayed checks':h.issues.length?'Coverage gaps':'Checks current'),
 '<p>Pregame '+stamp(h.monitor)+'<br>Results '+stamp(data.lastResultSweep)+'<br>Training '+stamp(data.training?.savedAt)+'<br>Trial '+stamp(lab.at)+'</p>'+
 '<p>'+h.verified+'/'+h.total+' schedules verified · '+h.near+' close to kickoff · '+h.sheets+' confirmed lineups · '+h.conflicts+' possible conflicts</p>'+
 '<p>'+h.clockGaps+' timing gaps · '+h.boardGaps+' listing gaps · '+h.missing+' recent finals without a clock · '+h.styles+' new pressure reports</p>'+
 '<p>Near kickoff · '+h.checked+' saved matchup checks · ESPN failures '+h.espnFailed+' · Secondary source failures '+h.fallbackFailed+'. Missing checks are retried on scheduled sweeps.</p>'+
 (h.spain?'<p>Primera Federación · '+(h.spain.failed?'Retry pending · ':'')+e(h.spain.counts?.join(' / ')??'Unknown')+' eligible fixtures · Last success '+stamp(h.spain.success)+' · Attempt '+stamp(h.spain.attempt)+'</p>':'')+
 Object.entries(h.recovery??{}).map(([id,c])=>'<p>FotMob · '+e(id)+' · '+(c.total??0)+' verified shot maps · '+(c.failed?'Retry pending':(c.missing??0)+' incomplete this sweep')+' · Last success '+stamp(c.success)+' · Attempt '+stamp(c.attempt)+(c.relay?'<br>GitHub check '+stamp(c.relay):'')+'</p>').join('')+
 '<p>Schedule gaps · '+e(h.gaps.join(', ')||'None')+'</p>'+h.issues.map(x=>'<p>'+e(x.code)+' · '+e(x.reason)+' · Last snapshot '+stamp(x.at)+'</p>').join(''))+
 (delayed.length?'<p class="pk-alert">Delayed or missing · '+e(delayed.join(', '))+'. Saved reports remain available.</p>':'')+
 collectionInfo(lab.collection)+tools+detail('lab-report','Trial accuracy · '+lab.summary.all.n+' graded',report(lab.summary,lab.release));
}

export function riskView(r){
 if(!r)return '<p>Opening risk · Waiting for the first research snapshot.</p>';
 const labels={current:'Current model',attack:'Attack and defense',reliable:'Reliability-adjusted'};
 const table=(title,rows)=>'<h4>'+title+'</h4><div class="pk-table" tabindex="0"><table><thead><tr><th>Trial</th><th>Hits / graded</th><th>Mean chance</th><th>Brier</th><th>Log loss</th></tr></thead><tbody>'+
 rows.map(([name,t])=>'<tr><td>'+name+'</td><td>'+t.w+' / '+t.n+'</td><td>'+(t.n?pct(t.mean):'—')+'</td><td>'+score(t.brier)+'</td><td>'+score(t.loss)+'</td></tr>').join('')+'</tbody></table></div>';
 return detail('opening-risk','Opening risk · Top 3, 5 and 10 · Research only',
 '<p>First trial snapshot '+stamp(r.at)+' · '+r.days+' PHT dates. Rankings freeze together and may differ from the earlier daily lock. Home is unchanged.</p>'+
 '<p>Current pressure coverage '+r.pressure+' / '+r.field+'. Reliability discounts thin evidence and disagreement. Percentages are forecasts, not ranking scores.</p>'+
 r.groups.map(g=>detail('risk-'+g.k,labels[g.k]+' · '+g.today.length+' picks',
 '<ol>'+g.today.map(t=>'<li>'+e(t.home)+' vs '+e(t.away)+' · '+pct(t.p)+' · '+(t.y==null?'Ungraded':t.y?'Hit':'Miss')+'</li>').join('')+'</ol>')).join('')+
 table('Same matches · all eligible',r.groups.map(g=>[labels[g.k],g.all]))+
 [3,5,10].map((n,i)=>table('Top '+n+' · each ranking',r.groups.map(g=>[labels[g.k],g.bands[i]]))).join('')+
 '<p>Lower Brier and log loss are better. Different lists can have different fixtures. Review requires 200 graded matches across 30 dates on both the common field and current-model Top 10. No automatic promotion.</p>'+
 '<p>'+r.groups.slice(1).map(g=>labels[g.k]+(g.review?' · eligible for review':' · still testing')).join(' / ')+'</p>');
}
