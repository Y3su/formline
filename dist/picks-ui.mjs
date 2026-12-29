import {tracker,watchChanges} from './release-ui.mjs';
import {winnerPanel} from './winner-ui.mjs';
import {xiPanel} from './xi-ui.mjs';
import {labPanel} from './lab-ui.mjs';
import {clockPanel,trialPanel,lossPanel,matchLoss} from './loss-ui.mjs';
import {dailyReview} from './daily-review.mjs';
import {trialView,confidence} from './women-ui.mjs';
let womenStudy,winnerStudy,selectedModel,showRelease=false;
if(typeof document!=='undefined')watchChanges(id=>{
 selectedModel=id;showRelease=true;
 if(page==='results'&&main?.querySelector('#pickRoot')){draw();sync()}
 else location.hash='results';
});
import {homeWindow,homeDates,homeRanks} from './core/outlook.mjs';
import {features,policy} from './core/five-ml.mjs';
import {icon,searchGames} from './workspace.mjs';
import replay from './data/daily-replay.json' with {type:'json'};
import {scoreTable} from './core/soccer.mjs';
import {e,ph,crest} from './views.mjs';
import {markets,dayResults,dayKey,metrics,challenger,byProb,rows,pastRows,latest,ranks,groupBy,key,grade,fair,label} from './core/picks.mjs';
const storage='formline.paper.v1';
const read=k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}};
let tracked=read(storage)??{},data,page,main,toast,busy=false,failed=false,connected=false,updated=0,choices=new Map();
const defaults={mode:'five',range:'week',country:'',league:'',market:'',min:'',xi:'',ph:'',order:'prob',limit:10};
const f={...defaults,...read('formline.prefs')},stats={period:'all',by:'market',market:'five',stage:'final',limit:20};
const fmt=(p,n=1)=>Number.isFinite(p)?(100*p).toFixed(n)+'%':'—',num=(n,d=2)=>Number.isFinite(n)?n.toFixed(d):'—';
const today=(d=0)=>dayKey(Date.now()+d*86400000);
const clock=t=>new Date(t).toLocaleTimeString('en-PH',{hour:'numeric',minute:'2-digit',timeZone:'Asia/Manila'});
const date=t=>new Date(t).toLocaleDateString('en-PH',{month:'short',day:'numeric',timeZone:'Asia/Manila'});
const time=t=>date(t)+', '+clock(t)+' PHT';
const pickLink=g=>g.code==='eng.1'?'?sport=soccer&league=EPL&game='+encodeURIComponent(g.provider)+'#forecasts':'?competition='+encodeURIComponent(g.league)+'&fixture='+encodeURIComponent('schedule-'+g.code+'-'+g.provider)+'#forecasts';
const ref=(url,text)=>/^https:\/\//.test(url)?'<a target="_blank" rel="noopener noreferrer" href="'+e(url)+'">'+e(text)+'</a>':e(text);
const blank=t=>'<p class="pk-empty">'+e(t)+'</p>';
const odds=q=>q?num(q.d)+(q.status==='active'?'':' '+q.status):'Unavailable';
function select(id,title,options,value=f[id]){
 return '<label>'+title+'<select data-filter="'+id+'">'+Object.entries(options).map(([k,t])=>'<option value="'+e(k)+'"'+(value===k?' selected':'')+'>'+e(t)+'</option>').join('')+'</select></label>';
}
function unique(list){const seen=new Set();return list.filter(r=>!seen.has(r.g.id)&&seen.add(r.g.id))}
function winRows(list){return unique(list.filter(r=>r.m.market==='h2h').sort(byProb))}
const earlyRows=list=>list.filter(r=>r.m.market==='five'&&r.m.side==='no');
function dayStats(games){
 const last=pastRows(games.filter(g=>dayKey(g.start)===today(-1)));
 const rec=metrics(earlyRows(last).filter(r=>Number.isInteger(r.rank)&&r.rank>=1&&r.rank<=10));
 return '<a href="#results">Yesterday <b>'+(rec.n?rec.w+' of '+rec.n+' hit':'No graded picks')+'</b></a>';
}
const set=(games,id)=>Object.fromEntries([...new Set(games.map(g=>g[id]))].sort().map(x=>[x,x]));
function matchDay(){
 const {dates}=homeDates();
 const options={'0':'Today','1':'Tomorrow',week:'Next 7 days'};
 for(const d of dates){
  if(d===f.range||d>dates[1])options[d]=new Date(d+'T12:00:00+08:00').toLocaleDateString('en-PH',{timeZone:'Asia/Manila',weekday:'short',month:'short',day:'numeric'});
 }
 return select('range','Match day (PHT)',options);
}
function filters(games){
 const active=['country','league','market','min','xi','ph'].filter(k=>f[k]).length;
 const selectLeague=games.filter(g=>!f.country||g.country===f.country);
 return '<div class="pk-bar">'+matchDay()+select('order','Rank by',{prob:'Probability',value:'Best value',reliable:'Most reliable'})+
 '<details class="pk-filter"><summary>Filters'+(active?' ('+active+')':'')+'</summary><div>'+
 select('country','Country',{'':'All countries',...set(games,'country')})+select('league','League',{'':'All leagues',...set(selectLeague,'competition')})+
 select('market','Market',{'':'All markets',...markets})+select('min','Probability',{'':'Any',50:'50%+',70:'70%+',80:'80%+',90:'90%+'})+select('xi','Lineups',{'':'Any status',yes:'Confirmed',no:'Awaiting'})+select('ph','1xBet PH',{'':'All forecasts',listing:'Market observed',price:'Fresh exact price'})+'</div></details>'+
 (active||f.order!=='prob'?'<button data-pk="reset">Reset</button>':'')+'</div>';
}
const bookmark='<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
function save(r){
 choices.set(r.id,r);
 const marked=!!tracked[r.id];
 return '<button type="button" class="pk-save" aria-pressed="'+marked+'" aria-label="'+e((marked?'Untrack ':'Track ')+label(r.g,r.m)+' for '+r.g.home+' vs '+r.g.away)+'" data-pk="track" data-ref="'+e(r.id)+'">'+bookmark+(marked?'Saved':'Track')+'</button>';
}
const titles={review:'Lock adjustment',league:'Competition',original:'Original model',current:'Live model',logistic:'Logistic regression',bayes:'Empirical Bayes',boost:'Boosted trees',calibration:'Recalibration'};
function audit(g,v){
 const a=g.history.find(x=>x.early),b=g.history.findLast(x=>x.early);
 if(!a||!b)return '';
 const locked=g.fixed;
 const context=b.early.context;
 const tier=policy(features(v.early),1-v.early.yes);
 return '<p><b>'+tier+'</b> · '+(tier==='Qualified'?'At least 15 matches per team and 90% estimated.':tier==='Excluded'?'Fewer than eight matches for a team or missing inputs.':'Below 90% or fewer than 15 matches per team.')+' Experimental screen.</p>'+
 '<p>No early goal · First '+fmt(1-a.early.yes)+(locked?' / '+(locked.reconstructed?'Reconstructed':'Locked')+' #'+locked.rank+' at '+time(locked.at)+' · '+fmt(locked.p):'')+' / Latest '+fmt(1-b.early.yes)+' · '+(b.confirmed?'Both XIs confirmed':'Both XIs unverified')+'</p>'+
 (context?'<p>Rest in days '+context.slice(0,2).map(n=>n?num(n,1):'unknown').join(' / ')+' (capped at 14). '+(context[2]?'Opening pressure available. ':'Opening pressure unavailable. ')+(context[5]?'Both lineups matched to player history.':'No confirmed personnel adjustment.')+'</p>':'')+
 (b.ml?'<p>Shadow estimates for No · '+Object.entries(b.ml.estimates).map(([k,p])=>titles[k]+' '+fmt(p)).join(' / ')+' · Trained '+time(b.ml.run)+'</p>':'');
}
function trainingView(games){
 const run=data.training;
 if(!run)return '<p class="pk-caption">Five-minute training · Waiting for the first verified run.</p>';
 const {progress:p,report:r}=run;
 const tableFor=(label,scores)=>Object.keys(scores).length?'<h3>'+label+'</h3><div class="pk-table" tabindex="0"><table><thead><tr><th>Forecast</th><th>Games</th><th>Model</th><th>Hit rate</th><th>Brier</th><th>Log loss</th></tr></thead><tbody>'+
 Object.entries(scores).map(([k,x])=>'<tr><th>'+titles[k]+'</th><td>'+x.n+'</td><td>'+fmt(x.mean)+'</td><td>'+fmt(x.hit)+'</td><td>'+num(x.brier,5)+'</td><td>'+num(x.log,5)+'</td></tr>').join('')+'</tbody></table></div>':'';
 const no=games.flatMap(g=>{
  const v=latest(g);
  return v.early?[{g,v,m:{market:'five',side:'no',p:1-v.early.yes}}]:[];
 });
 const period=n=>no.filter(x=>dayKey(x.g.start)>=today(1-n)&&dayKey(x.g.start)<=today());
 const ranked=no.filter(x=>x.g.fixed&&!x.g.fixed.reconstructed);
 const locked=ranked.map(x=>({...x,m:{...x.m,p:x.g.fixed.p}}));
 return '<details class="pk-analysis"><summary>Five-minute learning · '+titles[run.active]+' live · '+p.locked+' locked tests</summary>'+
 '<p>'+(Date.now()-Date.parse(run.savedAt)>36*3600000?'Training overdue. ':'')+'Last trained '+time(run.savedAt)+' on '+r.n+' games, including '+r.live+' recorded results. '+r.pressure+' with pressure history, '+r.xi+' with matched starting lineups.</p>'+
 '<p>Four candidates run alongside the live picks. A switch requires a clear Brier improvement and no higher log loss on all eligible forecasts and the locked list. Progress since the last switch · '+p.n+' live comparisons, '+p.locked+' of 200 locked games over '+p.days+' of 30 required match days. Lower scores are better.</p>'+
 tableFor('Latest pregame · live comparisons',r.forward)+tableFor('Daily members · latest pregame',r.locked)+tableFor('Historical replay · reconstructed',r.replay)+
 '<h3>No goal before 05:00 · all dates</h3>'+table([['Last 30 days',period(30)],['Last 90 days',period(90)],['At daily lock',locked],['Same picks at kickoff',ranked],...groupBy(no,x=>policy(features(x.v.early),x.m.p)),...groupBy(no,x=>x.v.confirmed?'Confirmed lineups':'Preliminary')])+
 '<p>The replay uses earlier results only. Missing player data stays unknown. The experimental screen has no established advantage and does not remove games from the research list.</p></details>';
}
function explanation(r){
 const {g,m,v,q}=r,o=m.market==='five'?v.early:null;
 const risk=[!v.confirmed?'Starting lineups are unconfirmed.':'',o&&!o.clubs?'Competition average only.':'',
 o?.clubs?.some(c=>c.n<20)?'Thin team history.':'',!o&&v.tested<50?'Small results sample.':'',
 m.market==='first'?'Assumes scoring rates stay constant.':'',m.market==='half'?'Uses the league’s observed first-half goal share.':'',
 o?'The team and XI adjustments are experimental.':'Team scoring model. Player changes do not directly adjust these rates.'].filter(Boolean).join(' ');
 let html='<p>'+e(o?o.method+' using '+o.sample+' audited games. '+o.noGoals+' had no early goal. Chance of an early goal '+fmt(o.yes)+'.':v.reason+' Based on '+v.n+' completed games. '+(v.tested??0)+' winner forecasts tested. '+(m.market==='half'?v.halfN+' half-time results.':''))+'</p>';
 if(o)html+=audit(g,v);
 if(o?.version==='scoreboard-seconds-1')html+='<p>ESPN goal clocks · '+time(o.asOf)+' · All rounds combined. '+(o.clubs?'Experimental team adjustment.':'Competition average only.')+' '+ref(g.source,'Fixture source')+'</p>';
 if(o?.clubs)html+='<div class="pk-clubs">'+o.clubs.map((c,i)=>'<div><b>'+e(i?g.away:g.home)+'</b><br>'+num(c.scoredFirst,1)+' scored first, '+num(c.concededFirst,1)+' conceded first in the opening five across '+c.n+' games.<br>No early goal in '+o.trends[i].filter(x=>x[1]).map(x=>x.join('/')).join(', ')+' recent matches.</div>').join('')+'</div>';
 html+='<p>'+e(risk)+'</p><p>'+e(o?'Formline clock 00:00–04:59.':m.market==='half'?'First half plus stoppage time.':'90 minutes plus stoppage time. '+(m.push?'A draw refunds the stake.':''))+' '+(q?ref(q.source,'1xBet PH')+' observed '+time(q.at)+' ('+q.status+'). '+(q.implied?'Margin-adjusted '+fmt(q.implied)+'.':''):g.board||v.board?ref(v.board,'PH listing')+' / Market unverified.':'Philippine listing unverified.')+'</p>';
 html+='<p>'+ref(g.source,g.sourceName)+' / Forecast '+time(v.at)+' / Last check '+time([g.checked,v.at].filter(Boolean).sort().at(-1))+'</p>';
 for(const team of v.xi??[])html+='<p>'+ref(team.url,g[team.side])+' — '+e(team.players.join(', '))+'</p>';
 if(o){
   if(g.priceCheck)html+='<p>Background check '+time(g.priceCheck.at)+' / '+e(g.priceCheck.status)+'. '+(g.priceCheck.status!=='observed'?'Previous prices are historical only.':'')+'</p>';
   html+='<p>Formline counts goals before 05:00. The '+ref('https://1xbet-ph-mobi.com/web-api/rulespdf#page=62','Philippine football rules, clause 22')+' use the time the goal happened. '+ref('https://1xbet-ph-mobi.com/web-api/rulespdf#page=64','Clause 45')+' specifies 00:00–04:59 for points. The Goal selection’s exact boundary is unconfirmed.</p>';
 }
 const pos=g.ranks??[];
 if(o&&(v.observedFive||g.lastPrice)&&!q){const seen=g.lastPrice??v.observedFive;html+='<p>'+ref(seen.source,seen.heading)+' / Goal - Yes '+num(seen.yes,3)+' / Goal - No '+num(seen.no,3)+'. Observed '+time(seen.at)+'. Exact cutoff unverified. Excluded from value and paper returns.</p>'}
 const revisions=g.history.map(h=>{
  const p=rows(g,h,Date.parse(h.at)).find(x=>key(x.m)===key(m));
  return p?'<li>'+time(h.at)+' / '+fmt(p.m.p)+' / '+(h.confirmed?'Confirmed XI':'Preliminary')+' / PH '+(m.market==='five'&&h.observedFive&&!p.q?num(h.observedFive[m.side],3)+' observed':odds(p.q))+'</li>':'';
 }).join('');
 return html+'<details><summary>Forecast and price history ('+g.history.length+')</summary><ol>'+revisions+'</ol>'+
 (pos.length?'Rolling positions '+pos.map(z=>z[key(m)]?'#'+z[key(m)]+' at '+clock(z.at):'').filter(Boolean).join(', '):'')+'</details>';
}
function badge(g,i){
 return crest({id:g.teams?.[i],abbr:(i?g.away:g.home).split(/\s+/).map(x=>x[0]).join('').slice(0,3)},'soccer')
}
function graph(p){
 return '<span class="meter" aria-hidden="true"><i style="--ratio:'+Math.min(1,Math.max(0,p))+'"></i></span>';
}
function flag(country){
 const iso={England:'gb-eng',Scotland:'gb-sct',Spain:'es',Germany:'de',Italy:'it',Portugal:'pt',France:'fr',Netherlands:'nl',Belgium:'be',Turkey:'tr',Mexico:'mx',Australia:'au','Saudi Arabia':'sa',Brazil:'br',Philippines:'ph'}[country];
 return iso?'<img class="team-art country" width="18" height="13" src="https://flagcdn.com/w40/'+iso+'.png" alt="'+e(country)+'" loading="lazy" referrerpolicy="no-referrer">':'';
}
function comparison(g,v){
 const x=v.expected;
 if(!x)return '';
 const d=scoreTable(x.home,x.away),w=d.probability;
 return '<div class="compare-chart"><strong>90-minute result</strong><div class="compare-labels">'+['home','draw','away'].map(k=>'<span>'+e(g[k]??'Draw')+' <b>'+fmt(w[k])+'</b></span>').join('')+'</div><div class="splitbar" aria-hidden="true">'+Object.values(w).map(n=>'<i style="flex:'+n+'"></i>').join('')+'</div><p>Expected goals &nbsp; '+num(x.home)+' / '+num(x.away)+'</p><div class="score-tiles">'+d.scores.map(s=>'<div style="--heat:'+Math.round(65*s.p/d.scores[0].p)+'%"><b>'+s.home+'–'+s.away+'</b>'+fmt(s.p)+'</div>').join('')+'</div></div>'
}
function movement(g,m){
 const points=g.history.flatMap(v=>{
  const q=rows(g,v,Date.parse(v.at)).find(r=>key(r.m)===key(m))?.q;
  const obs=m.market==='five'&&!q?v.observedFive:null;
  const n=obs?.[m.side]??q?.d;
  return Number.isFinite(n)?[{n,at:obs?.at??q.at}]:[];
 }).filter((p,i,a)=>!i||p.at!==a[i-1].at);
 if(points.length<2)return '';
 const min=Math.min(...points.map(x=>x.n)),max=Math.max(...points.map(x=>x.n));
 return '<details class="movement"><summary>Observed price movement</summary>'+points.map(x=>'<div>'+e(time(x.at))+graph(.15+.85*(x.n-min)/(max-min||1))+num(x.n,3)+'</div>').join('')+'</details>'
}
function card(r,i,lead=false){
 const {m,g,v,q}=r;
 const previous=g.history.length>1?rows(g,g.history.at(-2)).find(x=>key(x.m)===key(m)):null;
 const delta=previous?(m.p-previous.m.p)*100:0;
 const title=label(g,m);
 const raw=m.market==='five'&&!q?(g.lastPrice??v.observedFive):null;
 const check=m.market==='five'?g.priceCheck:null;
 const status=raw?(check?.status==='suspended'?'suspended':check&&check.status!=='observed'?'last seen':Date.now()-Date.parse(raw.at)>600000?'stale':'observed'):'';
 const price=raw?num(raw[m.side],3):odds(q);
 const heading='<div class="pk-top"><span class="pk-number">'+(r.position??i+1)+'</span>'+flag(g.country)+'<span>'+e(g.competition)+'</span><time>'+time(g.start)+'</time><button class="preview-open" data-pk="preview" aria-haspopup="dialog" data-ref="'+e(r.id)+'">Preview</button></div>';
 const clubs='<strong class="clubpair">'+badge(g,0)+'<span>'+e(g.home)+'</span><em>vs</em>'+badge(g,1)+'<span>'+e(g.away)+'</span></strong>';
 const intro=lead?'<small class="lead-note">'+e(m.market==='five'?v.early.method:v.reason||'Team scoring model')+'</small>':'';
 const progress=lead?'<svg class="ring" aria-hidden="true" viewBox="0 0 100 100"><circle cx="50" cy="50" r="45"/><circle cx="50" cy="50" r="45" pathLength="100" stroke-dasharray="'+(m.p*100)+' 100"/></svg>':graph(m.p);
 const detail=lead?'<span data-start-in="'+e(g.start)+'"></span>':'';
 const proj=v.expected?scoreTable(v.expected.home,v.expected.away).scores[0]:null;
 return '<li class="pk-row'+(lead?' pk-lead':'')+'">'+heading+'<div class="pk-line"><a class="pk-game" href="'+e(pickLink(g))+'">'+clubs+'<span class="pk-title">'+e(title)+'</span>'+(m.market==='five'&&m.side==='no'?'<small>'+policy(features(v.early),m.p)+(g.fixed?' · Locked #'+g.fixed.rank+' at '+fmt(g.fixed.p):'')+'</small>':'')+(m.market==='five'?confidence(womenStudy,g):'')+intro+'</a>'+
 '<div class="pk-prob"><b>'+fmt(m.p)+'</b><small>'+(Math.abs(delta)>=.05?(delta>0?'+':'')+num(delta,1)+' pp':'Model')+'</small>'+progress+'</div></div>'+
 '<div class="pk-line pk-meta"><div>'+(proj?'<span>Projected <b>'+proj.home+'–'+proj.away+'</b></span>':'')+'<span>Fair <b>'+num(fair(m))+'</b></span><span>1xBet PH <b data-price-id="'+e(r.id)+'" data-price="'+(raw?.[m.side]??q?.d??'')+'">'+e(price)+'</b> '+status+'</span>'+(q?.ev!=null?'<span>EV '+fmt(q.ev)+'</span>':'')+'</div>'+save(r)+'</div>'+
 (check||raw?'<small class="pk-checked">'+(raw?'Price seen '+clock(raw.at)+' PHT':'No price')+(check&&check.status!=='observed'?' / '+e(check.status)+' at '+clock(check.at):'')+'</small>':'')+
 '<details data-row="'+e(r.id)+'"><summary>'+(v.confirmed?'Confirmed lineups':'Awaiting lineups')+' / Analysis '+(m.market==='five'&&v.early.clubs?'(experimental)':'')+detail+'</summary><div>'+comparison(g,v)+explanation(r)+movement(g,m)+'<a href="'+e(pickLink(g))+'">Open matchup</a></div></details></li>';
}
const dayState={results:{},mine:{}};
function performanceView(list,mine){
 const view=dayState[mine?'mine':'results'];
 const graded=list.filter(r=>['Won','Lost'].includes(grade(r.g,r.m)));
 const days=groupBy(graded,r=>dayKey(r.g.start)).slice(0,31).reverse();
 if(!days.some(([day])=>day===view.day))view.day=null;
 const selected=view.day;
 const state=graded.length?grade(graded[0].g,graded[0].m):'';
 const end=graded.findIndex(r=>grade(r.g,r.m)!==state);
 const strip=graded.length?'<div><h2>Results by day</h2><span>Current run &nbsp; <b>'+(end<0?graded.length:end)+' '+state.toLowerCase()+'</b></span></div><p>Hit rate by kickoff date in PHT. Select a date to filter the history below.</p><div class="day-grid">'+days.map(([day,rs])=>{
  const m=metrics(rs);return '<button type="button" data-day="'+day+'" aria-pressed="'+(selected===day)+'" aria-controls="day-results" style="--heat:'+Math.round(m.hit*80)+'%">'+e(date(day))+'<b>'+fmt(m.hit,0)+'</b></button>';
 }).join('')+'</div>':'';
 const {selections,stats:t,count}=dayResults(list,selected);
 const limit=view.limit??20;
 const title=mine?'My tracked picks':'Formline pick history';
 const note=mine?'Picks you saved with Track on this device.':'Formline’s published predictions. Your saved picks are in <a href="#picks">My picks</a>.';
 return '<section class="trend">'+strip+'<div id="day-results">'+
 '<h3>'+title+(selected?' · '+e(date(selected)):'')+'</h3><p>'+note+'</p>'+
 (selected?'<button class="button" data-pk="day-reset">Show all dates</button>':'')+
 '<p role="status">'+count+(count===1?' match':' matches')+(t.n?' · '+t.w+' of '+t.n+' graded picks won · Model '+fmt(t.mean):'')+
 (selections.length>t.n?' · '+(selections.length-t.n)+' outside the hit rate':'')+'</p>'+
 (selections.length?'<ul class="pk-list">'+selections.slice(0,limit).map(r=>resultRow(r,mine)).join('')+'</ul>':blank(mine?'Use Track on Home to save a paper pick.':'No published selections in this period.'))+
 (selections.length>limit?'<button class="button" data-pk="day-more">Show more'+(selected?' for '+e(date(selected)):'')+'</button>':'')+
 '</div></section>';
}

