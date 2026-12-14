import {sigmoid,logit,clamp,names,predict} from '../dist/core/five-ml.mjs';
const sum=a=>a.reduce((s,x)=>s+x,0),avg=a=>sum(a)/a.length;
const dot=(a,b)=>a.reduce((s,x,j)=>s+x*b[j],0);
// Ridge logistic regression, no penalty on the intercept. Never standardize
// from the test period. Constant (including unavailable) features stay neutral.
function logistic(x,y,base){
 const mean=x[0].map((_,j)=>avg(x.map(r=>r[j])));
 const scale=mean.map((m,j)=>Math.max(1e-6,Math.sqrt(avg(x.map(r=>(r[j]-m)**2)))));
 const z=x.map(r=>[1,...r.map((v,j)=>(v-mean[j])/scale[j])]);
 const w=[base,...mean.map(()=>0)];
 for(let it=0;it<160;it++){
  const grad=w.map(()=>0);
  for(let i=0;i<z.length;i++){
   const d=y[i]-sigmoid(dot(z[i],w));
   for(let j=0;j<w.length;j++)grad[j]+=d*z[i][j];
  }
  for(let j=0;j<w.length;j++)w[j]+=.32*(grad[j]/z.length-(j?.055*w[j]:0));
 }
 return {weights:w,mean,scale};
}
function boosted(x,y,base){
 const z=x.map(()=>base),trees=[];
 const order=x[0].map((_,j)=>x.map((_,i)=>i).sort((a,b)=>x[a][j]-x[b][j]));
 const min=Math.max(30,Math.floor(x.length*.05));
 for(let t=0;t<32;t++){
  const p=z.map(sigmoid),d=p.map((v,i)=>y[i]-v),h=p.map(v=>v*(1-v));
  const D=sum(d),H=sum(h);
  let best=0,tree;
  order.forEach((ids,j)=>{
   let l=0,a=0;
   for(let i=0;i<ids.length-min;i++){
    const k=ids[i];
    l+=d[k];a+=h[k];
    if(i+1<min||x[k][j]===x[ids[i+1]][j])continue;
    const r=D-l,L=l/(a+12),R=r/(H-a+12),gain=l*L+r*R-D*D/(H+12);
    if(gain>best){best=gain;tree=[j,x[k][j],.09*L,.09*R]}
   }
  });
  if(!tree)break;
  trees.push(tree);
  const [j,threshold,l,r]=tree;
  x.forEach((row,i)=>z[i]+=row[j]<=threshold?l:r);
 }
 return trees;
}
export function fit(rows){
 if(rows.length<100)throw Error('Insufficient training data');
 const x=rows.map(r=>r.x),y=rows.map(r=>r.y);
 const global=clamp(avg(y)),base=logit(global);
 const cal=logistic(x.map(r=>[logit(r[1])]),y,base);
 const slope=cal.weights[1]/cal.scale[0];
 // Estimate pooling strength using an inner, later time block.
 const boundary=rows[Math.floor(.8*rows.length)].at;
 const train=rows.filter(r=>r.available<Date.parse(boundary)),hold=rows.filter(r=>r.at>=boundary);
 const pooled=train.length?avg(train.map(r=>r.y)):.9;
 let prior=48,leagueWeight=.5,best=Infinity;
 for(const k of [12,36,96,240])for(const w of [0,.25,.5,.75,1]){
  const error=sum(hold.map(({x,y})=>{
   const league=w*x[0]+(1-w)*pooled;
   const no=i=>(x[i]-x[i+2]-x[i+3]+k*league)/(x[i]+k);
   return ((no(2)+no(7))/2-y)**2;
  }));
  if(error<best){prior=k;leagueWeight=w;best=error}
 }
 return {...logistic(x,y,base),global,base,prior,leagueWeight,trees:boosted(x,y,base),cal:[cal.weights[0]-slope*cal.mean[0],slope]};
}
export function scores(rows){
 if(!rows.length)return {};
 return Object.fromEntries(['league','original','current',...names].map(name=>[name,{
  n:rows.length,hit:avg(rows.map(r=>r.y)),mean:avg(rows.map(r=>r[name])),
  brier:avg(rows.map(r=>(r[name]-r.y)**2)),log:avg(rows.map(r=>-Math.log(r.y?clamp(r[name]):1-clamp(r[name]))))
 }]));
}
export function replay(rows){
 const days=[...new Set(rows.map(r=>r.at.slice(0,10)))].sort();
 const out=[];
 for(let i=2;i<6;i++){
  const lo=days[Math.floor(days.length*i/6)],hi=days[Math.floor(days.length*(i+1)/6)]??'9999';
  const train=rows.filter(r=>r.available<Date.parse(lo));
  if(train.length<100)continue;
  const model=fit(train);
  for(const r of rows)if(r.at>=lo&&r.at<hi)out.push({...r,...predict(model,r.x)});
 }
 return scores(out);
}
