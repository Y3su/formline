import {openingHistoryPanel} from './live/opening-history-panel.mjs';
import {openingForecast} from './live/opening-goal.mjs';
import {women} from './core/womens-soccer.mjs';
import {e,ph} from './views.mjs';
const pct=n=>Number.isFinite(n)?(100*n).toFixed(2)+'%':'—';
const loss=n=>Number.isFinite(n)?n.toFixed(6):'—';
const time=t=>t?e(ph(t))+' PHT':'Awaiting first check';
const row=(label,value)=>'<p><strong>'+e(label)+'</strong> · '+value+'</p>';
export function confidence(study,g){
 const x=study?.matches.find(x=>x.id===g.id);
 return x?'<small>Data · '+e(x.confidence)+'</small>':'';
}
let activeStudy;
function teamLink(g){
 return '<details class="match-disclosure" data-team-study="'+e(g.id)+'"><summary>Goals before 05:00 by team</summary><div></div></details>';
}
function studyHistory(node,previous=false){
 const id=node.dataset.teamStudy,d=activeStudy.divisions;
 const g=activeStudy.matches.find(x=>x.id===id)??d.games.find(x=>x.id===id);
 if(!g)return;
 const code=g.code??'eng.w.2',catalog=women[code]?.[1]?.split('-')[0];
 const event={sport:'soccer',providerId:g.teams?g.id.split(':')[1]??g.id:null,openingSeason:g.season,
  league:catalog?'ph-soccer-'+catalog:'feed-soccer-'+code,leagueLabel:g.name??'WSL 2',
  providerFeed:'soccer/'+code,start:g.start,wslReports:g.code?undefined:d.reports,
  home:{id:g.teams?.[0],name:g.home},away:{id:g.teams?.[1],name:g.away}};
 const f=g.code?openingForecast(event,g.at):{kind:'minute',average:d.yes,yes:d.yes,sample:d.n};
 node.querySelector('div').innerHTML=openingHistoryPanel(event,previous,g.at??d.checked,f).replaceAll('data-action="goal-season"','data-study-season').replace(/ id="early-[^"]+"/g,'');
}
if(typeof document!=='undefined'){
 document.addEventListener('toggle',({target})=>{
  if(target.open&&target.matches('[data-team-study]'))studyHistory(target);
 },true);
 document.addEventListener('click',({target})=>{
  const button=target.closest('[data-study-season]');
  if(button)studyHistory(button.closest('[data-team-study]'),button.dataset.id==='previous');
 });
}
export function trialView(study,results=false){
 if(!study)return '<p class="pk-caption">Women’s study unavailable. Refresh to retry.</p>';
 activeStudy=study;
 const {divisions:d,matches,leagues,replay}=study;
 const warning=leagues.filter(x=>x.failed||!x.at||Date.now()-Date.parse(x.at)>1800000);
 const second='<h3>WSL 2 · minute-based estimate</h3><p>'+pct(d.yes==null?null:1-d.yes)+' no goal in minutes 1–5 · '+d.no+' of '+d.n+' reconciled results. Competition average only. Team history uses the subset with verified scoring sides. Exact seconds and Philippine market unverified.</p>'+
 d.games.map(g=>row(g.home+' vs '+g.away,'<a href="https://www.fotmob.com/match/'+encodeURIComponent(g.id)+'">'+time(g.start)+'</a> · '+pct(d.yes==null?null:1-d.yes))+teamLink(g)).join('')+
 '<p>'+d.graded+' graded · Brier '+loss(d.brier)+' · FotMob · last saved '+time(d.checked)+(d.failed?' · latest check failed '+time(d.attempt):'')+(d.backlog?' · pending results '+d.backlog:'')+'</p>'+
 '<h3>Germany · 2. Frauen-Bundesliga</h3><p>Audit only · '+d.germany.n+' reports reconciled. DFB checks use whole minutes. '+time(d.germany.checked)+(d.germany.failed?' · latest attempt failed '+time(d.germany.attempt):'')+'</p>';
 const live=matches.map(x=>'<details class="pk-analysis"><summary>'+e(x.home+' vs '+x.away)+' · '+e(x.confidence)+'</summary><p>'+e(x.name)+' · '+time(x.start)+'</p>'+
 row('Early goal risk',e(x.level)+(x.risk!=null?' · '+pct(x.risk)+' before 05:00':''))+
 row('No goal',pct(1-x.current)+' current · '+pct(x.risk==null?null:1-x.risk)+' experimental')+
 (x.selected!=='current'?row('Study choice',e(x.selected)+' · '+pct(1-x.studyValue)+' no goal'):'')+
 (x.clubs??[]).map((c,i)=>row(i?x.away:x.home,e(c.shape)+' last formation · '+c.shots+' opening shots, '+c.allowed+' allowed in '+c.matches+' matches · '+c.matched+'/11 starters linked')).join('')+
 '<p>'+e(x.flags.join(' · ')||'No individual risk flag')+' · Saved '+time(x.at)+'</p>'+teamLink(x)+'</details>').join('');
 const comparison=results?'<h3>Live comparisons by league</h3><p>Each league needs 200 graded lineup comparisons on 30 or more PHT dates. Lower Brier is better. Selection applies only to this study.</p>'+
 leagues.map(l=>'<details class="pk-analysis"><summary>'+e(l.name)+' · '+l.n+'/200 graded</summary><p>'+l.archived+' games with both lineups archived · '+l.days+' dates · '+(l.ready?'Review '+e(l.selected):'Current model retained')+'</p>'+
 row('Brier',Object.entries(l.scores).map(([k,v])=>e(k)+' '+loss(v)).join(' · ')||'Awaiting comparable final results')+
 '<p>Last successful check '+time(l.at)+(l.failed?' · failed attempt '+time(l.attempt):'')+'</p></details>').join('')+
 '<h3>Historical replay · separate from live results</h3><p>'+replay.all.n+' eligible games · team Brier '+loss(replay.all.team)+' · pressure and formation '+loss(replay.all.tactics)+'. In '+replay.confirmed.n+' WSL games with pregame reports, previous XI '+loss(replay.confirmed.previous)+' vs announced XI '+loss(replay.confirmed.confirmedXI)+'. Small sample.</p>':'';
 return '<details class="pk-analysis" data-women-study><summary>Women’s five-minute study · '+matches.length+' upcoming · WSL 2 ('+d.games.length+')</summary>'+
 '<p>Research only · excluded from Top 10. Risk compares with the competition average. Elevated or lower means at least one percentage point apart. Formation comes from prior games.</p>'+
 (warning.length?'<p>Delayed coverage · '+warning.map(x=>e(x.name)).join(', ')+'</p>':'')+comparison+second+'<h3>Exact clock · experimental previews</h3>'+live+'</details>';
}
