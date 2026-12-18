import {clockData} from '../dist/core/clock-data.mjs';
import {indexHistory} from '../dist/core/early-matchup.mjs';
import {firstGoalPair} from '../dist/core/first-goal.mjs';
import {openingPressure} from '../dist/core/pressure.mjs';
import styles from '../dist/data/early-style.json' with {type:'json'};
import {context,features,schema} from '../dist/core/five-ml.mjs';
import {fit,replay,scores} from './fit-five.mjs';
import {formline} from './refresh-service.mjs';

function archive(cutoff){
 const rows=[];
 for(const [code,history] of Object.entries(indexHistory(clockData))){
  for(const [id,season,start,home,away,goals,phase,,,known] of history){
   const available=Math.max(Date.parse(start)+21600000,known?Date.parse(known):0);
   if(!(available<=cutoff))continue;
   const at=new Date(Date.parse(start)-5400000).toISOString(),fixture={season,start,phase,home,away};
   const pair=firstGoalPair(history,fixture,at);
   if(!pair)continue;
   const trends=[home,away].map(team=>{
    const games=history.filter(r=>r[6]===phase&&(r[3]===team||r[4]===team)&&Date.parse(r[2])+21600000<Date.parse(at)&&(!r[9]||Date.parse(r[9])<=Date.parse(at)));
    return [5,10,20].map(n=>[games.slice(0,n).filter(r=>!r[5].length).length,Math.min(n,games.length)]);
   });
   const pressure=openingPressure((styles[code]??[]).filter(r=>Date.parse(r.seen)<=Date.parse(at)),fixture,at,pair);
   const x=features({...pair,trends,context:context({pair,pressure},history,{start,home:{id:home},away:{id:away}},at,false)});
   if(x)rows.push({key:code+':'+id,at,start,available,x,y:Number(!goals.length),league:x[0],original:x[1],current:x[1]});
  }
 }
 return rows;
}
const online=process.argv.includes('--publish');
if(online&&!process.env.SITE_ACCESS)throw Error('Missing site access');
const api=formline(process.env.SITE_ACCESS);
const data=online?await api.training():{rows:[],cutoff:new Date().toISOString()};
const cutoff=Date.parse(data.cutoff);
if(!Array.isArray(data.rows)||!Number.isFinite(cutoff))throw Error('Training endpoint unavailable');
const archived=archive(cutoff),live=data.rows;
const unique=new Map([...archived,...live].map(r=>[r.key,r]));
const rows=[...unique.values()].sort((a,b)=>a.at.localeCompare(b.at));
const forward=live.filter(r=>r.run);
const report={n:rows.length,live:live.length,xi:rows.filter(r=>r.x[23]).length,pressure:rows.filter(r=>r.x[20]).length,
 replay:replay(archived.sort((a,b)=>a.at.localeCompare(b.at))),forward:scores(forward),locked:scores(forward.filter(r=>r.fixed))};
const job={schema,cutoff:data.cutoff,fit:fit(rows),report};
console.log('Training evaluation',JSON.stringify(report));
if(online){
 const saved=await api.training(job);
 const check=await api.training();
 if(!saved.savedAt||saved.savedAt!==check.savedAt)throw Error('Model publication not verified');
 if(saved.review){
  if(check.review?.trained!==saved.review.trained||check.review?.paired!==saved.review.paired)throw Error('Lock adjustment readback failed');
  console.log('Verified lock adjustment',saved.review.trained,'training games',saved.review.paired,'prospective Top 10 comparisons');
 }
 console.log('Training verified',saved.savedAt,'active',saved.active,'live comparisons',forward.length);
}
