// All probabilities in this module refer to NO goal in seconds 0 through 299.
import {reviewEstimate} from './loss-factors.mjs';
export const schema='opening-ml-1';
export const names=['logistic','bayes','boost','calibration'];
export const clamp=p=>Math.max(.005,Math.min(.995,p));
export const sigmoid=x=>clamp(1/(1+Math.exp(-x)));
export const logit=p=>Math.log(clamp(p)/(1-clamp(p)));
const sum=a=>a.reduce((s,n)=>s+n,0);
export function features(early){
 const a=early?.clubs;
 if(a?.length!==2||!Number.isFinite(early.average))return null;
 const x=[1-early.average,1-(early.base??early.yes)];
 for(const c of a){
  if(!c.n)return null;
  x.push(c.n,c.weight??c.n,c.scoredFirst,c.concededFirst,(c.scoredFirst+c.concededFirst+2)/(c.n+20));
 }
 const press=early.context??[];
 x.push(...[0,1].flatMap(i=>[5,10,20].map((_,j)=>{
  const pair=early.trends?.[i]?.[j];
  return pair?.[1]?pair[0]/pair[1]:x[0];
 })));
 x.push(...Array.from({length:8},(_,i)=>press[i]??0));
 return x.every(Number.isFinite)?x:null;
}
export function context(o,history,event,at,confirmed){
 const time=Date.parse(at),start=Date.parse(event.start);
 const rest=[event.home.id,event.away.id].map(id=>{
  const last=history.find(r=>(r[3]===String(id)||r[4]===String(id))&&Date.parse(r[2])+21600000<time&&(!r[9]||Date.parse(r[9])<=time));
  return last?Math.min(14,(start-Date.parse(last[2]))/86400000):0;
 });
 const p=o.pressure;
 return [...rest,Number(!!p),p?p.pace-o.pair.yes:0,p?p.tactics-p.pace:0,Number(!!(confirmed&&p)),confirmed&&p?p.yes-p.tactics:0,
  p?sum(p.clubs.map(c=>c.shots+c.corners))/Math.max(1,sum(p.clubs.map(c=>c.n))):0];
}
export function predict(model,x){
 const {mean,scale,weights,trees,base,prior,leagueWeight,global,cal}=model;
 const z=weights.slice(1).reduce((s,w,i)=>s+w*(x[i]-mean[i])/scale[i],weights[0]);
 // Empirical Bayes: league rate shrunk towards the pooled rate, then each
 // team's opening rate shrunk towards that league estimate.
 const league=leagueWeight*x[0]+(1-leagueWeight)*global;
 const prob=i=>(x[i]-x[i+2]-x[i+3]+prior*league)/(x[i]+prior);
 return {...(model.review?{review:reviewEstimate(x,model.review)}:{}),logistic:sigmoid(z),bayes:clamp((prob(2)+prob(7))/2),
  boost:sigmoid(trees.reduce((s,[j,t,l,r])=>s+(x[j]<=t?l:r),base)),
  calibration:sigmoid(cal[0]+cal[1]*logit(x[1]))};
}
export function policy(x,p){
 if(!x||Math.min(x[2],x[7])<8)return 'Excluded';
 if(p<.90||Math.min(x[2],x[7])<15)return 'Watchlist';
 return 'Qualified';
}
export function forecastML(v,pack){
 if(!v?.early||!pack||pack.schema!==schema||!(Date.parse(pack.savedAt)<=Date.parse(v.at)))return v;
 const x=features(v.early);
 if(!x)return v;
 const estimates=predict(pack.fit,x),original=1-v.early.yes;
 const active=pack.active;
 const p=active?predict(active.fit,x)[active.name]:original;
 const tier=policy(x,p);
 const ml={estimates,original,originalYes:v.early.yes,method:v.early.method,version:v.early.version,run:pack.savedAt,active:active?.name??'original',tier,filter:!!pack.filter};
 return {...v,ml,early:{...v.early,yes:active?1-p:v.early.yes,...(active?{method:'Validated '+active.name,version:active.run}:{})}};
}
export function gate(rows,method){
 if(rows.length<200)return false;
 const checks=gateDetails(rows,method);
 return checks.length===3&&checks.every(c=>c.days>=30&&c.clear&&c.lossOK);
}
export function gateDetails(rows,method){
 // Paired comparison, clustered by PHT day. Test only forecasts published before kickoff.
 const days=Object.values(Object.groupBy(rows,r=>r.day));
 if(days.length<2)return [];
 const loss=(p,y)=>-Math.log(y?clamp(p):1-clamp(p));
 return ['original','league','current'].map(ref=>{
  const diff=r=>(r[ref]-r.y)**2-(r[method]-r.y)**2;
  const delta=sum(rows.map(diff))/rows.length;
  const se=Math.sqrt(sum(days.map(d=>sum(d.map(r=>diff(r)-delta))**2))*days.length/(days.length-1))/rows.length;
  return {ref,days:days.length,delta,clear:delta>2.58*se,lossOK:sum(rows.map(r=>loss(r[method],r.y)-loss(r[ref],r.y)))<=0};
 });
}
