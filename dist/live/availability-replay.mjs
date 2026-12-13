import {createEngine} from '../core/engine.mjs';
import {currentReports} from './pregame.mjs';
import {availabilityEvidence} from './pregame-panel.mjs';
import {e,ph,pct,sourceLink} from '../views.mjs';
const target=document.querySelector('#availability-replay');
try {
  const response=await fetch('./data/availability-replay.json');
  if(!response.ok)throw Error('Capture unavailable');
  const data=await response.json(),event=data.event;
  const resolved=currentReports([],data.updates,Date.parse(data.checkedAt));
  const selected=resolved.find(u=>u.player==='Tyrese Haliburton');
  const single=data.updates.filter(u=>u.source.name==='ESPN matchup report');
  const forecast=updates=>createEngine({events:[event,...data.history],updates}).forecast(event,data.checkedAt);
  const a=forecast(single),b=forecast(resolved);
  target.innerHTML='<p>'+e(event.away.name)+' at '+e(event.home.name)+' · '+e(ph(event.start))+' PHT</p><p>'+e(data.description)+'</p>'+
    '<p>Captured '+e(ph(data.checkedAt))+' PHT</p><h2>'+e(selected?.note??'Availability unresolved')+'</h2>'+
    '<p>Forecast uses '+sourceLink(selected?.source)+'.</p><div class="availability-table" tabindex="0" role="region" aria-label="Saved source comparison"><table><thead><tr><th scope="col">Input</th><th scope="col">Score home–away</th><th scope="col">Home win</th><th scope="col">Away win</th></tr></thead><tbody>'+
    [['ESPN availability alone',a],['Reconciled sources',b]].map(([label,f])=>'<tr><th scope="row">'+label+'</th><td>'+Math.round(f.expected.home)+'–'+Math.round(f.expected.away)+'</td><td>'+pct(f.probability.home,1)+'</td><td>'+pct(f.probability.away,1)+'</td></tr>').join('')+'</tbody></table></div>'+
    availabilityEvidence(resolved.filter(u=>u.player==='Tyrese Haliburton'),data.availabilityChecks)+
    '<h2>Reconstructed source timeline</h2><ul>'+data.updates.filter(u=>u.player==='Tyrese Haliburton').sort((x,y)=>Date.parse(x.sourceUpdatedAt)-Date.parse(y.sourceUpdatedAt)).map(u=>'<li>'+e(ph(u.sourceUpdatedAt))+' PHT · '+e(u.status)+' · '+sourceLink(u.source)+'</li>').join('')+'</ul>'+
    '<p><a href="./?league=NBA&game=401910068#forecasts">Open the matchup</a></p>';
  target.querySelector('#availability-evidence')?.setAttribute('open','');
} catch {target.textContent='The saved comparison could not load. Refresh to retry.';}
