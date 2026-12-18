import {e} from './views.mjs';

const pct=p=>(100*p).toFixed(2)+'%';
const stamp=t=>new Date(t).toLocaleString('en-PH',{timeZone:'Asia/Manila',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'})+' PHT';
const elapsed=n=>[Math.floor(n/60),Math.floor(n%60)].map(v=>String(v).padStart(2,'0')).join(':');
const link=(url,text)=>/^https:\/\//.test(url)?'<a href="'+e(url)+'" target="_blank" rel="noopener noreferrer">'+e(text)+'</a>':'';
export function verdict(x,now=Date.now()){
 if(x.y==null)return Date.parse(x.start)>now?'Upcoming. The match has not started.':'Ungraded. Waiting for a verified result and goal clock.';
 const timed=Number.isFinite(x.seconds)&&x.seconds>=0;
 if(timed&&(x.seconds<300)!==(x.y===0))return 'The saved grade and goal clock disagree. Check the result source.';
 if(x.y===0)return timed?'Lost. The first goal came at '+elapsed(x.seconds)+', before 05:00.':'Lost. A goal was recorded before 05:00. The exact time is unavailable.';
 if(timed)return 'Won. The first goal came at '+elapsed(x.seconds)+(x.seconds===300?', exactly at the cutoff.':', after 05:00.');
 return x.score?.every(n=>n===0)?'Won. The match finished 0–0.':'Won. Neither side scored before 05:00.';
}

export function dailyReview(x,lock,game){
 const g=game?.id===x.id&&Date.parse(game.start)===Date.parse(x.start)?game:null;
 const history=(g?.history??[]).filter(v=>Number.isFinite(v.early?.yes)&&Date.parse(v.at)<Date.parse(x.start))
  .sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
 const first=history[0],latest=history.at(-1);
 const locked=history.findLast(v=>Date.parse(v.at)<=Date.parse(lock)&&Math.abs(1-v.early.yes-x.p)<1e-7);
 const line=(label,p,t)=>'<p><b>'+label+'</b> · '+pct(p)+' no goal · Fair '+(1/p).toFixed(2)+'<br><small>'+stamp(t)+'</small></p>';
 const evidence=v=>{
  const o=v.early;
  return '<p>'+e(o.method??'Saved forecast')+' · '+(v.confirmed?'Lineups confirmed':'Lineups unconfirmed')+
   (Number.isFinite(o.noGoals)&&o.sample?' · '+o.noGoals+' of '+o.sample+' reference games reached 05:00 without a goal':'')+'.</p>'+
   (o.clubs??[]).map((c,i)=>'<p><b>'+e(i?x.away:x.home)+'</b> · Scored first '+c.scoredFirst+' times and conceded first '+c.concededFirst+' times before 05:00 in '+c.n+' games.</p>').join('');
 };
 const result=g?.result;
 const verified=x.y!=null&&result?.clock&&result.status==='Final'&&result.early===(x.y===0)&&
   result.score?.join()===x.score?.join()&&result.seconds===x.seconds;
 return '<div class="record-review"><p><b>'+e(verdict(x))+'</b></p>'+
 '<p>Formline counts goals from 00:00 through 04:59. A goal at 05:00 falls outside the window.</p>'+
 (first&&Date.parse(first.at)<=Date.parse(lock)?line('First published',1-first.early.yes,first.at)+evidence(first):'<p>First publication unavailable.</p>')+
 line('Daily lock',x.p,lock)+'<p>Chance of an early goal at lock · '+pct(1-x.p)+'</p>'+
 (locked&&locked!==first?'<b>Inputs at lock</b>'+evidence(locked):'')+
 (latest&&Date.parse(latest.at)>Date.parse(lock)?line('Latest pregame',1-latest.early.yes,latest.at):'')+
 '<p>The daily record uses the locked forecast. The grade follows Formline’s clock and does not confirm sportsbook settlement.</p>'+
 '<p>'+[link(g?.source,'Fixture source'),verified?link(result.source,'Result source'):''].filter(Boolean).join(' · ')+'</p></div>';
}
