import { compare,mainMarket,marketModel,marketTitle,RULE_LABELS,selectionLabel } from '../core/markets.mjs';
import { quoteKey } from '../core/import.mjs';
import { e,ph,pct,small,sourceLink,winner } from '../views.mjs';
import { matchPhFixture } from './ph-board.mjs';

const time=at=>at?e(ph(at))+' PHT':'Unpublished';
const decimal=v=>Number.isFinite(v)?String(v):'—';
export const quoteState=(q,now=Date.now())=>q.status==='suspended'?'Suspended':
  now-Date.parse(q.sourceUpdatedAt??q.observedAt??q.at)>15*60000?'Stale':'Observed';
export const manualName=q=>q.source?.name?.startsWith('The Odds API') && /1xbet/i.test(q.bookmaker)?'1xBet EU · The Odds API':
  'Entered price · '+(/1x\s*bet/i.test(q.bookmaker)?'1xBet (region unverified)':q.bookmaker);

export function pricePanel(event,forecast,board,entered,selection,expanded=false,attempt=null,verifiedFixture=null) {
  const fixture=verifiedFixture??matchPhFixture(event,board);
  const quotes=(fixture?.quotes??[]).map(q=>({...q,verified:true}));
  const other=entered.filter(q=>!['tennis_one_set','tennis_retire_refund','tennis_determined'].includes(q.rule))
    .map(q=>({...q,bookmaker:manualName(q),verified:false}));
  const all=[...quotes,...other].map(q=>({...q,id:quoteKey(q)}));
  const q=all.find(q=>q.id===selection)??quotes[0]??null;
  const market=q??mainMarket(event);
  const diagram=marketModel(event,forecast,market);
  const comp=q?compare(event,forecast,q):null;
  const priceStatus=q?quoteState(q):'Unavailable';
  const title=q&&!q.verified?q.bookmaker:'1xBet Philippines';
  const link=fixture?.sourceUrl??board?.sourceUrl??'https://1xbet-ph-mobi.com/en/line';
  const check=board?.failedAt??attempt??board?.checkedAt;
  const status=q?priceStatus+(q.verified?' price':' · entered'): (fixture?.status==='suspended'?'Suspended':'PH price unavailable');
  const opts=all.map(o=>'<option value="'+e(o.id)+'"'+(q && o.id===quoteKey(q)?' selected':'')+'>'+e((o.verified?'Philippines':o.bookmaker)+' · '+marketTitle(event,o)+' · '+ph(o.at))+'</option>');
  const showChooser=all.length>1 || other.length;
  const modelRows=diagram?.prices??[];
  const rows=modelRows.map(r=>{
    const paired=comp?.rows.find(x=>x.name===r.name);
    return '<tr><th scope="row">'+e(selectionLabel(event,r.name))+'<small class="table-detail">Model '+pct(r.conditional,1)+'</small></th>'+
      '<td><strong>'+(r.fair?.toFixed(2)??'—')+'</strong></td><td class="'+(priceStatus==='Suspended'?'suspended':'')+'">'+decimal(paired?.decimal)+
      (expanded&&paired?'<small class="table-detail">No-vig '+pct(paired.noVig,1)+'</small>':'')+'</td></tr>';
  }).join('');
  const missing=fixture?.status==='suspended'?'Trading is suspended for this fixture.':board?.status==='unavailable'||board?.failedAt||attempt?'The latest board request failed.':
    !board?'Checking the Philippine pre-match board.':fixture?'Fixture matched. A complete Philippine price with these rules was unavailable.':'No unambiguous Philippine listing matched this competition, both participants and scheduled start.';
  return '<section class="card card-pad live-prices"><div class="card-heading"><h3>'+e(title)+'</h3>'+
    small(status,priceStatus==='Observed'?'green':'warn')+'</div>'+
    (showChooser?'<label class="kicker">Market and observation<select id="live-market" class="text-input">'+(!q?'<option value="">Winner · model fair odds</option>':'')+opts.join('')+'</select></label>':'')+
    '<p class="source-line">'+e(marketTitle(event,market))+'. '+e((RULE_LABELS[market.rule]??market.rule??'').replace(/ · ([a-z])/g,(_,letter)=>'. '+letter.toUpperCase()))+'</p>'+
    '<div class="table-scroll"><table class="match-odds"><colgroup><col><col><col></colgroup><thead><tr><th scope="col">Outcome</th><th scope="col">Formline<br>fair odds</th><th scope="col">'+(q&&!q.verified?'Entered<br>price':'1xBet PH<br>price')+'</th></tr></thead><tbody>'+rows+'</tbody></table></div>'+
    (!q?'<p class="source-line">'+e(missing)+' Source price timestamp unavailable.</p>':'<p class="source-line">'+(priceStatus==='Stale'?'Earlier observation. Check the current offer on the board. ':priceStatus==='Suspended'?'Trading suspended. ':'')+
      'Book margin '+pct(comp.margin,1)+'. Observed '+time(q.observedAt??q.at)+'. Source updated '+time(q.sourceUpdatedAt??q.lastBookUpdate)+'.</p>')+
    '<p class="source-line">'+sourceLink({name:fixture?'Matched Philippine listing':'Philippine pre-match board',url:link})+' · Board last checked '+(check?time(check):'pending')+
    (board?.fallback?' · listing observed '+time(board.checkedAt):'')+(attempt||board?.failedAt||board?.status==='unavailable'?' · check failed':'')+'</p>'+
    (q&&!q.verified?'<p class="source-line">Entered quote source · '+sourceLink(q.source)+'</p>':'')+
    (expanded?'<button class="button small" data-action="odds">Enter a price</button>':'')+'</section>';
}

