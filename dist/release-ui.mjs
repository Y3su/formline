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
function cohort(g,initial,active){
 const n=initial?200:50,days=initial?30:7;
 const pending=g.n<n||g.days<days;
 const status=pending?'Collecting results':active?'Monitoring accuracy':g.pass?'Passed':'Accuracy requirement unmet';
 return '<article><strong>'+e(names[g.name]??g.name)+'</strong><small>'+status+'</small>'+
 meter('Matches',g.n,n)+meter('PHT dates',g.days,days)+'</article>';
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
 '<div class="release-grid">'+groups.map(g=>cohort(g,!fresh,active)).join('')+'</div>'+
 (fresh&&!active&&!initial.every(g=>g.pass)?'<p>One or more original accuracy checks no longer pass.</p>':'')+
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
