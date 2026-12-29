const day=86400000;
const pht=t=>Math.floor((Date.parse(t)+28800000)/day);
// Count a kickoff date once, when the first eligible final arrives.
export function pace(rows,at){
 const end=pht(at),first=new Map(),days=[];
 for(const r of rows){
  const d=pht(r.settled),kick=pht(r.start);
  if(!Number.isFinite(d)||!Number.isFinite(kick)||d>=end||d<kick)continue;
  days.push(d);
  first.set(kick,Math.min(first.get(kick)??d,d));
 }
 const from=Math.max(end-28,days.reduce((min,d)=>Math.min(min,d),end));
 const recent=days.filter(d=>d>=from);
 return {span:end-from,n:recent.length,dates:[...first.values()].filter(d=>d>=from).length,
  collectionDays:new Set(recent).size,asOf:end};
}
export function remaining(g,confirm){
 return {n:Math.max(0,(confirm?50:200)-g.n),days:Math.max(0,(confirm?7:30)-g.days)};
}
function duration(g,rate,confirm){
 const {n,days}=remaining(g,confirm);
 if(!n&&!days)return 0;
 if(!rate||rate.collectionDays<3||!rate.n||!rate.dates)return null;
 return Math.ceil(Math.max(n*rate.span/rate.n,days*rate.span/rate.dates,days));
}
export function estimate(initial,groups,stage,checked,failed,now=Date.now()){
 if(stage==='active')return {status:'active'};
 if(failed||!checked||!Number.isFinite(Date.parse(checked))||now-Date.parse(checked)>6*3600000)return {status:'stale'};
 const confirming=stage==='confirming';
 const full=(g,f)=>{const r=remaining(g,f);return !r.n&&!r.days&&!g.pass};
 if(initial.some(g=>full(g,false))||confirming&&groups.some(g=>full(g,true)))return {status:'accuracy'};
 if(!initial.length)return {status:'sparse'};
 const waits=initial.map(g=>{
  const fresh=groups.find(x=>x.name===g.name);
  return {name:g.name,first:confirming?0:duration(g,g.pace,false),
   next:duration(confirming&&fresh?fresh:{n:0,days:0},g.pace,true)};
 });
 const unknown=waits.filter(w=>w.first===null||w.next===null);
 if(unknown.length)return {status:'sparse',unknown:unknown.map(w=>w.name)};
 // Confirmation begins only after every initial group qualifies.
 const first=Math.max(...waits.map(w=>w.first)),next=Math.max(...waits.map(w=>w.next));
 const slow=waits.filter(w=>first?w.first===first:w.next===next).map(w=>w.name);
 return {status:'projected',first,next,slow,date:new Date((pht(checked)+first+next)*day).toISOString().slice(0,10)};
}
