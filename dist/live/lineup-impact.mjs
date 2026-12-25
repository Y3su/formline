import {impactReview} from '../impact-review.mjs';
import {lineupName} from '../core/opening-goal.mjs';
import {e,ph,pct,sourceLink} from '../views.mjs';
const sides=['home','away'];
const valid=names=>names?.length===2&&names.every(t=>Array.isArray(t)&&t.length===11&&t.every(lineupName)&&new Set(t.map(lineupName)).size===11);
const key=t=>t.map(lineupName).sort().join('|');
export function lineupState(data){
 const trial=data?.lineupEvidence,w=data?.lineupWatch?.report;
 const rows=sides.map(s=>data?.updates?.findLast(x=>x.type==='lineup'&&x.side===s&&x.confirmed));
 const main={names:rows.map(x=>x?.players?.filter(p=>p.starter).map(p=>p.name)),at:rows.map(x=>x?.at).sort().at(-1),source:rows[0]?.source};
 const sheets=[main,w&&(w.confirmed||w.official)?{...w,at:w.observedAt}:null,trial?.confirmed].filter(x=>valid(x?.names));
 const conflict=trial?.conflict||sheets.some(x=>x.names.some((t,i)=>key(t)!==key(sheets[0].names[i])));
 return {conflict,confirmed:conflict?null:sheets[0],preview:valid(trial?.preview?.names)?trial.preview:null,standing:trial?.standing};
}
export function impact(event,data,revisions,compare){
 if(event.sport!=='soccer')return '';
 const {confirmed:c,preview:p,conflict,standing:r}=lineupState(data);
 const stamp=x=>x?e(ph(x))+' PHT':'Time unavailable';
 const teams=sides.map((s,i)=>{
  const a=p?.names[i],b=c?.names[i];
  const group=(title,list)=>'<p><strong>'+title+'</strong> '+e(list.join(', ')||'None')+'</p>';
  const diff=(x,y)=>x.filter(n=>!y.map(lineupName).includes(lineupName(n)));
  return '<div><h3>'+e(event[s].name)+'</h3>'+
   (a&&b?group('New starters',diff(b,a))+group('Projected but not starting',diff(a,b)):'')+
   (b?group('Confirmed XI',b):'')+(a?group('Projected XI',a):'')+'</div>';
 }).join('');
 const rows=revisions.filter(x=>x.forecast?.expected&&Date.parse(x.at)<Date.parse(event.start));
 const after=c&&rows.find(x=>{
  const sheet=lineupState(x.liveData).confirmed;
  if(Date.parse(x.at)<Date.parse(c.at))return false;
  return sheet&&sheet.names.every((t,i)=>key(t)===key(c.names[i]));
 });
 const before=after&&rows.findLast(x=>Date.parse(x.at)<Date.parse(after.at)&&Date.parse(x.at)<Date.parse(c.at));
 const note=conflict?'Conflicting team sheets. Confirmation withheld.':c?'Starting lineups confirmed':p?'Projected starters only. Waiting for both team sheets.':'Waiting for projected or confirmed starters.';
 const trial=c&&data?.lineupEvidence?.confirmed?.estimate;
 const price=n=>pct(n,2)+' / '+(1/n).toFixed(2);
 const rank=n=>n<=10?'Top 10 #'+n:'Outside Top 10 (#'+n+')';
 return '<section class="card card-pad" style="overflow-wrap:anywhere"><h2>Lineup impact</h2><p>'+note+'</p>'+
 [c,p].filter(Boolean).map(x=>'<p class="source-line">'+(x===c?'Confirmed':'Projected')+' &middot; '+sourceLink(x.source)+' &middot; '+stamp(x.at)+'</p>').join('')+
 (c||p?'<details><summary>Starters and changes</summary>'+teams+'<small>Names are compared as published. A missing starter may be on the bench or listed under another name.</small></details>':'')+
 (before?'<p>Forecast revisions around confirmation. Other news can also affect these numbers.</p>'+compare(event,before,after)+
 '<h3>Attack and defence</h3>'+sides.map((s,i)=>{
 const change=k=>[before,after].map(x=>x.forecast.expected[k].toFixed(2)).join(' → ');
 return '<p>'+e(event[s].name)+' &middot; Goals projected '+change(s)+' &middot; Goals allowed '+change(sides[1-i])+'</p>';
 }).join(''):c?'<p>No comparable saved forecasts yet. Confirmation alone does not imply an odds change.</p>':'')+
 (c?impactReview(data?.lineupEvidence?.audit):'')+
 (trial?'<p><strong>No goal before 05:00 · trial only</strong><br>Probability / fair odds<br>Baseline '+price(trial.p)+' → Confirmed XI '+price(trial.q)+'</p>':'')+
 '<p><strong>No goal before 05:00 · daily ranking</strong><br>'+
 (r?.rank?(r.prior?rank(r.prior)+' → ':'')+rank(r.rank)+' · Rank recorded '+stamp(r.changed):'No saved rank')+
 (r?.locked!=null?'<br>Locked Top 10: '+(r.locked?'Included':'Outside'):'')+'</p></section>';
}
