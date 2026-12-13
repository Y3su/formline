import {pct,e,ph,number,sourceLink} from '../views.mjs';
import {formation,styleURL} from '../core/opening-style.mjs';
import spelling from '../data/style-names.json' with {type:'json'};


function shapeDiagram(shape){
 if(!formation(shape))return '';
 const lines=['1',...shape.split('-')].reverse();
 return '<div class="shape-pitch" aria-hidden="true">'+lines.map(n=>'<div>'+'<i></i>'.repeat(Number(n))+'</div>').join('')+'</div>';
}

export function pressurePanel(event,forecast,compact=false){
 const version=forecast.pressure;
 if(!version)return forecast.pressureChecked?
  '<p class="source-line">Lineup and tactics estimate unavailable. Both clubs need enough verified starting lineups, formations and opening shots.</p>':'';
 const delta=100*(forecast.yes-version.yes);
 const movement=Math.abs(delta)<.05?'Under 0.05 points from':number(Math.abs(delta),1)+' percentage points '+(delta>0?'above':'below');
 const teams=version.clubs.map((c,i)=>{
  const team=event[i?'away':'home'];
  const names=c.names.map(key=>c.labels?.[key]??spelling[c.id]?.[key]).filter(Boolean);
  const report=sourceLink({name:'ESPN · '+ph(c.lastStart)+' PHT',url:c.reportURL??styleURL(forecast.id,c.lastId)});
  const source=c.source?sourceLink({name:c.xi+' lineup',url:c.source})+' · '+ph(c.observed)+' PHT<br>':'';
  const label=c.xi==='Last XI'?'Based on previous starters':c.xi==='Confirmed'?'Confirmed starters':'Reported starters · unconfirmed';
  return '<section class="goal-team"><h4>'+e(team.name)+'</h4><p>'+label+' · '+c.shape+
   (c.shapeFromReport?' reported':' from last lineup')+'</p>'+
   shapeDiagram(c.shape)+'<p>First five minutes across '+c.n+' games · '+c.shots+' shots, '+c.box+' from inside the box, '+c.corners+
   ' corners and '+c.allowed+' shots allowed.</p><p>'+c.shape+' used in '+c.shapeMatches+' of those games. '+c.matched+
   ' of '+c.names.length+' players matched to previous starts.</p>'+
   (names.length?'<p class="source-line">'+e(names.join(' · '))+(names.length<c.names.length?' · Some names unavailable':'')+'</p>':'')+
   '<p class="source-line">'+source+report+' · Checked '+e(ph(c.seen))+' PHT</p></section>';
 });
 return '<section class="pressure-test">'+(compact?'':'<h3>Lineups and opening pressure</h3>'+
  '<p><strong>'+pct(1-version.yes,1)+' no goal</strong> · '+pct(version.yes,1)+' early goal</p>'+
  '<p class="source-line">Experimental · '+movement+' the team estimate. '+(version.clubs.every(c=>c.xi==='Confirmed')?
   'Both starting lineups confirmed.':'Unconfirmed starters may change.')+'</p>')+
  '<details class="match-disclosure"><summary>Players, formations and shots</summary>'+
  '<p>We use early shots and corners as signs of attacking intent. The formation describes the starting shape. It cannot tell us the coach’s pressing instructions.</p>'+
  '<div class="goal-team-grid">'+teams.join('')+'</div>'+
  '<p>No goal with shot and corner history '+pct(1-version.pace,1)+', with formation '+pct(1-version.tactics,1)+
  ', with player history '+pct(1-version.yes,1)+'.</p><p>We use starters’ early shooting records and shots allowed when they played together. A new player with no matching history gets no individual adjustment.</p>'+
  '<p class="source-line">In replay, announced starters did not reliably improve on the previous lineup or the competition average. The main forecast and fair odds stay separate. <a href="#accuracy">See the replay results</a>.</p></details></section>';
}
