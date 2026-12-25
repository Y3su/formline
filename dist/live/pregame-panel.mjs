import {impact,lineupState} from './lineup-impact.mjs';
import { mainMarket, marketModel, selectionLabel } from '../core/markets.mjs';
import { STATUS, STAT_LABELS } from '../core/profiles.mjs';
import { e, ph, pct, sourceLink } from '../views.mjs';
import { favorite } from './pregame.mjs';
import { createEngine } from '../core/engine.mjs';

export function availabilityEvidence(updates,checks=[]) {
  const reports=updates.filter(u=>u.type==='availability'&&u.evidence?.some(r=>r.status!==u.status));
  return (reports.length?'<details id="availability-evidence"><summary>Compare player news sources</summary>'+reports.map(u=>
    '<h4>'+e(u.player)+' · '+e(u.note??labelStatus(u))+'</h4><p>Forecast uses '+sourceLink(u.source)+'.</p>'+
    '<div class="availability-table" tabindex="0" role="region" aria-label="'+e(u.player)+' source comparison"><table><thead><tr><th scope="col">Source</th><th scope="col">Status</th><th scope="col">Report time PHT</th></tr></thead><tbody>'+
    u.evidence.map(r=>'<tr><th scope="row">'+sourceLink(r.source)+'</th><td>'+e(STATUS[r.status]??r.status)+'</td><td>'+time(r.sourceUpdatedAt)+'</td></tr>').join('')+'</tbody></table></div>').join('')+'</details>':'')+
    (checks.length?'<details id="availability-checks"><summary>NBA source checks</summary><ul>'+checks.map(c=>'<li>'+sourceLink(c)+' · '+(c.ok?'Checked · '+c.reports+' game-specific reports':'Check failed')+' · '+time(c.checkedAt)+'</li>').join('')+'</ul></details>':'');
}

function availabilityScenarios(data,latest) {
  if(!data||data.event.league!=='NBA'||!latest)return '';
  const model=createEngine({events:[data.event,...data.history],updates:latest.liveData.updates});
  return model.scenarios(data.event,latest.at).map(s=>'<details class="scenario"><summary>'+e(s.status.player)+' · if he plays or sits</summary>'+
    '<div class="availability-table" tabindex="0" role="region" aria-label="Availability scenarios"><table><thead><tr><th scope="col">Assumption</th><th scope="col">Score home–away</th><th scope="col">'+e(data.event.home.abbr)+' win</th><th scope="col">'+e(data.event.away.abbr)+' win</th></tr></thead><tbody>'+
    [['If he plays',s.plays],['If he sits',s.sits]].map(([label,f])=>'<tr><th scope="row">'+label+'</th><td>'+Math.round(f.expected.home)+'–'+Math.round(f.expected.away)+'</td><td>'+pct(f.probability.home,1)+'</td><td>'+pct(f.probability.away,1)+'</td></tr>').join('')+'</tbody></table></div></details>').join('');
}

const time = at => at ? e(ph(at))+' PHT' : 'Unpublished';
const labelStatus = row => row ? STATUS[row.status] ?? row.status : 'Unreported';
const status = row => row?.confirmed ? 'Confirmed' : row ? 'Projected' : 'Unconfirmed';
function officialClubs(checks){
  if(!checks?.length)return '';
  const label={reports:'Match-specific report found','no-update':'No match-specific player update found',
    failed:'Check failed',partial:'Some club pages could not be checked',unverified:'Official source unverified',
    'roster-gap':'Player matching unavailable'};
  return '<details id="pregame-clubs"><summary>Official club website checks</summary><ul>'+checks.map(c=>
    '<li><strong>'+e(c.name)+'</strong> · '+e(label[c.status]??c.status)+
    '<br>Last successful check '+time(c.lastSuccessAt)+'<br>Latest attempt '+time(c.attemptedAt)+
    '<br>'+sourceLink({name:'Club source',url:c.url})+(c.reason?'<p>'+e(c.reason)+'</p>':'')+'</li>').join('')+
    '</ul><p><a href="./club-coverage.html">View all pilot clubs and source gaps</a></p></details>';
}
function description(event,{row,old}) {
  if(row.type==='opening-lineup')return 'No goal before 05:00 · lineup estimate '+pct(row.before,2)+' → '+pct(row.after,2);
  if(row.type==='forecast')return 'The latest matchup inputs changed the forecast';
  if(row.type==='lineup')return event[row.side].name+' lineup · '+status(old)+' → '+status(row);
  return row.player+' · '+labelStatus(old)+' → '+labelStatus(row);
}

