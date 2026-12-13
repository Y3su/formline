import report from './data/pressure-validation.json' with {type:'json'};
import {number,pct,e,ph,sourceLink} from './views.mjs';

function lineupResults(table){
 const c=report.confirmed;
 if(!c.full.n)return '';
 const lines=[['Competition average','average'],['Team history','team'],['Pressure + previous XI','proxy'],['Pressure + announced XI','full']];
 const verdict=c.vsProxy.improves?'Announced starters improved on the previous XI.':'Announced starters showed no reliable gain over the previous XI.';
 const examples=Object.keys(c.bySource).map(name=>c.audit.find(x=>x.source===name&&x.url)).filter(Boolean);
 return '<h3>Do announced starters improve the forecast?</h3><p><strong>'+verdict+'</strong> '+
  c.full.n+' matches across '+c.vsProxy.weeks+' weeks. '+c.full.early+' had a goal before 05:00.</p>'+
  '<div class="lineup-scores">'+table('Starting lineups on the same matches',['Forecast','Brier score'],lines.map(([label,key])=>[label,number(c[key].brier,6)]))+'</div>'+
  '<p>Both pressure forecasts use the same formation, shots and corners. Only the starting players change. The lineup adjustment remains experimental.</p>'+
  '<details id="lineup-evidence"><summary>League results and lineup sources</summary>'+
  table('Announced starters by competition',['Competition','Games','Early goals','Average','Previous XI','Announced XI'],
   Object.entries(c.byLeague).map(([id,g])=>[report.leagues[id].name+(g.full.n<100?' · small sample':''),g.full.n,g.full.early,
    ...[g.average,g.proxy,g.full].map(v=>number(v.brier,6))]))+
  '<p>Lower is better. An interval crossing zero means either forecast could be better.</p>'+
  table('Announced XI minus each alternative',['Compared with','Brier change','95% interval'],
   [['Previous XI',c.vsProxy],['Team history',c.vsTeam],['Competition',c.vsAverage]].map(([name,t])=>[name,
    number(t.delta,6),t.low==null?'Too few weeks':number(t.low,6)+' to '+number(t.high,6)]))+
  '<p>We reviewed '+c.reviewed.UEFA+' official UEFA sheets and '+c.reviewed.Guardian+' Guardian live blogs. '+
  c.excludedBeforeReplay+' failed the source, fixture or timing checks. Another '+c.exclusions.length+' lacked enough usable history or player matches.</p>'+
  '<p>These are historical replays. We used the latest pregame document or article entry timestamp as the cutoff. Formline retrieved the archives later. A late warm-up change could still alter the XI.</p>'+
  examples.map(x=>'<p>'+sourceLink({name:x.source+' · '+x.home+' vs '+x.away,url:x.url})+
   '<br>Cutoff '+e(ph(x.at))+' PHT · Kickoff '+e(ph(x.start))+' PHT<br>Early goal chance '+pct(x.proxy,2)+' with previous starters, '+pct(x.full,2)+' with announced starters. '+(x.observed?'Early goal.':'No early goal.')+'</p>').join('')+
  '<p><a href="./data/lineup-archive.json">Starting players and source timestamps</a> · <a href="./data/pressure-validation.json">All predictions and results</a></p></details>';
}

export function pressureReport(table){
 const p=report.pooled,comparison=p.vsAverage,better=comparison.improves&&p.vsTeam.improves;
 const verdict=better?'In this replay the added inputs beat both benchmarks.':
  comparison.improves?'The model beat the competition average in this replay, but its advantage over the team model is uncertain.':
  'The extra inputs did not reliably beat the competition average. Formline keeps this estimate separate.';
 const variants={average:'Competition average',team:'Team history',pace:'+ Shots and corners',tactics:'+ Formation',full:'+ Players'};
 const columns=['Competition','Games','Average','Team','All inputs'];
 const rows=Object.values(report.leagues).filter(t=>t.full.n);
 const gap=Object.values(report.leagues).filter(t=>!t.full.n).map(t=>t.name);
 const changes=[['Early pressure',p.paceEffect],['Formation',p.shapeEffect],['Players',p.xiEffect],['All vs team',p.vsTeam],['All vs average',p.vsAverage]];
 return lineupResults(table)+'<h3>Lineups and opening pressure</h3><p>'+verdict+' '+p.full.n+' comparable games, '+p.full.early+' with an early goal.</p>'+
  table('Early goal tests',['Inputs','Brier score','Games'],Object.entries(variants).map(([k,v])=>[v,number(p[k].brier,5),p[k].n]))+
  '<p>Each step includes the inputs above it. We used the last known starting eleven and formation before each game. This broader replay overlaps with the lineup test above.</p>'+
  '<details><summary>League results, uncertainty and calibration</summary>'+
  table('Pressure tests by league',columns,rows.map(r=>[r.name+(r.full.n<100||r.full.early<10?' · small sample':''),r.full.n,
   number(r.average.brier,5),number(r.team.brier,5),number(r.full.brier,5)]))+
  '<p>Changes below zero favor the extra inputs. A 95% interval spanning zero is inconclusive.</p>'+
  table('Change in Brier score',['Inputs','Change','95% interval'],changes.map(([label,c])=>[label,number(c.delta,5),number(c.low,5)+' to '+number(c.high,5)]))+
  table('Early goal calibration',['Games','Predicted','Observed'],p.full.bins.map(b=>[b.n,pct(b.forecast,1),pct(b.observed,1)]))+
  '<p>Replayed 2026/27 results in date order, 90 minutes before kickoff. Six hours must pass before a result enters history. All five comparisons use the same games. These records were previously reviewed and are not an independent future test.</p>'+
  '<p>Whole-minute reports are excluded.'+(gap.length?' No eligible comparisons in '+gap.join(', ')+'.':'')+'</p>'+
  '<a href="./data/pressure-validation.json">Full test results</a></details>';
}
