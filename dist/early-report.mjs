import {pressureReport} from './pressure-report.mjs';
import paired from './data/first-goal-validation.json' with {type:'json'};
import minuteAudit from './data/minute-validation.json' with {type:'json'};
import {resultFeeds} from './catalog/lower-results.mjs';
import audit from './data/early-validation.json' with {type:'json'};
import {e,number,ph,pct} from './views.mjs';
const interval=test=>test.low==null?'Too few weeks':number(test.low,5)+' to '+number(test.high,5);
export function earlyReport(table){
  const rows=Object.entries(audit.leagues);
  const comparisons=rows.map(([,r])=>[r.name,r.team.n+' / '+r.scheduled,r.team.early,number(r.average.brier,5),number(r.team.brier,5),
    r.selected==='average'?'Average':r.selected==='adjusted'?'Adjusted':'Matchup']);
  const groups=Object.entries(audit.groups).map(([key,g])=>['Tier '+key,g.n,number(g.ordinary.brier,5),number(g.adjusted.brier,5),interval(g.vsOrdinary)]);
  const columns=['Sample','Games','League','Old team','New team','95% change vs league'];
  const score=(name,t)=>[name,t.team.n,number(t.average.brier,5),number(t.original.brier,5),number(t.team.brier,5),interval(t.vsAverage)];
  return pressureReport(table)+'<h3>Team matchup · Experimental</h3>'+
   '<p>For each team, we combine its early opening goals with the other team’s early concessions. At least four verified matches per club and 100 competition results are needed. A small sample keeps the prediction closer to the league rate.</p>'+
   table('Five-minute Brier scores',columns,[score('Exact clock',paired.groups.seconds),score('Reported 1′–5′',paired.groups.minutes)])+
   '<p>The new team model has lower error than the earlier team model in this replay. Neither sample shows a reliable improvement over the league rate. An interval crossing zero means the difference is uncertain.</p>'+
   '<details><summary>2026/27 results by competition</summary>'+
    table('League comparisons',columns,Object.values(paired.leagues).map(t=>score(t.name+' · '+t.timing,t)))+
    '<p>We replayed existing archives 90 minutes before kickoff. Results enter history after six hours. Each row compares all three predictions on the same matches. These historical tests reuse previously reviewed games. They do not establish future performance.</p>'+
    '<p><a href="./data/first-goal-validation.json">Calibration, uncertainty and fifth-minute sensitivity</a></p></details>'+
    '<details><summary>Previous team model and division tests</summary><h3>Each attack against the opposing defense</h3>'+
    '<p>Both forecasts use the same pregame information cutoff. Paired games have verified timing and enough history for both sides. The total includes games without that evidence.</p>'+
    table('Matchup tests',['Competition','Paired / total','Early goals','Average Brier','Matchup Brier','Use'],comparisons)+
    '<details><summary>Five-minute estimates from whole-minute reports</summary>'+
    '<p>FotMob · Results replayed in date order with a six-hour delay and a 90-minute pregame cutoff. These checks use archived results, not saved live predictions. The first 100 games provide history. Each team needs four prior results. Small samples use the competition average.</p>'+
    table('Reported minutes 1–5',['League','Usable / total','Paired','Average Brier','Matchup Brier','Use'],Object.entries(minuteAudit.leagues).map(([id,r])=>
      [resultFeeds[id].name,r.verified+' / '+r.total,r.reported.team.n,number(r.reported.average.brier,5),number(r.reported.team.brier,5),'Average']))+
    '<p>A reported 5′ does not establish the exact second. <a href="./data/minute-validation.json">Tests with and without 5′, calibration and uncertainty</a> · <a href="./data/minute-archive.json">Match history</a></p></details>'+
    '<details><summary>Sample sizes, dates and calibration</summary>'+
    rows.map(([,r])=>{
      const c=r.teamVsAverage;
      const bins=['average','team'].flatMap(k=>r[k].bins.map(b=>[k==='team'?'Matchup':'Average',b.n,pct(b.forecast,1),pct(b.observed,1)]));
      return '<h4>'+e(r.name)+'</h4><p>'+e(r.from)+' UTC through '+e(ph(r.through))+' PHT. '+r.verified+' of '+r.total+
        ' archived matches verified. '+c.weeks+' test weeks. '+(c.n<100||c.early<10||c.weeks<12?'Small sample. ':'')+
        '95% interval for the change in Brier score · '+interval(c)+'.</p>'+
        (bins.length?table(r.name+' calibration',['Model','Games','Predicted','Scored early'],bins):'');
    }).join('')+'</details>'+
    '<details><summary>Earlier matches in the existing leagues</summary><p>These matches from July 1 to December 9, 2026 were already available in earlier work. They cannot qualify a model for release.</p>'+
    table('Earlier 2026/27 replays',['League','Games','Average','Matchup'],rows.filter(([,r])=>r.diagnostic).map(([,r])=>[r.name,r.diagnostic.team.n,number(r.diagnostic.average.brier,5),number(r.diagnostic.team.brier,5)]))+'</details>'+
    '<details><summary>Promotion and relegation checks</summary><p>Each move gets a separate test. The interval compares adjusted history with the usual prediction, including its fallback. Negative changes favor the adjustment.</p>'+
    table('Division changes',['Move','Games','Usual','Adjusted','95% interval'],groups)+
    table('Local checks',['Competition','Move','Games','Usual','Adjusted','95% interval'],rows.flatMap(([,r])=>Object.entries(r.groups).map(([k,g])=>[r.name,k,g.n,number(g.ordinary.brier,5),number(g.adjusted.brier,5),interval(g.vsOrdinary)])))+
    '</details><p><a href="./data/early-validation.json">Full matchup test data</a> · <a href="./data/division-clocks.json">Match sources and goal times</a></p></details>';
}
