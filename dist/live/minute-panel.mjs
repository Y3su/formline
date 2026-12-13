import {pairEvidence,limitedHistory} from './first-goal-panel.mjs';
import {e,pct,ph,number} from '../views.mjs';
import {minuteHistory,minuteChecks} from './minute-goals.mjs';
import {scheduleURL,reportURL} from '../catalog/fotmob.mjs';
import {resultFeeds} from '../catalog/lower-results.mjs';
import {seasonLabel} from '../core/opening-competition.mjs';

export function minutePanel(f,event){
 const start='<section class="card card-pad opening-goals"><h2>No goal before 05:00</h2>';
 const check=minuteChecks.get(f.id);
 const stamp=check?.lastSuccess??f.asOf;
 const source='<p class="source-line"><a href="'+scheduleURL(f.id)+'">FotMob</a>'+
  (stamp?' · Last checked successfully '+e(ph(stamp))+' PHT':'')+
  (check?.error?' · '+e(check.error)+' Last attempt '+e(ph(check.attemptedAt))+' PHT. Showing saved reports.':'')+'</p>';
 if(f.kind==='minute-gap')return start+'<p>Probability unavailable. '+f.sample+' usable results, '+f.missing+
  ' gaps. A forecast needs at least 100 matches and 90% timing coverage.</p>'+source+'</section>';
 const no=1-f.yes;
 const row=(label,value)=>'<tr><th scope="row">'+label+'</th><td>'+pct(value,1)+'</td><td>'+number(1/value,2)+'</td></tr>';
 return start+'<p class="source-line">Pregame · '+e(resultFeeds[f.id].name)+(f.pair?' · Team matchup · Experimental':' average')+' · Reported minutes 1′–5′</p>'+
  '<table class="early-rates"><thead><tr><th>Outcome</th><th>Chance</th><th>Fair odds</th></tr></thead><tbody>'+
  row('No goal',no)+row('Any goal',f.yes)+'</tbody></table>'+
  (f.pair?pairEvidence(event,f):f.version==='minute-v1'?'':'<p>'+limitedHistory+'</p>')+
  '<p><strong>Minute estimate</strong> · '+f.noGoals+' of '+f.sample+' competition games had no goal recorded through 5′.'+
  (f.previous?' Includes '+f.previous+' games from last season.':'')+(f.missing?' Excludes '+f.missing+' incomplete reports.':'')+'</p>'+
  '<p class="source-line">No lineup adjustment. The minute reports lack verified opening shot and formation history.</p>'+
  '<p>Exact seconds are unavailable. '+(f.ambiguous?'If all '+f.ambiguous+' first goals marked 5′ fell outside the cutoff, the no-goal estimate would be '+pct(1-f.lower,1)+'.':'No opening goal was marked 5′.')+'</p>'+
  '<p class="source-line">1xBet Philippines cutoff and price unverified. The fair odds use minutes 1′–5′.</p>'+
  '<details class="match-disclosure"><summary>Source and cutoff</summary>'+
  (f.version==='minute-v1'?'<p>This saved forecast used the competition rate.</p>':'')+
  '<p>Latest included report '+e(ph(f.asOf))+' PHT · Estimate recorded '+e(ph(f.at))+' PHT.</p></details>'+source+'</section>';
}

export function minuteHistoryPanel(event,id,previous,at){
 const cutoff=new Date(Math.min(Date.parse(event.start),at?Date.parse(at):Date.now())).toISOString();
 const {season,clubs,names,previousAvailable}=minuteHistory(id,event,previous,cutoff);
 const stats=[],cards=[];
 for(const {team,name,games} of clubs){
  const counts=[true,false].map(own=>games.filter(r=>r[6].some(g=>(g[0]===team)===own)).length);
  stats.push('<tr><th scope="row">'+e(name)+'</th><td>'+games.length+'</td>'+
   counts.map(n=>'<td>'+pct(n/games.length,0)+'</td>').join('')+'</tr>');
  const goals=games.flatMap(r=>r[6]),scored=goals.filter(g=>g[0]===team).length;
  const list=games.map(([key,,date,h,a,score,early,time])=>{
    const detail=early.map(([club,minute])=>e(names[club])+' '+minute+'′').join(', ')||'No early goal';
    return '<li><a href="'+reportURL(key)+'">'+e(names[h])+' '+e(score)+' '+e(names[a])+'</a><br>'+detail+
     '<p class="source-line">'+e(ph(date))+' PHT · Checked '+e(ph(time))+' PHT</p></li>';
  }).join('');
  cards.push('<section class="goal-team"><h3>'+e(name)+'</h3>'+(games.length?
   '<details class="match-disclosure"><summary>'+scored+' scored · '+(goals.length-scored)+' conceded · '+games.length+
   ' matches</summary><ul>'+list+'</ul></details>':'<p>Team history unavailable for this season.</p>')+'</section>');
 }
 return '<section class="card card-pad goal-history"><h2>Goals by team · 1′–5′</h2>'+
  (previousAvailable?'<div class="segment goal-season">'+[false,true].map(old=>'<button type="button" data-action="goal-season" data-id="'+
   (old?'previous':'current')+'" aria-pressed="'+(previous===old)+'" class="'+(previous===old?'active':'')+'">'+
   (old?'Previous season':'This season')+'</button>').join('')+'</div>':'')+
  '<p class="source-line">'+seasonLabel(season)+' · Share of matches with an early goal for or against each team.</p>'+
  '<table class="early-rates"><thead><tr><th>Team</th><th>Games</th><th>Scored</th><th>Conceded</th></tr></thead><tbody>'+
  stats.join('')+'</tbody></table><div class="goal-team-grid">'+cards.join('')+'</div></section>';
}