export function comparison(event,before,after) {
  const a=before.forecast,b=after.forecast,market=mainMarket(event);
  const fair=forecast=>marketModel(event,forecast,market)?.prices??[];
  const pricesA=fair(a),pricesB=fair(b);
  const score=f=>{
    const projected=event.sport==='soccer'?f.scores?.[0]??f.expected:f.expected;
    return Math.round(projected.home)+'–'+Math.round(projected.away);
  };
  const name=key=>key?selectionLabel(event,key):'Even matchup';
  const odds=(prices,key)=>prices.find(p=>p.name===key)?.fair?.toFixed(2)??'—';
  const row=(name,x,y)=>'<tr><th scope="row">'+e(name)+'</th><td>'+e(x)+'</td><td>'+e(y)+'</td></tr>';
  const outcomes=Object.keys(b.probability);
  const changes=['home','away'].flatMap(side=>(b.players?.[side]??[]).flatMap(player=>{
    const previous=a.players?.[side]?.find(p=>p.id===player.id);
    return Object.entries(player.stats??{}).flatMap(([stat,entry])=>{
      const old=previous?.stats?.[stat]?.mean;
      return Number.isFinite(old)&&Number.isFinite(entry.mean)&&Math.abs(old-entry.mean)>=0.1?
        [{name:player.name+' · '+(STAT_LABELS[stat]??stat),old,value:entry.mean}]:[];
    });
  })).sort((x,y)=>Math.abs(y.value-y.old)-Math.abs(x.value-x.old)).slice(0,4);
  return '<p class="muted">Before '+time(before.at)+'<br>After '+time(after.at)+'</p>'+
    '<table class="pregame-comparison"><thead><tr><th scope="col">Forecast</th><th scope="col">Before</th><th scope="col">After</th></tr></thead><tbody>'+
    (Number.isFinite(a.openingGoal?.yes)&&Number.isFinite(b.openingGoal?.yes)?
      row('No goal before 05:00',pct(1-a.openingGoal.yes,2),pct(1-b.openingGoal.yes,2))+
      row('No goal fair odds', (1/(1-a.openingGoal.yes)).toFixed(2),(1/(1-b.openingGoal.yes)).toFixed(2)):'')+
    (a.openingGoal?.pressure&&b.openingGoal?.pressure?
      row('No goal before 05:00 · lineup estimate',pct(1-a.openingGoal.pressure.yes,2),pct(1-b.openingGoal.pressure.yes,2)):'')+
    row('Favored outcome',name(favorite(a)),name(favorite(b)))+
    row((event.sport==='tennis'?'Projected sets':'Projected score')+' · home–away',score(a),score(b))+
    outcomes.map(k=>row(name(k)+' chance',pct(a.probability[k],1),pct(b.probability[k],1))).join('')+
    outcomes.map(k=>row(name(k)+' fair odds',odds(pricesA,k),odds(pricesB,k))).join('')+
    changes.map(p=>row(p.name,p.old.toFixed(1),p.value.toFixed(1))).join('')+'</tbody></table>';
}

