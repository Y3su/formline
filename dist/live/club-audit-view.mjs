import {e,ph,sourceLink,pct} from '../views.mjs';
import {createEngine} from '../core/engine.mjs';
import {currentReports} from './pregame.mjs';
const time=t=>t?e(ph(t))+' PHT':'Unavailable';
try{
  const response=await fetch('./data/club-source-audit.json');
  if(!response.ok)throw Error('Audit unavailable');
  const data=await response.json();
  const rows=data.clubs??data.checks??data;
  document.querySelector('#club-audit').innerHTML='<p>Audit checked '+time(data.checkedAt)+'</p>'+
    '<p>'+rows.length+' clubs audited · '+rows.filter(c=>c.identityVerified).length+' club identities verified · '+
    rows.filter(c=>c.newsReadable&&c.identityVerified).length+' readable verified news sources. Access and content gaps are listed below.</p>'+
    ['EPL','ph-soccer-3007689'].map(league=>{
      const clubs=rows.filter(c=>c.league===league);
      return '<section class="card card-pad"><h2>'+(league==='EPL'?'Premier League':'Primeira Liga')+' · '+clubs.length+' clubs</h2><ul class="club-source-list">'+clubs.map(c=>
        '<li><h3>'+e(c.name)+'</h3><p>'+sourceLink({name:'Club website',url:c.url})+' · '+
        sourceLink({name:'News source',url:c.newsUrl})+'</p><p>'+e(c.coverage??c.status??c.news?.status??'See audit record')+
        ' · '+time(c.checkedAt??data.checkedAt)+'</p><p>'+e(c.gap??c.reason??c.news?.error??'')+'</p><details><summary>Verification and audit evidence</summary><pre>'+e(JSON.stringify(c,null,2))+'</pre></details></li>').join('')+'</ul></section>';
    }).join('')+'<p><a href="./data/club-source-audit.json" download>Download the source audit</a></p>';
}catch{document.querySelector('#club-audit').textContent='The saved audit could not load. Refresh to retry.';}

try{
  const r=await fetch('./data/club-replays.json');
  if(!r.ok)throw Error('Replays unavailable');
  const data=await r.json();
  document.querySelector('#club-replays').textContent='Loading dated replay cases…';
  const cases=data.cases??data.replays??data;
  document.querySelector('#club-replays').innerHTML=cases.map(c=>{
    const event=c.event,report=c.report;
    const update={id:event.id+':club-replay',eventId:event.id,type:'availability',player:report.player,side:report.side,
      status:report.status,confirmed:report.confirmed,gameSpecific:true,clubReport:true,authority:'team',
      at:report.publishedAt,observedAt:report.publishedAt,sourceUpdatedAt:report.publishedAt,source:{name:report.clubName+' official report',url:report.url}};
    const beforeAt=new Date(Date.parse(report.publishedAt)-1).toISOString(),afterAt=report.publishedAt;
    const reports=c.reports??[update];
    const engine=createEngine({events:[event,...(c.history??[])],updates:reports,leagues:c.leagues});
    const before=engine.forecast(event,beforeAt),after=engine.forecast(event,afterAt);
    const score=f=>Math.round(f.expected.home)+'–'+Math.round(f.expected.away);
    return '<section class="card card-pad"><h3>'+e(event.home.name)+' vs '+e(event.away.name)+'</h3><p>Kickoff '+time(event.start)+
      '<br>Club report '+time(report.publishedAt)+'<br>'+e(report.player)+' · '+e(report.status)+'</p><p>'+sourceLink(update.source)+
      '</p><p>Reconstructed forecasts · home–away<br>Before report '+score(before)+' · Home '+pct(before.probability.home,1)+
      '<br>After report '+score(after)+' · Home '+pct(after.probability.home,1)+' · Draw '+pct(after.probability.draw,1)+
      ' · Away '+pct(after.probability.away,1)+'</p>'+
      (event.result?'<p>Actual regulation result '+event.result.home+'–'+event.result.away+'</p>':'')+
      '<p>'+e(c.disclosure??c.note??c.description??'Publication timestamps reconstruct the source sequence. First live observation is unknown.')+'</p></section>';
  }).join('');
}catch{document.querySelector('#club-replays').textContent='Replay evidence is unavailable.';}
