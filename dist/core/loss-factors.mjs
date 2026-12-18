// Fixed before evaluating the challenger. Only inputs saved before kickoff belong here.
export const labels={
 thin:'Fewer than 15 matches for a team',
 trend:'Early goals in at least 2 of a team’s last 5 games',
 exposure:'One team conceded first early in at least 15% of its games',
 attack:'One team scored first early in at least 15% of its games',
 aggressive:'Opening pressure raised early risk by at least 0.5 pp',
 shape:'Formation raised early risk by at least 0.2 pp',
 personnel:'Confirmed starters raised early risk by at least 0.2 pp',
 rest:'Under 3 days of rest',
 stretch:'No-goal estimate at least 2 pp above league rate',
 noPressure:'Opening pressure data unavailable',
 noXI:'No confirmed XI adjustment',
 average:'Team history unavailable'
};
export function flags(x){
 if(!x)return ['average'];
 const out=[];
 const mark=(key,on)=>{if(on)out.push(key)};
 mark('thin',Math.min(x[2],x[7])<15);
 mark('trend',[12,15].some(j=>x[j]<=.6&&x[j-10]>=5));
 mark('exposure',[2,7].some(j=>x[j]>=8&&x[j+3]/x[j]>=.15));
 mark('attack',[2,7].some(j=>x[j]>=8&&x[j+2]/x[j]>=.15));
 mark('aggressive',x[20]&&x[21]>=.005);
 mark('shape',x[20]&&x[22]>=.002);
 mark('personnel',x[23]&&x[24]>=.002);
 mark('rest',[18,19].some(j=>x[j]>0&&x[j]<3));
 mark('stretch',x[1]-x[0]>=.02);
 mark('noPressure',!x[20]);mark('noXI',!x[23]);
 return out;
}
// Learn signed probability errors on both wins and losses. Pool sparse groups
// toward zero and average overlapping signals rather than adding penalties.
export function fitReview(rows){
 const stats={};
 for(const r of rows){
  if(!r.x)continue;
  for(const k of ['base',...flags(r.x)]){
   const s=stats[k]??={n:0,sum:0};
   s.n++;s.sum+=r.y-r.x[1];
  }
 }
 return Object.fromEntries(Object.entries(stats).map(([k,s])=>[k,s.sum/(s.n+40)]));
}
export function reviewEstimate(x,fit){
 const keys=['base',...flags(x)];
 const delta=keys.reduce((s,k)=>s+(fit[k]??0),0)/keys.length;
 return Math.max(.005,Math.min(.995,x[1]+Math.max(-.04,Math.min(.04,delta))));
}
