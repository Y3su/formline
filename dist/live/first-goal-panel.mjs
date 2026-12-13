import {e,pct,number} from '../views.mjs';
import {settings} from '../core/first-goal.mjs';

export const limitedHistory='A team estimate needs at least '+settings.minClub+' verified matches for each club in this competition and phase. Showing the competition average.';

export function pairEvidence(event,forecast){
 const p=forecast.pair;
 const delta=100*(p.average-p.yes);
 const comparison=Math.abs(delta)<0.05?'Within 0.05 points of':number(Math.abs(delta),1)+
   ' percentage points '+(delta>0?'above':'below');
 const names=[event.home.name,event.away.name].map(name=>e(name));
 const [home,away]=p.clubs;
 const notes=p.clubs.map((c,i)=>{
  const opp=p.clubs[1-i];
  return '<p>'+
    names[i]+' scored first in '+c.scoredFirst+'/'+c.n+' games. '+names[1-i]+
    ' conceded first in '+opp.concededFirst+'/'+opp.n+'.</p>';
 });
 const previous=home.previous+away.previous;
 return '<p><strong>No goal</strong> · '+comparison+' the competition rate of '+pct(1-p.average,1)+'.</p>'+
  '<p class="source-line"><strong>First goal in the window</strong><br>'+names[0]+' '+pct(p.homeFirst,1)+' · '+names[1]+' '+pct(p.awayFirst,1)+'</p>'+
  '<details class="match-disclosure"><summary>How both teams affect the estimate</summary>'+
  notes.join('')+'<p>These are opening goals inside the window. Recent matches count more. Home and away roles matter unless the venue is neutral. A previous meeting counts once.'+
  (previous?' Includes previous-season matches for '+names[0]+' ('+home.previous+') and '+names[1]+' ('+away.previous+').':'')+
  (p.clubs.some(c=>!Number.isInteger(c.scoredFirst)||!Number.isInteger(c.concededFirst))?' Goals tied on the reported clock split first-goal credit.':'')+'</p>'+
  '<p>Early goals are rare, so the competition rate limits swings from small samples. The team model has yet to beat that rate reliably. <a href="#accuracy">Compare results</a>.</p></details>';
}