const modes={five:'5-minute top 10',screen:'Qualified',watch:'Watchlist',excluded:'Excluded',best:'Top picks',winners:'Winners',goals:'Goals & BTTS',waiting:'Awaiting lineups',changed:'Changes',all:'All markets'};
function basics(games){
 const last=data.checks.map(c=>c.checked).filter(Boolean).sort().at(-1);
 const bad=data.checks.filter(c=>c.issue||c.failed);
 return '<div class="pk-notes"><details><summary>'+(data.preview?'Local replay / ':'')+(busy?'Checking sources…':(data.checks.length-data.checks.filter(c=>c.failed).length)+' of '+data.total+' schedules checked')+(last?' / '+time(last):'')+'</summary>'+
 '<p>Top 10 prices refresh from the Philippine board when the background collector can reach it. Observations older than ten minutes are stale.</p><p>Dates use Philippine time. Later fixtures are previews. Rankings use the highest available model estimates. Only verified, active Philippine quotes from the last 10 minutes qualify for value. No odds means no simulated return.</p>'+
 bad.map(c=>'<p>'+e(c.code+' — '+(c.failed?'Schedule check failed. Last saved data retained.':c.issue))+'</p>').join('')+'</details>'+dayStats(games)+'</div>';
}
function coverage(games,weekly){
 const last=data.checks.map(c=>c.checked).filter(Boolean).sort().at(-1);
 const missing=games.filter(g=>!latest(g)?.early);
 return '<p class="pk-caption" role="status">'+(busy?'Updating schedules…':last?'Schedule checked '+time(last):'Schedule check pending')+
 (data.checks.some(c=>c.failed)?' · Some schedules unavailable':'')+
 (weekly?'':' · '+(games.length-missing.length)+' of '+games.length+' matches have five-minute estimates. <button class="button" data-pk="week">View next 7 days</button>')+'</p>'+
 (missing.length?'<details class="pk-analysis"><summary>'+missing.length+' without a five-minute estimate</summary><p>These games lack a supported forecast with precise goal times. They stay out of the rankings.</p>'+missing.map(g=>'<p>'+e(g.competition)+' · '+e(g.home)+' vs '+e(g.away)+'</p>').join('')+'</details>':'');
}
function home(games){
 const now=Date.now();
 if(!['week','0','1',...homeDates(now).dates].includes(f.range)){f.range='0';f.limit=10}
 const {day,pool}=homeWindow(games,data.outlook,f.range,now);
 const weekly=!day;
 let list=ranks(pool,now);
 const todayGames=unique(list).map(x=>x.g);
 list=list.filter(({m,v,g,q})=>(!f.ph||(f.ph==='price'?q?.status==='active':!!q||m.market==='five'&&v.observedFive))&&(!f.league||g.competition===f.league)&&(!f.country||g.country===f.country)&&(!f.market||f.market===m.market)&&m.p*100>=Number(f.min)&&(!f.xi||v.confirmed===(f.xi==='yes')));
 const common=list.slice(),winners=winRows(common);
 const locked=!weekly&&todayGames.some(g=>g.dayLocked);
 if(f.mode==='five')list=earlyRows(list);
 if(['screen','watch','excluded'].includes(f.mode))list=earlyRows(list).filter(x=>policy(features(x.v.early),x.m.p)===modes[f.mode]);
 if(f.mode==='winners')list=winners.slice();
 if(f.mode==='goals')list=list.filter(r=>['btts','first','half','home','away','total','cleanHome','cleanAway'].includes(r.m.market));
 if(f.mode==='waiting')list=list.filter(r=>!r.v.confirmed);
 if(f.mode==='changed')list=list.filter(r=>r.g.history.length>1);
 list.sort(byProb);
 if(f.order==='value')list=list.filter(r=>r.q?.ev>0).sort((a,b)=>b.q.ev-a.q.ev);
 if(f.order==='reliable'){
  const observed=groupBy(pastRows(games.filter(g=>g.result)),r=>r.g.code+key(r.m));
  const rates=new Map(observed.map(([k,l])=>[k,metrics(l)]));
  list=list.filter(r=>{r.perf=rates.get(r.g.code+key(r.m));return r.v.confirmed&&r.perf?.n>=50&&Math.abs(r.perf.mean-r.perf.hit)<.05}).sort((a,b)=>a.perf.brier-b.perf.brier);
 }
 if(!['goals','all'].includes(f.mode))list=unique(list);
 const pinned=locked&&f.mode==='five'&&f.order==='prob'&&!['country','league','market','min','xi','ph'].some(k=>f[k]);
 const {shown,next}=homeRanks(list,f.limit,pinned);
 const heading=weekly?'Upcoming':day===today()?'Today’s':day===today(1)?'Tomorrow’s':date(day);
 const note=pinned?'Locked Top 10 first. Ranks 11 onward are live previews. ':weekly||day>today(1)?'Rolling preview. Daily results use locked picks. ':'Live ranking. Locked daily ranks are shown separately. ';
 const title=f.mode==='five'?'No goal before 05:00':modes[f.mode];
 const empty=f.order==='value'?'No qualifying pick. No fresh, verified positive-value quote for this selection.':f.order==='reliable'?'No qualifying pick. Requires confirmed lineups, 50 graded picks and a calibration gap under five points.':'No eligible picks for these filters. Try another market or match day.';
 const side=f.mode==='winners'?earlyRows(common).sort(byProb):winners;
 const vs=common.filter(r=>r.q?.ev>0).sort((a,b)=>b.q.ev-a.q.ev);
 return '<div class="page-head board-head"><div><h1>'+heading+' picks</h1><p>Soccer · '+(weekly?date(today())+' – '+date(today(7)):date(day))+' PHT · '+todayGames.length+' upcoming matches</p></div><button class="button" data-pk="refresh">'+icon("refresh")+(busy?'Checking…':'Refresh')+'</button></div>'+
 '<div class="pk-tabs" aria-label="Pick categories">' +Object.entries(modes).map(([id,t])=>'<button data-pk="'+id+'" aria-pressed="'+(f.mode===id)+'">'+t+'</button>').join('')+'</div>'+filters(pool)+
 (f.mode==='five'?coverage(todayGames,weekly):'')+
 '<div class="pk-grid"><section><h2>'+title+'</h2>'+
 '<p class="pk-caption" role="status">Showing '+shown.length+' of '+list.length+' selections. '+
 (f.mode==='five'?note+(list.some(x=>x.q?.status==='active')?'Check individual market prices.':list.some(r=>r.v.observedFive)?'1xBet PH cutoff unverified. Observed prices excluded from value.':'1xBet PH market unverified.'):['screen','watch','excluded'].includes(f.mode)?'Experimental screen · No goal before 05:00. ':'')+'</p>'+
 (shown.length?'<ol class="pk-list" id="home-ranks">'+shown.map((r,i)=>card(r,i,!i)).join('')+'</ol>':blank(empty))+
 (next?'<button type="button" class="button pk-more" data-pk="more" aria-controls="home-ranks">Show more · '+(next[0]===next[1]?'Rank '+next[0]:'Ranks '+next.join('–'))+'</button>':'')+'</section>'+
 '<aside><h2>'+(f.mode==='winners'?'No goal before 05:00':'Most likely winners')+'</h2><p class="pk-caption">Highest probabilities across matching fixtures</p>'+
 compact(side.slice(0,5))+'<h2>Best value</h2>'+(vs.length?compact(vs.slice(0,3)):blank('No qualifying pick. Waiting for a verified 1xBet PH price with positive expected value.'))+
 '<h2>Recent results</h2>'+recents(games)+'<a href="#results">Review all results</a></aside></div>'+(f.mode==='five'?trialView(womenStudy)+labPanel(data,pickLink,true,day??today()):'')+basics(games);
}
function score(v){if(!v.expected)return '';const top=scoreTable(v.expected.home,v.expected.away).scores[0];return ' / Projected '+top.home+'–'+top.away}
function compact(list){
 return list.length?'<ul class="pk-small">'+list.map(({g,m,v})=>'<li><a href="'+e(pickLink(g))+'">'+badge(g,m.side==='away'?1:0)+'<div><strong>'+e(label(g,m))+'</strong><small>'+e(g.home)+' vs '+e(g.away)+'</small><small>'+time(g.start)+score(v)+' / Fair '+num(fair(m))+'</small></div><b>'+fmt(m.p)+graph(m.p)+'</b></a></li>').join('')+'</ul>':blank('No matching forecasts.');
}
function recents(games){
 const done=earlyRows(pastRows(games.filter(g=>g.result))).sort((a,b)=>b.g.start.localeCompare(a.g.start)).slice(0,3);
 return done.length?done.map(r=>'<p>'+e(r.g.home)+' vs '+e(r.g.away)+' / No goal before 05:00 / '+grade(r.g,r.m)+'</p>').join(''):blank('Five-minute results appear after final scores and goal clocks are verified.');
}
function resultRow(r,mine=false){
 const {g,v,m,q}=r,gradeText=grade(g,m);
 const reason=g.result?.status==='Final'?g.result.score.join('–')+(g.result.clock?(g.result.seconds!=null?' / First goal '+Math.floor(g.result.seconds/60)+':'+String(g.result.seconds%60).padStart(2,'0'):' / No goals'):' / Goal clock unavailable'):'';
 return '<li class="pk-row"><div class="pk-result"><div><small>'+e(g.competition)+' / '+time(g.start)+'</small><strong>'+e(g.home)+' vs '+e(g.away)+'</strong><span>'+e(label(g,m))+' / '+fmt(m.p)+' / Fair '+num(fair(m))+' / PH '+(m.market==='five'&&v.observedFive&&!q?num(v.observedFive[m.side],3)+' observed':odds(q))+'</span></div><div><b class="'+(gradeText==='Lost'?'pk-lost':gradeText==='Won'?'pk-won':'pk-pending')+'">'+gradeText+'</b><small>'+reason+'</small></div></div>'+
 (mine?'<p>Tracked '+time(r.saved)+' / '+(q?.status==='active'?'One paper unit':'Unpriced pick')+'</p>':'')+
 '<details data-row="'+e(r.id)+'"><summary>Review forecast'+(r.rank?' / Rank '+r.rank:'')+'</summary><div>'+
 (g.result?'<p>'+ref(g.result.source,'Result source')+(g.result.scoreSource?' / '+ref(g.result.scoreSource,'Scoreboard'):'')+' / '+time(g.result.at)+'</p>':'')+
 (gradeText==='Lost'?'<p>Missed at '+fmt(m.p)+' probability. '+(v.confirmed?'Starting XIs confirmed.':'Lineups were uncertain.')+' One loss alone cannot establish a model error.</p>':'')+
 explanation(r)+movement(g,m)+'</div></details>'+(Date.parse(g.start)>Date.now()?'<div class="pk-line"><a href="'+e(pickLink(g))+'">Matchup</a>'+save(r)+'</div>':'')+'</li>';
}
function resultStatus(list){
 const last=data.lastResultSweep;
 const late=!last||Date.now()-Date.parse(last)>35*60000;
 const statuses=list.map(r=>grade(r.g,r.m));
 const waiting=statuses.filter(x=>x==='Settlement unverified'||x==='Awaiting confirmation').length;
 const upcoming=statuses.filter(x=>x==='Upcoming').length;
 const attempts=data.games.map(g=>g.attempt).filter(Boolean).sort();
 const attempt=attempts.at(-1);
 return '<section class="'+(late?'pk-alert':'pk-caption')+'" role="status">'+
  '<strong>'+(busy?'Refreshing results…':late?'Background check overdue':'Background checks active')+'</strong>'+
  ' · Last completed sweep '+(last?time(last):'not recorded')+
  (attempt?' · Latest match check '+time(attempt):'')+
  '<br>'+waiting+' awaiting verification · '+upcoming+' upcoming. Only graded picks count toward the hit rate.'+
  (late?' Check the cloud monitor or use Refresh.':'')+'</section>';
}
function summary(list){
 const t=metrics(list);
 return '<dl class="pk-summary">'+Object.entries({'Picks':list.length,'Won / lost':t.w+' / '+t.losses,'Hit rate':fmt(t.hit),'Mean chance':fmt(t.mean),'Brier':num(t.brier,3),'Log loss':num(t.log,3),'Mean price':num(t.odds),'Paper ROI':fmt(t.roi),'Drawdown':num(t.dd)+' u'}).map(([k,x])=>'<div><dt>'+k+'</dt><dd>'+x+'</dd></div>').join('')+'</dl><p class="pk-caption">'+t.n+' graded / '+t.pushes+' pushes / '+t.stake+' priced paper stakes. '+(t.n<50?'Small sample. ':'')+'One unit per verified price. Draw no bet metrics exclude pushes and condition on a decisive result.</p>';
}
function table(groups){
 return '<div class="pk-table" tabindex="0" role="region" aria-label="Performance breakdown"><table><caption>Graded picks by group</caption><thead><tr>'+['Group','Graded','Hit rate','Model','Brier','Paper ROI'].map(x=>'<th scope="col" data-sort><button>'+x+'</button></th>').join('')+'</tr></thead><tbody>'+groups.map(([k,rs])=>{
  const t=metrics(rs);
  return '<tr><th scope="row">'+e(k)+'</th><td>'+t.n+(t.n<50?' *':'')+'</td><td>'+fmt(t.hit)+'</td><td>'+fmt(t.mean)+'</td><td>'+num(t.brier,3)+'</td><td>'+fmt(t.roi)+'</td></tr>';
 }).join('')+'</tbody></table></div><p class="pk-caption">* Fewer than 50 graded picks. Lower Brier scores are better.</p>';
}
const dailySelection={day:null,top:false};
function dailyRecord(days){
 const d=days.find(x=>x.day===dailySelection.day);
 const button=(day,text)=>'<button type="button" data-record-date="'+day+'" aria-pressed="'+(day===d?.day)+'" aria-controls="record-matches">'+e(text)+'</button>';
 const record=x=>x.n?x.w+'/'+x.n:'—';
 const table='<div class="pk-table" data-record-scroll><table><thead><tr><th>Date</th><th>Locked PHT</th><th>Top 10</th><th>All eligible</th></tr></thead><tbody>'+
 days.slice().reverse().map(x=>'<tr data-record-row="'+x.day+'"><th scope="row">'+button(x.day,date(x.day))+'</th><td>'+(x.at?clock(x.at):'No lock')+'</td><td>'+record(x.top)+'</td><td>'+record(x.all)+'</td></tr>').join('')+'</tbody></table></div>';
 const list=d?.matches?.filter(x=>!dailySelection.top||x.top)??[];
 const fixtures=new Map(data.games.map(g=>[g.id,g]));
 const t=d&&(dailySelection.top?d.top:d.all);
 const option=(top,title)=>'<button type="button" data-record-group="'+(top?'top':'all')+'" aria-pressed="'+(dailySelection.top===top)+'">'+title+'</button>';
 const detail=!d?'':!d.at?'<p>No list was locked on this date.</p>':!d.matches?'<p>Match details are waiting for the next results update.</p>':
 '<div class="pk-tabs">'+option(false,'All eligible · '+d.all.total)+option(true,'Top 10 · '+d.top.total)+'</div>'+
 '<p role="status">'+t.w+' won · '+(t.n-t.w)+' lost · '+(t.total-t.n)+' ungraded</p>'+
 (list.length?'<ul class="pk-list">'+list.map(x=>{
  const status=x.y===1?'Won':x.y===0?'Lost':Date.parse(x.start)>Date.now()?'Upcoming':'Ungraded';
  const first=Number.isFinite(x.seconds)?' · First goal '+Math.floor(x.seconds/60)+':'+String(x.seconds%60).padStart(2,'0'):'';
  return '<li class="pk-row"><details class="record-pick" data-row="record:'+e(x.id)+'"><summary><span class="pk-result"><span><small>'+(x.top?'Top 10 · ':'')+(x.rank?'#'+x.rank+' · ':'')+e(x.competition)+' · '+clock(x.start)+' PHT</small><strong>'+e(x.home)+' vs '+e(x.away)+'</strong><span>No goal before 05:00 · '+fmt(x.p)+' at lock</span></span><span><b class="'+(x.y===1?'pk-won':x.y===0?'pk-lost':'pk-pending')+'">'+status+'</b><small>'+e(x.score?.join('–')??'')+first+'</small></span></span><span class="record-toggle">Review forecast</span></summary>'+dailyReview(x,d.at,fixtures.get(x.id))+matchLoss(data.lossReview,x)+'</details></li>';
 }).join('')+'</ul>':'<p>No eligible matches in this group.</p>');
 return '<details class="pk-analysis" data-row="daily-record"><summary>Daily record · '+days.filter(x=>x.at).length+' lists saved</summary><p>Choose a date to see its saved matches below. Counts show wins / graded picks.</p>'+table+
 '<div id="record-matches" tabindex="-1">'+(d?'<h3>'+e(date(d.day))+' · Daily matches</h3>'+detail:'')+'</div><p>Days without a saved list do not count as wins or losses. Late results can settle through January 20.</p></details>';
}
function studyView(s){
 if(!s)return '<p class="pk-caption">30-day comparison · Waiting for the first cloud update.</p>';
 const hit=t=>t.n?fmt(t.w/t.n):'—';
 const record=t=>t.n?t.w+'/'+t.n:'—';
 const gap=t=>t.n?num((t.w/t.n-t.mean)*100,1)+' pp':'—';
 const top=s.groups['Top 10'],all=s.groups['All eligible'],other=s.groups['Outside Top 10'];
 const grid=(headers,rows)=>'<div class="pk-table" role="region" tabindex="0" aria-label="'+headers[0]+'"><table><thead><tr>'+headers.map(k=>'<th scope="col">'+k+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr><th scope="row">'+e(r[0])+'</th>'+r.slice(1).map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 const compare=(name,obj)=>grid([name,'Won / graded','Hit rate','Predicted','Gap','Brier'],Object.entries(obj).map(([k,t])=>[k,record(t),hit(t),fmt(t.mean),gap(t),num(t.brier,4)]));
 const prices=kind=>grid(['Group','Priced','Net units','ROI'],Object.entries(s.groups).map(([k,t])=>{const r=t[kind];return [k,r.count,r.count?num(r.net):'—',fmt(r.roi)]}));
 const closed=today()>'2027-01-13';
 const stale=today()<='2027-01-20'&&Date.now()-Date.parse(s.at)>35*60000;
 return '<section aria-label="30-day comparison"><h2>30-day comparison</h2><p class="pk-caption">No goal before 05:00 · 15 Dec 2026 – 13 Jan 2027 PHT<br>'+ (closed?'Window closed':'Day '+s.days.length+' of 30')+' · '+(stale?'Update overdue · ':'')+'Updated '+time(s.at)+'</p>'+
 '<p><b>Top 10 '+record(top)+' · '+hit(top)+'</b> &nbsp; All eligible '+record(all)+' · '+hit(all)+'</p>'+
 '<p class="pk-caption">'+(!other.n?'No graded games outside the Top 10 yet.': 'Outside the Top 10 · '+record(other)+' won.')+' '+(all.total-all.n)+' ungraded. '+(top.n<50?'Small sample. ':'')+'Fixed at the daily lock, independent of the filters below.</p>'+
 '<details class="pk-analysis"><summary>Compare rankings, Qualified and Watchlist</summary>'+compare('Group',s.groups)+'<p>All eligible includes the Top 10. Qualified requires 90% or more with 15 games per team. Watchlist covers other picks with eight or more per team. Excluded indicates thinner data.</p></details>'+
 '<details class="pk-analysis"><summary>Predicted vs actual · '+gap(all)+'</summary><p>Gap is the hit rate minus the average forecast in percentage points. A negative gap means the model was too confident. Lower Brier scores are better.</p>'+compare('Predicted range',s.bands)+'</details>'+
 '<details class="pk-analysis"><summary>Price returns · '+all.exact.count+' verified, '+all.observed.count+' provisional</summary><p>One paper unit per priced, graded pick. Uses a fresh price at lock or the first subsequent pregame price. Missing prices do not count.</p><h3>Verified 1xBet PH prices</h3>'+prices('exact')+'<h3>Hypothetical return at observed prices</h3><p>The Philippine cutoff remains unverified. These figures use Formline’s 00:00–04:59 rule and exclude verified prices. Price coverage favors the Top 10.</p>'+prices('observed')+'</details>'+
 dailyRecord(s.days)+'</section>';
}
function review(games){
 const mine=page==='picks';
 let list;
 if(mine)list=Object.values(tracked).map(t=>({...t,g:games.find(g=>g.id===t.g.id)??t.g}));
 else{
  list=stats.stage==='final'?pastRows(games):games.flatMap(g=>{
   const v=g.history[0];
   return rows(g,v,Date.parse(v.at)).map(r=>({...r,rank:key(r.m)==='five//no'?g.fixed?.rank:g.ranks?.[0]?.[key(r.m)]}));
  });
 }
 const period=stats.period,yr=Number(today().slice(0,4))-(Number(today().slice(5,7))<7?1:0);
 list=list.filter(r=>{
  const day=dayKey(r.g.start);
  return period==='all'||(period==='season'?day>=yr+'-07-01':period==='yesterday'?day===today(-1):day>=today(1-Number(period))&&day<=today());
 });
 const allFive=earlyRows(list);
 const five=allFive.filter(r=>Number.isInteger(r.rank)&&r.rank>=1&&r.rank<=10);
 const menu={five:'No goal by 5′',top:'5-min top 10',winner:'1X2 · top pick',...Object.fromEntries(Object.entries(markets).filter(([k])=>k!=='five')),h2h:'1X2 · all',any:'All selections'};
 if(!mine)list=stats.market==='five'?allFive:stats.market==='top'?five:stats.market==='winner'?winRows(list):stats.market==='any'?list:list.filter(r=>r.m.market===stats.market);
 list.sort((a,b)=>b.g.start.localeCompare(a.g.start));
 const groups={market:'Market',country:'Country',competition:'League',prob:'Probability',rank:'Rank',confirmed:'Lineups',method:'Method',model:'Model version',status:'Result'};
 const batch=groupBy(list,r=>({market:markets[r.m.market],prob:Math.floor(r.m.p*10)*10+'–'+(Math.floor(r.m.p*10)+1)*10+'%',rank:r.rank?'#'+r.rank:'Unranked',confirmed:r.v.confirmed?'Confirmed':'Preliminary',method:r.m.market==='five'?r.v.early.method:'Team scoring',model:r.m.market==='five'?r.v.early.version:r.v.model,status:grade(r.g,r.m)})[stats.by]??r.g[stats.by]??'Other');
 if(stats.by==='competition')batch.sort((a,b)=>metrics(b[1]).n>=50&&metrics(a[1]).n>=50?metrics(a[1]).brier-metrics(b[1]).brier:metrics(b[1]).n-metrics(a[1]).n);
 const candidate=challenger(allFive);
 const band=metrics(allFive.filter(r=>r.m.p>=.85&&r.m.p<.95));
 return '<div class="page-head board-head"><div><h1>'+(mine?'My picks':'Results')+'</h1><p>'+(mine?'Paper tracking on this device. Saved at the original model probability and available price.':'Performance by kickoff date · Philippine time')+'</p></div><button class="button" data-pk="refresh">'+icon("refresh")+'Refresh</button></div>'+
 '<div class="pk-bar">'+select('period','Period',{1:'Today',yesterday:'Yesterday',7:'Last 7 days',30:'Last 30 days',90:'Last 90 days',season:'Season from July',all:'All time'},period)+
 (mine?'':select('market','Show',menu,stats.market)+select('stage','Forecast',{final:'Latest',original:'Original'},stats.stage))+select('by','Group by',groups,stats.by)+'</div>'+
 (mine&&unique(list).length<list.length?'<p class="pk-alert">Several picks share a match. Their outcomes can be correlated.</p>':'')+
 (!mine&&stats.market==='winner'?'<p class="pk-caption">The most likely result for each match, including draws.</p>':!mine&&stats.market==='h2h'?'<p class="pk-caption">Home win, draw and away win counted separately.</p>':'')+
 (!mine&&stats.market==='top'?'<p class="pk-caption">Fixed PHT membership · '+five.filter(x=>x.g.fixed?.reconstructed).length+' reconstructed from earlier rankings. Open a pick to compare its locked and latest estimates.</p>':'')+summary(list)+resultStatus(list)+(mine?'':tracker(data.lab,winnerStudy,selectedModel))+performanceView(list,mine)+(mine?'':'<h2>Model research</h2>'+winnerPanel(winnerStudy)+trialView(womenStudy,true)+trainingView(games))+(mine?'':xiPanel(data.xiTrial)+historyPanel(data.historyTrial)+labPanel(data,pickLink)+trialPanel(data.sourceTrial)+clockPanel(data.clockCoverage)+lossPanel(data.lossReview,data.training)+studyView(data.study))+(list.length?'<details class="pk-analysis"><summary>Performance by '+groups[stats.by].toLowerCase()+'</summary>'+table(batch)+'</details>':'')+
 (!mine?'<details class="pk-analysis"><summary>Five-minute ranking and calibration</summary>'+table([['Top 10',five],['All eligible',allFive],['Outside list or unranked',allFive.filter(r=>!r.rank)]])+
 '<p>'+(band.n?'Of '+band.n+' picks given 85–95%, '+fmt(band.hit)+' actually hit.':'No graded picks in the 85–95% range yet.')+'</p><p>Daily ranks stay fixed as games begin. Older lists reconstructed from rank changes are excluded from model promotion.</p>'+
 '<h3>Calibration trial</h3><p>'+candidate.n+' unseen picks after 30 prior results. Original Brier '+num(candidate.brier,4)+', recalibrated '+num(candidate.alt,4)+'. Log loss '+num(candidate.log,4)+' vs '+num(candidate.altLog,4)+'. '+(candidate.review?'Candidate ready for review.':'Current model retained.')+' A change requires at least 200 test picks, a clear Brier gain and no worse log loss.</p></details>':'')+
 (!mine?'<details class="pk-analysis"><summary>Historical replay / '+replay.days+' match days</summary><p>'+replay.from+' to '+replay.to+' PHT. Ranked at midnight using earlier results on days with over ten eligible fixtures. These are reconstructed fixtures, separate from published picks.</p><p>Top 10 hit '+Math.round(replay.top.hit*replay.top.n)+' of '+replay.top.n+' ('+fmt(replay.top.hit)+'). All eligible hit '+fmt(replay.all.hit)+' across '+replay.all.n+' games. The top 10 averaged '+fmt(replay.top.mean)+' predicted.</p><p>Brier on all eligible games '+num(replay.all.brier,5)+' versus competition average '+num(replay.all.baseline,5)+'. No clear advantage. Historical prices unavailable.</p></details>':'')+
 '<p><a href="#home">Browse daily picks</a></p>';
}
function draw(){
 if(!main||!main.querySelector('#pickRoot'))return;
 const parent=main.querySelector('#pickRoot'),focus=document.activeElement;
 const recordScroll=parent.querySelector('[data-record-scroll]')?.scrollTop??0;
 const dayScroll=parent.querySelector('.day-grid')?.scrollLeft??0;
 const scrolled=parent.querySelector('.pk-tabs')?.scrollLeft??0;
 const detailKey=el=>el.dataset.row||el.id||[el.className,el.querySelector(':scope > summary')?.textContent.trim()].join('|');
 const open=new Set([...parent.querySelectorAll('details[open]')].map(detailKey));
 const focused=focus?.matches('summary')?detailKey(focus.parentElement):null;
 const prices=new Map([...parent.querySelectorAll('[data-price-id]')].map(el=>[el.dataset.priceId,+el.dataset.price]));
 choices=new Map();
 if(data)searchGames([...data.games,...(data.outlook??[])].map(g=>({name:g.home+' '+g.away+' '+g.competition,title:g.home+' vs '+g.away,start:g.start,detail:g.competition+' / '+time(g.start),url:pickLink(g)})));
 parent.innerHTML=(failed?'<p class="pk-alert" role="status">Refresh incomplete. Saved forecasts remain available. <button data-pk="refresh">Retry</button></p>':'')+
 (!data||busy&&!data.games.length&&!data.outlook?.length&&data.due?.length?(busy?'<div class="loading-bars" role="status">Updating match schedules…<i></i><i></i><i></i></div>':blank('No saved forecasts available.')):page==='home'?home(data.games):review(data.games));
 document.dispatchEvent(new Event('fl-draw'));
 if(page==='results'&&showRelease&&parent.querySelector('#model-progress')){
  showRelease=false;
  const target=parent.querySelector('#model-progress');
  target.focus({preventScroll:true});target.scrollIntoView({block:'start'});
 }
 for(const el of parent.querySelectorAll('[data-price-id]')){
 const old=prices.get(el.dataset.priceId),now=+el.dataset.price;
 if(old&&now&&old!==now){el.classList.add(now>old?'uptick':'downtick');el.title='Previously '+old;setTimeout(()=>el.classList.remove('uptick','downtick'),3500)}
 }
 if(parent.querySelector('.pk-tabs'))parent.querySelector('.pk-tabs').scrollLeft=scrolled;
 for(const el of parent.querySelectorAll('details')){const id=detailKey(el);if(open.has(id))el.open=true;if(focused===id)el.querySelector('summary')?.focus({preventScroll:true})}
 const records=parent.querySelector('[data-record-scroll]');
 if(records)records.scrollTop=recordScroll;
 const strip=parent.querySelector('.day-grid');
 if(strip){
  strip.scrollLeft=dayScroll;
  if(focus?.dataset?.day)strip.querySelector('[data-day="'+focus.dataset.day+'"]')?.focus({preventScroll:true});
 }
 if(focus?.dataset?.pk||focus?.dataset?.filter)[...parent.querySelectorAll('button,select')].find(x=>x.dataset.pk===focus.dataset.pk&&x.dataset.ref===focus.dataset.ref&&x.dataset.filter===focus.dataset.filter)?.focus({preventScroll:true});
}
async function request(path,options){
 const response=await fetch('/api/picks'+path,{cache:'no-store',...options});
 if(!response.ok)throw Error('Refresh failed');
 return response.json();
}
async function winnerReports(){
 const base=await request('?winnerTrial=report');
 const pages=await Promise.allSettled(Array.from({length:base.pages},(_,i)=>request('?winnerTrial=soccer-'+i)));
 for(const page of pages){
  if(page.status==='fulfilled')Object.assign(base,page.value);
  else base.partial=true;
 }
 return base;
}
async function sync(){
 if(busy)return;
 busy=true;failed=false;draw();
 try{
  [data,womenStudy,winnerStudy]=await Promise.all([request(''),request('?women=report').catch(()=>null),winnerReports().catch(()=>null)]);draw();
  const due=[...data.due];
  if(due.length){
   await Promise.all(Array.from({length:3},async()=>{
    while(due.length){
     const i=due.shift();
     try{await request('?batch='+i,{method:'POST',headers:{'X-Formline-Job':'dashboard'}})}catch{failed=true}
    }
   }));
   data=await request('');
   if(data.due.length)failed=true;
  }
  updated=Date.now();
 }catch{failed=true}finally{busy=false;draw()}
}
function prefs(){try{localStorage.setItem('formline.prefs',JSON.stringify(f))}catch{}}
function preview(r){
 const {g,m,v}=r;
 const panel=document.createElement('dialog');
 panel.className='match-preview';panel.setAttribute('aria-labelledby','preview-game');
 panel.innerHTML='<header><span>'+e(g.competition)+' / '+time(g.start)+'</span><button class="ui-action" aria-label="Close preview">'+icon('close')+'</button></header>'+
 '<h2 id="preview-game">'+e(g.home)+' vs '+e(g.away)+'</h2><p>'+e(label(g,m))+' · <b>'+fmt(m.p)+'</b> / Fair '+num(fair(m))+'</p>'+
 comparison(g,v)+explanation(r)+movement(g,m)+'<a class="button primary" href="'+e(pickLink(g))+'">Open matchup</a>';
 panel.querySelector('button').onclick=()=>panel.close();
 panel.addEventListener('close',()=>panel.remove(),{once:true});
 document.body.append(panel);panel.showModal();
}

export function pickPage(root,id,notify){
 main=root;page=id;toast=notify;
 document.querySelector('.side-nav [aria-current]')?.scrollIntoView({block:'nearest',inline:'nearest'});
 if(!connected){
  connected=true;
  main.addEventListener('click',ev=>{
   const record=ev.target.closest('[data-record-row]'),group=ev.target.closest('[data-record-group]');
   if(page==='results'&&(record||group)){
    if(record)dailySelection.day=record.dataset.recordRow;
    if(group)dailySelection.top=group.dataset.recordGroup==='top';
    draw();
    const panel=main.querySelector('#record-matches');
    if(record){panel.focus({preventScroll:true});panel.scrollIntoView({block:'start'})}
    else panel.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
    return;
   }
   const day=ev.target.closest('[data-day]');
   const view=dayState[page==='picks'?'mine':'results'];
   if(day){
    view.day=view.day===day.dataset.day?null:day.dataset.day;
    view.limit=20;
    draw();return;
   }
   const b=ev.target.closest('[data-pk]');if(!b)return;
   const act=b.dataset.pk;
   if(act==='day-reset'){view.day=null;view.limit=20;draw();main.querySelector('.day-grid button')?.focus({preventScroll:true});return}
   if(act==='day-more'){view.limit=(view.limit??20)+20;draw();return}
   if(act==='refresh'){sync();return}
   if(act==='preview'){const r=choices.get(b.dataset.ref);if(r)preview(r);return}
   if(act==='track'){
    const r=choices.get(b.dataset.ref);
    if(!r||Date.parse(r.g.start)<=Date.now()){draw();return}
    const next={...tracked};
    if(next[r.id])delete next[r.id];else {const current=rows(r.g).find(x=>x.id===r.id);if(!current)return;next[r.id]={...current,rank:key(r.m)==='five//no'?r.g.fixed?.rank:r.rank,saved:Date.now()}}
    try{localStorage.setItem(storage,JSON.stringify(next));tracked=next;toast(next[r.id]?'Saved to My picks':'Removed from My picks')}catch{toast('Could not save pick on this device.')}
   }
   if(act==='week'){f.range='week';f.limit=10}
   if(act==='reset')Object.assign(f,defaults,{range:f.range,mode:f.mode});
   if(act==='more'&&page==='home'){
    const count=main.querySelectorAll('#home-ranks > li').length;
    f.limit+=10;prefs();draw();
    const row=main.querySelectorAll('#home-ranks > li')[count];
    row?.querySelector('a.pk-game')?.focus({preventScroll:true});
    row?.scrollIntoView({block:'nearest'});
    return;
   }
   if(act==='more')stats.limit+=20;
   if(Object.hasOwn(modes,act)){f.mode=act;f.market='';f.limit=10}
   prefs();draw();
  });
  main.addEventListener('change',ev=>{
   if(ev.target.hasAttribute('data-release-model')){
    selectedModel=ev.target.value;draw();
    main.querySelector('[data-release-model]')?.focus({preventScroll:true});return;
   }
   const id=ev.target.dataset.filter;if(!id)return;
   const state=page==='home'?f:stats;
   state[id]=ev.target.value;
   if(id==='country')state.league='';
   if(id==='market'&&page==='home')state.mode='all';
   if(page==='home')state.limit=10;else dayState[page==='picks'?'mine':'results'].limit=20;
   prefs();draw();
  });
  setInterval(()=>{if(!document.hidden&&main.querySelector('#pickRoot')&&!main.querySelector('select:focus,details.pk-filter[open]'))sync()},120000);
 }
 main.innerHTML='<div id="pickRoot"></div>';
 if(!busy&&(!data||Date.now()-updated>60000))sync();else draw();
}


export function historyPanel(t){
 if(!t)return '<p class="pk-caption">Additional team history · Waiting for the first Top 10 check.</p>';
 const ci=a=>a?' · 95% interval for change '+a.map(x=>x.toFixed(5)).join(' to '):'';
 return '<details class="pk-analysis" data-row="history-trial"><summary>Top 10 · Additional team history · '+e(t.status)+' · '+e(10*t.complete)+' graded</summary>'+
 '<p>No goal before 05:00 · Separate test only. Live picks stay unchanged.</p>'+
 '<p>'+e(t.today)+' PHT · '+e(t.phase)+' · '+e(t.adjusted)+' of '+e(t.candidates)+' candidates adjusted</p>'+
 '<p>'+e(t.locked)+' days locked · '+e(t.short)+' short lists excluded · '+e(t.pending)+' awaiting verified results · '+e(t.complete)+' complete</p>'+
 '<p>Across full lists · '+e(t.changed)+' probabilities changed · '+e(t.swaps)+' replacement picks</p>'+
 (t.complete?'<p>Same matches · Brier score (lower is better)<br>Live '+e(t.brier.toFixed(5))+' → Test '+e(t.trialBrier.toFixed(5))+e(ci(t.errorDelta))+'</p>'+
 '<p>Wins after reranking · Live '+e(t.hits)+' → Test '+e(t.alternative)+' out of '+e(10*t.complete)+e(ci(t.hitDelta))+' (win rate)</p>':'<p>No full day settled yet.</p>')+
 '<p>'+e(t.affected)+' changed days settled. Review requires at least 30. Only exact timings available at the original lock count. Last checked '+e(ph(t.checked))+' PHT.</p></details>';
}