export function tracePanel(row,detail,lastAttempt,listing) {
  const data=row.liveData;
  const checked=detail?.checkedAt??data.checkedAt;
  return '<details class="card card-pad live-trace"><summary>Sources &amp; freshness</summary>'+
    '<p>Forecast inputs as of '+time(row.at)+'. Saved in this browser '+time(row.capturedAt)+'. Model '+e(row.forecast.version)+'.</p><p>Schedule checked '+time(listing?.checkedAt)+'. Match data checked '+time(checked)+'.'+
    (detail?.fallback?' Using a saved source observation.':'')+(lastAttempt?' Last unsuccessful check '+time(lastAttempt)+'.':'')+'</p>'+
    '<ul>'+data.sources.map(s=>'<li>'+sourceLink(s)+'</li>').join('')+'</ul>'+
    '<p>'+e([...new Set(data.gaps??[])].join(' '))+'</p></details>';
}
export function recentSoccerPlayers(event,context){
  if(event.sport!=='soccer')return '';
  const panels=['home','away'].map(side=>{
    const g=context[side].recent.find(r=>r.event.result.teams?.[r.side]?.players?.length);
    if(!g)return '';
    const players=g.event.result.teams[g.side].players.slice().sort((a,b)=>(b.goals??0)-(a.goals??0)||(b.shots??0)-(a.shots??0)).slice(0,4);
    return '<h4>'+e(event[side].name)+' · '+e(ph(g.event.start))+' PHT</h4><div class="table-scroll"><table><thead><tr><th>Player</th><th>Goals</th><th>Assists</th><th>Shots</th></tr></thead><tbody>'+
      players.map(p=>'<tr><td>'+e(p.name)+'</td><td>'+decimal(p.goals)+'</td><td>'+decimal(p.assists)+'</td><td>'+decimal(p.shots)+'</td></tr>').join('')+'</tbody></table></div>';
  }).join('');
  return panels?'<section class="card card-pad"><h3>Player stats from the last league game</h3>'+panels+'</section>':'';
}
export function reasonPanel(event,row){
  const f=row.forecast, side=winner(f);
  const tied=Math.abs(f.probability.home-f.probability.away)<0.0005 && side!=='draw';
  return '<section class="card card-pad live-lean"><h3>'+
    e(tied?'Even matchup':selectionLabel(event,side)+' favored')+'</h3><p>'+e(row.reason)+'</p></section>';
}
