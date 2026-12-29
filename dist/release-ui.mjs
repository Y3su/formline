import {estimate,remaining} from './core/release-eta.mjs';
import {e,ph} from './views.mjs';
import {labels} from './winner-ui.mjs';
import {releaseLabel} from './core/release.mjs';
const names={all:'All eligible games',published:'Published Top 10',locked:'Trial shortlist',shots:'Shot maps only',first:'First forecast',latest:'Latest forecast'};
const when=t=>e(ph(t))+' PHT';
function checks(model,d){
 const r=d.release;
 if(r?.initial)return r.initial;
 if(r?.since)return [];
 if(model==='five'){
  return Object.entries(d.summary??{}).filter(([k,v])=>['all','published','locked'].includes(k)||k==='partial'&&v.n)
   .map(([k,v])=>({name:k==='partial'?'shots':k,n:v.n,days:v.days,pass:v.clear}));
 }
 return ['first','latest'].map(name=>({name,n:d[name].n,days:d[name].days,pass:d[name].review}));
}
function meter(label,n,goal){
 return '<div class="release-meter"><span>'+label+'</span><b>'+n+' / '+goal+'</b><progress aria-label="'+label+'" max="'+goal+'" value="'+Math.min(n,goal)+'"></progress></div>';
}
const groupName=k=>names[k]??k;
function barriers(g,confirm){
 const r=remaining(g,confirm),missing=[];
 if(r.n)missing.push(r.n+' more '+(r.n===1?'match':'matches'));
 if(r.days)missing.push(r.days+' more PHT '+(r.days===1?'date':'dates'));
 const issues=[],byReason=new Map();
 const refs={original:'original model',league:'league average',current:'current model'};
 for(const c of g.checks??[]){
  const why=[];
  if(!c.clear)why.push(c.delta<=0?'no Brier improvement':'Brier gain still uncertain');
  if(!c.lossOK)why.push('higher log loss');
  if(c.hitOK===false)why.push('lower hit rate');
  if(why.length){
   const key=why.join(' and ');
   if(!byReason.has(key))byReason.set(key,[]);
   byReason.get(key).push(refs[c.ref]);
  }
 }
 for(const [reason,models] of byReason){
  const against=models.length===3?'all three baselines':models.join(' and ');
  issues.push(reason[0].toUpperCase()+reason.slice(1)+' vs. '+against+'.');
 }
 if(!g.pass&&!missing.length&&!issues.length)issues.push('Waiting for accuracy checks to pass.');
 return (missing.length?'<p>Needs '+missing.join(' and ')+'.</p>':'')+
  (issues.length?'<p>'+e(issues.join(' '))+'</p>':'');
}
function timing(d,initial,groups){
 const stage=d.release?.stage;
 const t=estimate(initial,groups,stage,d.checked??d.at,d.failed);
 if(t.status==='active')return '';
 const title={accuracy:'Waiting for accuracy gains',sparse:'More results needed',stale:'Waiting for a fresh check'};
 const groupList=a=>a.map(groupName).join(', ');
 const date=t.date?new Date(t.date).toLocaleDateString('en-PH',{month:'short',day:'numeric',year:'numeric',timeZone:'Asia/Manila'}):null;
 const text=t.status==='projected'?'Based on '+(t.first?t.first+' days of testing plus ':'')+t.next+' days of confirmation if all accuracy checks pass. The longest wait is for '+groupList(t.slow)+'.':
 t.status==='accuracy'?'Enough results have arrived for at least one group that still fails accuracy checks. Timing depends on future performance.':
 t.status==='stale'?'The latest report is missing, failed or more than six hours old.':
 'A pace estimate needs results on three completed days for each group.'+(t.unknown?' Waiting for '+groupList(t.unknown)+'.':'');
 return '<div class="release-eta"><span>Estimated promotion · PHT</span><strong>'+e(date??title[t.status])+'</strong><p>'+e(text)+'</p>'+
 '<details data-row="pace-'+e(groups[0]?.name??'empty')+'"><summary>How fast are results arriving?</summary>'+
 initial.map(g=>'<p><b>'+e(groupName(g.name))+'</b> · '+(g.pace?.span?g.pace.n+' matches and '+g.pace.dates+' new kickoff dates in '+g.pace.span+' days':'No completed days on record')+'</p>').join('')+
 '<p>Uses up to 28 completed Philippine days, including quiet days. This assumes the same pace continues. Breaks in play can move the date.</p></details></div>';
}
function cohort(g,initial,active,collection){
 const n=initial?200:50,days=initial?30:7;
 const pending=g.n<n||g.days<days;
 const status=pending?'Collecting results':active?'Monitoring accuracy':g.pass?'Passed':'Accuracy requirement unmet';
 return '<article><strong>'+e(names[g.name]??g.name)+'</strong><small>'+status+'</small>'+
 meter('Matches',g.n,n)+meter('PHT dates',g.days,days)+
 (g.name==='locked'&&collection?'<p>'+e(collection.day)+' PHT · '+collection.locked+'/10 locked, including '+collection.later+' added later. Only verified finals count above.'+(collection.paused?' '+e(collection.paused)+'.':'')+'</p>':'')+(active?'':barriers(g,!initial))+'</article>';
}
export function tracker(lab,report,selected){
 const items=Object.entries(report??{}).filter(([,d])=>d?.first&&d.latest)
  .map(([id,d])=>({id,name:d.label??labels[id]??id,d})).sort((a,b)=>b.d.first.n-a.d.first.n||a.name.localeCompare(b.name));
 if(lab?.summary)items.unshift({id:'five',name:'No goal before 05:00',d:lab});
 if(!items.length)return '<p>Model progress unavailable. Refresh to retry.</p>';
 const {id,d}=items.find(x=>x.id===selected)??items[0];
 const r=d.release,initial=checks(id,d),active=r?.stage==='active',fresh=active||r?.stage==='confirming';
 const groups=fresh?initial.map(g=>r.progress?.find(x=>x.name===g.name)??{name:g.name,n:0,days:0}):initial;
 const title=active?'Monitoring for rollback':r?.stage==='confirming'?'Confirming on new games':r?.stage==='reverted'&&r.from==='confirming'?'Qualification restarted':releaseLabel(r);
 const status=items.filter(x=>x.d.release?.stage==='active').length;
 const events=items.flatMap(x=>(x.d.release?.events??[]).map(a=>({...a,name:x.name}))).sort((a,b)=>b.at.localeCompare(a.at));
 return '<section id="model-progress" class="release-panel" tabindex="-1"><h2>Model progress</h2>'+
 '<p>'+status+' enhanced models active · All recorded dates</p>'+
 (report?.partial||!report||!lab?'<p>Some reports are unavailable. Refresh to retry.</p>':'')+
 '<label>Prediction model<select data-release-model>'+items.map(x=>'<option value="'+e(x.id)+'"'+(x.id===id?' selected':'')+'>'+e(x.name)+(x.id==='five'?'':' · '+x.d.first.n+' graded')+'</option>').join('')+'</select></label>'+
 '<div class="release-state"><b>'+e(title)+'</b><small>'+(d.checked||d.at?'Checked '+when(d.checked??d.at):'Awaiting first check')+'</small></div>'+
 (d.failed?'<p>Feed check failed. Showing saved evidence.</p>':'')+
 (r?.reason?'<p>'+e(r.reason)+'</p>':'')+
 timing(d,initial,groups)+
 '<div class="release-grid">'+groups.map(g=>cohort(g,!fresh,active,d.collection)).join('')+'</div>'+
 (fresh&&!active&&!initial.every(g=>g.pass)?initial.filter(g=>!g.pass).map(g=>'<b>Initial test · '+e(groupName(g.name))+'</b>'+barriers(g,false)).join(''):'')+
 '<p>'+(active?'The previous model runs alongside this one. A worse Brier score, log loss or hit rate on a completed window triggers rollback.':fresh?'Each group needs a lower Brier score without worse log loss or hit rate.':'Each group needs a clear Brier improvement with no worse log loss.'+(id==='five'?'':' Winner hit rate must also hold.')+' Then we check at least 50 new games over seven dates.')+'</p>'+
 '<details data-row="release-history"><summary>Decision history ('+events.length+')</summary>'+
 (events.length?events.map(a=>'<p><strong>'+e(a.name)+'</strong> · '+when(a.at)+'<br>'+e(a.reason)+'</p>').join(''):'<p>No model changes recorded yet.</p>')+'</details></section>';
}

