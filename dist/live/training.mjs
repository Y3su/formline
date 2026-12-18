import {lockedReviews} from '../core/loss-review.mjs';
import {fitReview} from '../core/loss-factors.mjs';
import {gate,names,schema} from '../core/five-ml.mjs';
import {auditRows,attachDaily,atTime} from '../core/daily-five.mjs';

export const modelKey='soccer-picks/v1/ml/latest';
export const status=p=>p&&({savedAt:p.savedAt,active:p.active?.name??'original',report:p.report,progress:p.progress,review:p.review});
const reply=(data,code=200)=>Response.json(data,{status:code,headers:{'Cache-Control':'no-store'}});
export function valid(job,now){
 const vector=(x,n)=>Array.isArray(x)&&x.length===n&&x.every(v=>Number.isFinite(v)&&Math.abs(v)<1e7);
 const m=job?.fit,r=job?.report;
 const age=now-Date.parse(job?.cutoff);
 return !!(job?.schema===schema&&age>=0&&age<1800000&&m&&Number.isInteger(r?.n)&&r.n>=100&&
  ['live','xi','pressure'].every(k=>Number.isInteger(r[k])&&r[k]>=0&&r[k]<=r.n)&&
  ['forward','locked','replay'].every(k=>r[k]&&Object.entries(r[k]).every(([name,s])=>
   [...names,'league','current','original'].includes(name)&&Number.isInteger(s?.n)&&s.n>0&&vector([s.hit,s.mean,s.brier,s.log],4)))&&
  names.every(n=>r.replay[n])&&vector(m.weights,27)&&vector(m.scale,26)&&m.scale.every(v=>v>0)&&vector(m.mean,26)&&
  vector(m.cal,2)&&vector([m.base,m.global,m.prior,m.leagueWeight],4)&&m.prior>0&&m.global>0&&m.global<1&&m.leagueWeight>=0&&m.leagueWeight<=1&&
  Array.isArray(m.trees)&&m.trees.length<=32&&m.trees.every(t=>vector(t,4)&&Number.isInteger(t[0])&&t[0]>=0&&t[0]<26));
}
export function promote(prev,fit,games,rows,savedAt){
 const after=prev?.active?.run??'';
 const forward=rows.filter(r=>r.run>after);
 const locked=auditRows(games.filter(g=>g.fixed&&!g.fixed.reconstructed&&atTime(g,g.fixed.at)).map(g=>({...g,history:[atTime(g,g.fixed.at)]})),Date.parse(savedAt)).filter(r=>r.run>after);
 const loss=k=>forward.reduce((a,r)=>a+(r[k]-r.y)**2,0);
 const comparable=a=>a.filter(r=>Number.isFinite(r.review));
 const reviewReady=fit.review&&gate(comparable(forward),'review')&&gate(comparable(locked),'review');
 const winner=reviewReady?'review':names.filter(k=>gate(forward,k)&&gate(locked,k)).sort((a,b)=>loss(a)-loss(b))[0];
 const progress={n:forward.length,locked:locked.length,days:new Set(locked.map(r=>r.day)).size};
 return {progress,active:winner?{fit,name:winner,run:savedAt}:prev?.active??null};
}
export async function training(request,bucket,games,log){
 if(request.headers.has('Origin'))return reply({error:'Private job required'},403);
 const object=await bucket.get(modelKey),prev=await object?.json();
 const now=Date.now(),savedAt=new Date(now).toISOString();
 attachDaily(games,log,now);
 const rows=auditRows(games,now);
 if(request.method==='GET')return reply({rows,savedAt:prev?.savedAt,review:prev?.review,cutoff:savedAt});
 if(request.method!=='POST'||!request.headers.get('content-type')?.startsWith('application/json'))return reply({},405);
 const body=await request.text();
 if(body.length>24000)return reply({},413);
 let job;
 try{job=JSON.parse(body)}catch{return reply({},400)}
 if(!valid(job,now))return reply({error:'Invalid candidate'},400);
 if(prev&&Date.parse(prev.cutoff)>=Date.parse(job.cutoff))return reply({},409);
 const {fit,report,schema,cutoff}=job;
 // Fit using only verified outcomes already available at the runner's cutoff.
 const field=lockedReviews(games,log,Date.parse(cutoff)).filter(r=>r.x);
 delete fit.review;
 if(field.length)fit.review=fitReview(field);
 const pairs=games.filter(g=>g.fixed&&!g.fixed.reconstructed).flatMap(g=>{
  const v=atTime(g,g.fixed.at);
  return v?auditRows([{...g,history:[v]}],now).filter(r=>Number.isFinite(r.review)):[];
 });
 const brier=k=>pairs.length?pairs.reduce((s,r)=>s+(r[k]-r.y)**2,0)/pairs.length:null;
 const review={trained:field.length,losses:field.filter(r=>!r.y).length,paired:pairs.length,dates:new Set(pairs.map(r=>r.day)).size,
  candidate:brier('review'),current:brier('current')};
 const pack={review,fit,report,schema,cutoff,savedAt,...promote(prev,fit,games,rows,savedAt)};
 const raw=JSON.stringify(pack);
 await bucket.put('soccer-picks/v1/ml/runs/'+savedAt,raw,{onlyIf:{etagDoesNotMatch:'*'}});
 if(!await bucket.put(modelKey,raw,{onlyIf:object?{etagMatches:object.etag}:{etagDoesNotMatch:'*'}}))return reply({},409);
 return reply(status(pack));
}
