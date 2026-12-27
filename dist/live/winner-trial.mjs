import {createEngine} from '../core/engine.mjs';
import {compare,measure,leagues,version} from '../core/winner-trial.mjs';
import {competitions,normalizeBoard,readJson} from './feed.mjs';
const key=l=>'research/'+version+'/'+l;
const get=async(b,l)=>await (await b.get(key(l)))?.json()??{rows:{}};
const ms=Date.parse;
async function change(bucket,league,fn){
 for(let n=0;n<4;n++){
  const prev=await bucket.get(key(league)),doc=await prev?.json()??{rows:{}};
  if(!fn(doc))return;
  if(await bucket.put(key(league),JSON.stringify(doc),{onlyIf:prev?{etagMatches:prev.etag}:{etagDoesNotMatch:'*'}}))return;
 }
 throw Error('Concurrent winner archive');
}
export async function captureWinner(bucket,data){
 const {event:e,history,updates,checkedAt}=data;
 if(!bucket||!leagues.includes(e?.league)||data.stopped||e.result||!(ms(checkedAt)<ms(e.start)&&ms(checkedAt)<=Date.now()&&Date.now()<ms(e.start)))return false;
 const engine=createEngine({events:[e,...history],updates,leagues:data.leagues});
 const forecast=compare(engine,e,checkedAt);
 const id=[e.providerId,e.start,e.home.id,e.away.id].join('/');
 await change(bucket,e.league,doc=>{
  if(Date.now()>=ms(e.start))return false;
  const r=doc.rows[id]??={id,provider:e.providerId,start:e.start,home:e.home.name,away:e.away.name,
   teams:[e.home.id,e.away.id],source:e.source?.url,first:forecast,latest:forecast};
  if(ms(checkedAt)>=ms(r.latest.at))r.latest=forecast;
  if(ms(checkedAt)<ms(r.first.at))r.first=forecast;
  return true;
 });
 return true;
}
export function settleWinner(l,r,data,url,now){
 if(!(ms(r.latest.at)<ms(r.start)&&ms(r.start)<now))return;
 let scores;
 if(l==='ATP'||l==='WTA'){
  const game=normalizeBoard(l,data,url,now).find(e=>e.providerId===r.provider&&e.start===r.start&&
   e.home.id===r.teams[0]&&e.away.id===r.teams[1]&&e.result);
  if(!game)return;
  scores=[game.result.home,game.result.away];
 }else{
  if(!data.leagues?.some(x=>x.slug===competitions[l].split('/')[1]))return;
  const c=data.events?.flatMap(e=>e.competitions??[]).find(x=>String(x.id)===r.provider&&ms(x.date)===ms(r.start));
  if(!c?.status?.type?.completed||!['STATUS_FINAL','STATUS_FULL_TIME','STATUS_FINAL_OVERTIME'].includes(c.status.type.name))return;
  if(l==='EPL'&&(c.status.period>2||/extra time|penalt/i.test(c.status.type.detail??'')))return;
  const teams=['home','away'].map(s=>c.competitors.find(p=>p.homeAway===s));
  if(teams.some((p,i)=>!p||String(p.team?.id)!==r.teams[i]||!/^\d+$/.test(String(p.score))))return;
  scores=teams.map(t=>Number(t.score));
 }
 const y=scores[0]===scores[1]?'draw':scores[0]>scores[1]?'home':'away';
 if(!Object.hasOwn(r.first.base,y))return;
 return {y,scores,source:url,at:new Date(now).toISOString()};
}
export function report(doc,now){
 const rows=Object.values(doc.rows);
 const graded=rows.filter(r=>r.final);
 const score=k=>measure(graded.map(r=>({...r[k],start:r.start,y:r.final.y})));
 return {checked:doc.checked,failed:doc.failed,first:score('first'),latest:score('latest'),graded:graded.length,
  waiting:rows.filter(r=>!r.final&&ms(r.start)<=now).length,
  upcoming:rows.filter(r=>!r.final&&ms(r.start)>now).sort((a,b)=>ms(a.start)-ms(b.start)).slice(0,24)};
}
export async function winnerResponse(req,bucket,l){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 if(!bucket)return reply({unavailable:true},503);
 if(req.method==='GET'&&l==='report'){
  const entries=await Promise.all(leagues.map(async k=>[k,report(await get(bucket,k),Date.now())]));
  return reply(Object.fromEntries(entries));
 }
 if(!leagues.includes(l)||req.method!=='POST'||req.headers.has('Origin')||req.headers.get('X-Formline-Job')!=='results')return reply({},403);
 const now=Date.now(),doc=await get(bucket,l);
 const pending=Object.values(doc.rows).filter(r=>!r.final&&ms(r.start)<now&&ms(r.start)>now-14*86400000);
 const dates=Object.groupBy(pending,r=>r.start.slice(0,10).replaceAll('-',''));
 const results={};
 let failed=0;
 for(const [d,rows] of Object.entries(dates)){
  const url='https://site.api.espn.com/apis/site/v2/sports/'+competitions[l]+'/scoreboard?dates='+d+'&limit=1000';
  try{
   const data=await readJson(url,0);
   for(const r of rows){
    const final=settleWinner(l,r,data,url,Date.now());
    if(final)results[r.id]=final;
   }
  }catch{failed++}
 }
 const checked=new Date().toISOString();
 await change(bucket,l,d=>{
  for(const [id,f] of Object.entries(results))if(d.rows[id])d.rows[id].final??=f;
  d.checked=checked;d.failed=failed;
  return true;
 });
 const saved=await get(bucket,l);
 if(saved.checked!==checked||Object.keys(results).some(id=>!saved.rows[id]?.final))throw Error('Winner readback');
 return reply({checked,failed,records:Object.keys(saved.rows).length,settled:Object.keys(results).length});
}