export function unread(events,seen){
 return events.filter(x=>!seen.has(x.id)&&['active','reverted'].includes(x.stage));
}
export function watchChanges(open){
 const key='formline.release.read.v1',box=document.createElement('aside');
 box.className='release-alert';box.hidden=true;box.setAttribute('aria-live','polite');
 document.body.append(box);
 const seen=new Set();
 function load(){try{for(const id of JSON.parse(localStorage.getItem(key)??'[]'))seen.add(id)}catch{}}
 let events=[],pending=false;
 function render(){
  load();
  const list=unread(events,seen),x=list[0];
  if(!x){box.hidden=true;return}
  if(!box.hidden&&box.dataset.event===x.id)return;
  box.dataset.event=x.id;
  box.innerHTML='<b>'+e(x.name)+' · '+(x.stage==='active'?'Enhanced model promoted':'Previous model restored')+'</b>'+
   '<p>'+when(x.at)+(list.length>1?' · '+(list.length-1)+' more':'')+'</p><button>View results</button><button>Dismiss</button>';
  box.hidden=false;
  box.onclick=ev=>{
   if(ev.target.tagName!=='BUTTON')return;
   seen.add(x.id);
   try{localStorage.setItem(key,JSON.stringify([...seen]))}catch{}
   if(ev.target===box.querySelector('button'))open(x.model);
   render();
  };
 }
 async function poll(){
  if(document.hidden||pending)return;
  pending=true;
  try{
   const res=await fetch('/api/picks?winnerTrial=alerts',{cache:'no-store'});
   if(res.ok){const rows=await res.json();if(Array.isArray(rows)){events=rows;render()}}
  }catch{}finally{pending=false}
 }
 addEventListener('storage',e=>{if(e.key===key)render()});
 document.addEventListener('visibilitychange',poll);
 setInterval(poll,120000);poll();
}