function lineupSources(event,detail){
 if(event.sport!=='soccer')return '';
 const trial=detail?.lineupEvidence,watch=detail?.lineupWatch;
 const labels={pending:'No current XI published',failed:'Check failed',predicted:'Projected XI',reported:'Reported XI',confirmed:'Confirmed XI'};
 const feed=watch?.report?.source??watch?.source;
 const status=watch?.status==='scheduled'?'Checks begin 90 minutes before kickoff':watch?.report?(watch.report.confirmed||watch.report.official?'Confirmed XI':'Reported XI'):watch?.status==='failed'?'Check failed':watch?.status==='summary'?'Match summary':'Awaiting lineup';
 const main=feed?'<p>Match monitor &middot; '+sourceLink(feed)+' &middot; '+status+(watch.checkedAt?' &middot; '+time(watch.checkedAt):'')+'</p>':'';
 if(!main&&!trial)return '';
 const items=(trial?.rows??[]).map(x=>'<li>'+sourceLink(x)+' &middot; '+e(labels[x.status]??'Status unknown')+(x.name==='NinjaScore'?' (last XI adjusted for known absences)':'')+(x.status==='predicted'&&x.url===trial.original?' (first saved preview)':'')+'<br>'+time(x.at)+'</li>').join('');
 return '<div class="lineup-references"><strong>Lineup sources</strong>'+main+
  (trial?'<p>Lineup trial &middot; Separate from the published forecast and Top 10.</p>'+
  (trial.conflict?'<p>Conflicting reports. Confirmation withheld.</p>':'')+
  (items?'<ul>'+items+'</ul>':'')+
  (trial.unavailable?'<p>Trial sources unavailable.</p>':trial.checked?'<p>Last trial check '+time(trial.checked)+(trial.failed?' &middot; Check incomplete. Earlier reports retained.':!items?' &middot; No verified lineup yet.':'')+'</p>':''):'')+'</div>';
}
export function pregamePanel(event,revisions,detail,attempt,{replay=false,compact=false}={}) {
  const latest=revisions.at(-1);
  const updates=latest?.liveData?.updates??detail?.updates??[];
  const historical=Date.parse(event.start)<=Date.now();
  const windows=revisions.slice(1).map((after,i)=>({before:revisions[i],after})).reverse();
  const recent=windows.find(w=>w.after.changes?.some(change=>change.keyChange));
  const banner=(replay||!historical)&&recent?(()=>{
    const important=recent.after.changes.filter(c=>c.keyChange);
    const title=important.map(c=>description(event,c)).join(' · ');
    return '<section class="pregame-banner" data-pregame-key="'+e(recent.after.key)+'">'+
      '<p class="pregame-title">'+(replay?'Replay · pregame update':'Pregame update')+'</p><p data-pregame-message>'+e(title)+'</p>'+
      [...new Map(important.map(c=>[c.row.source?.url,c.row.source])).values()].map(s=>'<p>'+sourceLink(s)+'</p>').join('')+
      '<details id="pregame-comparison"><summary>View updated forecast</summary>'+comparison(event,recent.before,recent.after)+'</details></section>';
  })():'';
  if(replay)return banner;
  const failed=attempt??detail?.failedAt;
  const lineup=['home','away'].map(side=>updates.find(u=>u.type==='lineup'&&u.side===side));
  const state=lineupState(detail??latest?.liveData);
  const label=event.sport==='soccer'?(state.conflict?'Lineup reports conflict':state.confirmed?'Starting lineups confirmed':state.preview||lineup.some(Boolean)?'Lineup unconfirmed · projected starters available':'Lineup unconfirmed'):event.sport==='tennis'?'Fitness coverage unconfirmed':(lineup.every(x=>x?.confirmed)||detail?.lineupWatch?.report?.official)?'Starting lineups confirmed':
    lineup.some(Boolean)?'Lineup unconfirmed · projected starters available':'Lineup unconfirmed';
  const last=detail?.fallback?'Saved check '+time(detail.checkedAt):detail?'Last successful check '+time(detail.checkedAt):'Awaiting online check';
  const history=windows.flatMap(x=>(x.after.changes??[]).map(change=>({change,at:x.after.at}))).slice(0,16);
  const sources=(history.length||updates.length)?'<details id="pregame-reports"><summary>Player reports and update history</summary><ul>'+
    history.map(({change,at})=>'<li>'+e(description(event,change))+' · '+time(at)+'<br>'+sourceLink(change.row.source)+'</li>').join('')+
    updates.filter(u=>u.type!=='weather').map(u=>'<li>'+e(u.type==='lineup'?event[u.side].name+' lineup · '+status(u):u.player+' · '+labelStatus(u))+
      '<br>Source update '+time(u.sourceUpdatedAt)+' · First seen '+time(u.observedAt??u.at)+'<br>'+sourceLink(u.source)+'</li>').join('')+
    '</ul></details>':'';
  const gaps=(detail?.gaps??[]).map(gap=>'<li>'+e(gap)+'</li>').join('');
  const archive=event.providerId&&!compact&&detail&&!detail.fallback?'<p><a href="./api/pregame-archive/'+e(event.league)+'/'+e(event.providerId)+'" download="'+e(event.id)+'-observations.json">Download shared pregame observations</a></p>':'';
  return (compact?impact(event,detail,revisions,comparison):'')+banner+'<section class="pregame-status'+(compact?' compact':'')+'" aria-label="Pregame data freshness">'+
    '<p><strong>'+e(label)+'</strong><br>'+last+
    (failed?'<br>Latest attempt failed '+time(failed):'')+'</p>'+
    (detail?.summaryAt?'<p class="source-line">Using saved match data from '+time(detail.summaryAt)+'. Lineup checks run separately.</p>':'')+
    lineupSources(event,detail)+
    officialClubs(detail?.clubChecks??latest?.liveData?.clubChecks)+
    availabilityEvidence(updates,detail?.availabilityChecks)+availabilityScenarios(latest?.liveData,latest)+
    (!historical?'<button type="button" class="button small" '+(compact?'data-cpregame-check':'data-action="pregame-check"')+'>'+
      (failed?'Retry check':'Check now')+'</button>':'<p>Pregame forecast saved</p>')+sources+
    (gaps||archive?'<details id="pregame-coverage"><summary>Source coverage</summary>'+(gaps?'<ul>'+gaps+'</ul>':'')+archive+'</details>':'')+'</section>';
}

const announced=new Set();
export function announcePregame(container,liveRegion) {
  const banner=container.querySelector('[data-pregame-key]');
  if (!banner || banner.querySelector('.pregame-title').textContent.startsWith('Replay')) return;
  const key=banner.dataset.pregameKey;
  if (announced.has(key)) return;
  announced.add(key);
  liveRegion.textContent=banner.querySelector('[data-pregame-message]').textContent+'. Updated forecast available.';
}
