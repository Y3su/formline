import {scoreTable} from './soccer.mjs';
export const dayKey=t=>new Date(+new Date(t)+28800000).toISOString().slice(0,10);
export const markets={five:'Goal before 05:00',h2h:'Match winner',double:'Double chance',dnb:'Draw no bet',btts:'Both teams to score',total:'Total goals',first:'First team to score',half:'First-half goals',home:'Home goals',away:'Away goals',cleanHome:'Home clean sheet',cleanAway:'Away clean sheet'};
export const version='Soccer results v1';
const sum=a=>a.reduce((s,x)=>s+x,0);
export const latest=g=>g.history.at(-1);
export const key=m=>[m.market,m.line??'',m.side].join('/');
export const fair=m=>(1-(m.push||0))/m.p;
export const money=(m,price)=>m.p*price+(m.push||0)-1;
export function label(g,m){
 const {market:k,line:l,side:s}=m;
 const team=g[s];
 if(k==='five')return s==='no'?'No goal before 05:00':'Goal before 05:00';
 if(k==='h2h')return team?team+' to win':'Draw';
 if(k==='double')return s==='either'?'Either team wins':team+' or draw';
 if(k==='first')return team?team+' scores first':'No goal';
 if(k==='dnb')return team+' • draw no bet';
 if(k==='btts')return s==='yes'?'Both teams to score':'Both teams to score — No';
 if(k.startsWith('clean'))return g[k==='cleanHome'?'home':'away']+' clean sheet — '+(s==='yes'?'Yes':'No');
 return (s==='over'?'Over ':'Under ')+l+' '+({total:'goals',half:'first-half goals'}[k]??g[k]+' goals');
}
export function selections(v){
 const list=[];
 function put(market,side,p,line,push){
  if(p>0&&p<1)list.push({market,side,p,line,push});
 }
 const binary=(k,p)=>{put(k,'yes',p);put(k,'no',1-p)};
 if(v.early)binary('five',v.early.yes);
 if(!v.expected)return list;
 const {home:h,away:a}=v.expected;
 const {probability:w,btts,totals}=scoreTable(h,a);
 for(const side of ['home','away','draw'])put('h2h',side,(v.winner??w)[side]);
 for(const side of ['home','away']){
  put('dnb',side,w[side],undefined,w.draw);
  put('double',side,w[side]+w.draw);
  put('first',side,(1-totals[0])*v.expected[side]/(h+a));
 }
 put('first','none',totals[0]);put('double','either',1-w.draw);
 binary('btts',btts);binary('cleanHome',Math.exp(-a));binary('cleanAway',Math.exp(-h));
 for(const k of ['total','home','away','half']){
  const rate=k==='total'?a+h:k==='half'?(a+h)*v.halfShare:v.expected[k];
  if(!(rate>0))continue;
  let mass=Math.exp(-rate),cdf=0;
  for(let i=0;i<(k==='total'?4:2);i++){
   cdf+=mass;
   put(k,'under',cdf,i+.5);put(k,'over',1-cdf,i+.5);
   mass*=rate/(i+1);
  }
 }
 return list;
}
export function quoteFor(v,m,now){
 const q=v.quotes?.find(q=>q.market===m.market&&q.line===m.line&&q.rule===(m.market==='five'?'elapsed_lt_300':m.market==='half'?'first_half':'90_min'));
 const d=q?.prices?.[m.side];
 if(!q||!(d>1)||!Number.isFinite(d))return null;
 const all=selections(v).filter(z=>z.market===m.market&&z.line===m.line);
 if(all.length<2||all.length!==Object.keys(q.prices).length||all.some(z=>!(q.prices[z.side]>1)))return null;
 const age=now-Date.parse(q.observedAt);
 const active=q.status==='observed'&&age>=0&&age<=10*60000;
 return {d,source:q.sourceUrl,at:q.observedAt,status:active?'active':q.status==='suspended'?'suspended':'stale',
  ev:active?money(m,d):null,implied:m.market==='double'?null:1/d/sum(Object.values(q.prices).map(d=>1/d))};
}
export function grade(g,m){
 const r=g.result;
 if(!r)return Date.parse(g.start)>Date.now()?'Upcoming':'Awaiting confirmation';
 if(r.status!=='Final')return r.status;
 const [h,a]=r.score,win=h===a?'draw':h>a?'home':'away',k=m.market,s=m.side;
 if(k==='dnb'&&h===a)return 'Push';
 if((k==='five'||k==='first')&&!r.clock||k==='half'&&r.half==null)return 'Settlement unverified';
 const flags={five:r.early,btts:h*a>0,cleanHome:a===0,cleanAway:h===0};
 const value={total:h+a,home:h,away:a,half:r.half}[k];
 const hit=k==='h2h'||k==='dnb'?win===s:k==='double'?s==='either'?win!=='draw':win===s||win==='draw':
 k==='first'?r.first===s:Object.hasOwn(flags,k)?flags[k]===(s==='yes'):s==='over'?value>m.line:value<m.line;
 return hit?'Won':'Lost';
}
export function metrics(list){
 let n=0,w=0,b=0,ll=0,p=0,stake=0,profit=0,peak=0,dd=0,prices=0,pushes=0;
 for(const {g,m,q} of [...list].sort((x,y)=>Date.parse(x.g.start)-Date.parse(y.g.start))){
  const result=grade(g,m);
  if(result==='Push'){pushes++;if(q?.status==='active'){stake++;prices+=q.d}continue}
  if(!['Won','Lost'].includes(result))continue;
  const y=Number(result==='Won'),prob=m.p/(1-(m.push||0));
  n++;w+=y;p+=prob;b+=(prob-y)**2;ll-=Math.log(Math.max(1e-9,y?prob:1-prob));
  if(q?.status==='active'){
   stake++;prices+=q.d;profit+=y*q.d-1;peak=Math.max(peak,profit);dd=Math.max(dd,peak-profit);
  }
 }
 return {n,w,losses:n-w,pushes,hit:w/n,mean:p/n,brier:b/n,log:ll/n,stake,roi:profit/stake,odds:prices/stake,dd:stake?dd:NaN};
}
export function rows(g,v=latest(g),now=Date.now()){
 return selections(v).map(m=>({g,v,m,q:quoteFor(v,m,now),id:g.id+'|'+key(m)}));
}
export const byProb=(a,b)=>b.m.p-a.m.p||a.g.start.localeCompare(b.g.start)||a.id.localeCompare(b.id);
export function ranks(games,now=Date.now()){
 const groups=new Map();
 for(const g of games){
  if(g.result||Date.parse(g.start)<=now||g.missing)continue;
  for(const r of rows(g,latest(g),now)){
   const k=dayKey(g.start)+'/'+r.m.market+'/'+r.m.side+'/'+(r.m.line??'');
   if(!groups.has(k))groups.set(k,[]);
   groups.get(k).push(r);
  }
 }
 return [...groups.values()].flatMap(a=>a.sort(byProb).map((r,i)=>({...r,rank:i+1})));
}
export function groupBy(list,fn){
 const map=new Map();
 for(const r of list){const k=fn(r);if(!map.has(k))map.set(k,[]);map.get(k).push(r)}
 return [...map];
}
export function pastRows(games){
 return games.flatMap(g=>rows(g,latest(g),Date.parse(latest(g).at)).map(r=>({...r,rank:key(r.m)==='five//no'?g.fixed?.rank:g.ranks?.at(-1)?.[key(r.m)]})));
}
// Prequential calibration. Teams in simultaneous games see identical prior evidence.
// Shrink towards previously settled outcomes. Evaluate one selection per match per market.
export function challenger(list){
 const a=[...list].filter(r=>['Won','Lost'].includes(grade(r.g,r.m))&&r.g.result.at)
  .sort((x,y)=>Date.parse(x.v.at)-Date.parse(y.v.at));
 const diffs=[];let brier=0,alt=0,log=0,altLog=0;
 for(const r of a){
  const prior=a.filter(x=>Date.parse(x.g.result.at)<Date.parse(r.v.at));
  if(prior.length<30)continue;
  const prob=x=>x.m.p/(1-(x.m.push||0));
  const hit=x=>Number(grade(x.g,x.m)==='Won');
  const p=prob(r),y=hit(r),candidate=Math.min(.999,Math.max(.001,p+sum(prior.map(x=>hit(x)-prob(x)))/(prior.length+100)));
  const diff=(p-y)**2-(candidate-y)**2;
  diffs.push(diff);brier+=(p-y)**2;alt+=(candidate-y)**2;
  const loss=x=>-Math.log(Math.max(.000001,y?x:1-x));
  log+=loss(p);altLog+=loss(candidate);
 }
 const n=diffs.length,mean=sum(diffs)/n,se=Math.sqrt(sum(diffs.map(x=>(x-mean)**2))/(n*(n-1)));
 return {n,brier:brier/n,alt:alt/n,log:log/n,altLog:altLog/n,review:n>=200&&mean>1.96*se&&altLog<=log};
}

export function dayResults(list,day){
 const selections=day==null?list:list.filter(r=>dayKey(r.g.start)===day);
 return {selections,count:new Set(selections.map(r=>r.g.id)).size,stats:metrics(selections)};
}
