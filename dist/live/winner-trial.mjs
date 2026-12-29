import {alerts,remember} from './release-alerts.mjs';
import {winnerRelease} from '../core/release.mjs';
import {createEngine} from '../core/engine.mjs';
import {compare,measure,leagues,archiveVersion,soccerPair} from '../core/winner-trial.mjs';
import {competitions,normalizeBoard,readJson} from './feed.mjs';
import {competitionProfiles,dailyProfile,majorSoccerAliases} from '../catalog/models.mjs';
export const extra=new Map(competitionProfiles.filter(s=>s.sport==='soccer'&&s.id!=='eng.1').map(s=>[s.id,s]));
const label=s=>majorSoccerAliases.get(s.competitionId??'ph-soccer-'+s.path.split('/')[1].split('-')[0])?.[0]??s.id;
const key=l=>'research/'+archiveVersion(l)+'/'+l;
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
 return {release:doc.release,checked:doc.checked,failed:doc.failed,first:score('first'),latest:score('latest'),graded:graded.length,
  waiting:rows.filter(r=>!r.final&&ms(r.start)<=now).length,
  upcoming:rows.filter(r=>!r.final&&ms(r.start)>now).sort((a,b)=>ms(a.start)-ms(b.start)).slice(0,24)};
}
// Catalog fixtures use the same scored profile as the Forecasts list.
export function catalogueUpdate(doc,profile,now){
 const at=new Date(now).toISOString();
 const identity=g=>JSON.stringify([String(g.id),ms(g.start),String(g.home.id),String(g.away.id)]);
 const finals=new Map();
 for(const g of profile.input){
  if(!g.scores||g.scores.length!==2||!g.scores.every(x=>Number.isInteger(x)&&x>=0)||
    ms(g.start)>=now||ms(g.resultAvailableBy)>now)continue;
  const id=identity(g);
  finals.set(id,finals.has(id)?null:g);
 }
 for(const r of Object.values(doc.rows)){
  const g=finals.get(r.id);
  if(r.final||!g||!(ms(r.latest.at)<ms(r.start)))continue;
  const [h,a]=g.scores;
  r.final={at,source:g.source,scores:g.scores,y:h===a?'draw':h>a?'home':'away'};
 }
 let active=false;
 for(const g of profile.fixtures){
  const start=ms(g.start);
  if(!(start>now&&start<=now+86400000))continue;
  active=true;
  if(!g.projection?.expected||!(ms(g.projection.asOf)<=now))continue;
  const f=soccerPair(profile,g,at),id=identity(g);
  const r=doc.rows[id]??={id,provider:String(g.id),start:g.start,home:g.home.name,away:g.away.name,
   teams:[g.home.id,g.away.id],source:g.source,first:f,latest:f};
  if(!r.final&&ms(r.latest.at)<now)r.latest=f;
 }
 const pending=Object.values(doc.rows).some(r=>!r.final&&ms(r.start)>now-86400000);
 doc.checked=at;doc.failed=0;doc.attempt=at;
 doc.next=now+(active||pending?20:180)*60000;
}
async function sweep(bucket,l,now,reply){
 const old=await get(bucket,l);
 const summary=d=>({stage:d.release?.stage,checked:d.checked,failed:d.failed,records:Object.keys(d.rows).length,
  upcoming:Object.values(d.rows).filter(r=>!r.final&&ms(r.start)>now).length,
  settled:Object.values(d.rows).filter(r=>r.final).length});
 if(old.next>now)return reply(summary(old));
 let profile;
 try{profile=await dailyProfile(extra.get(l),now)}catch{
  await change(bucket,l,d=>{d.attempt=new Date().toISOString();d.failed=1;return true});
  return reply({failed:1},503);
 }
 const stamp=Date.now();
 await change(bucket,l,d=>{
  if(ms(d.checked)>=stamp)return false;
  catalogueUpdate(d,profile,stamp);
  d.release=winnerRelease(d,d.checked);
  return true;
 });
 const saved=await get(bucket,l);
 if(!(ms(saved.checked)>=stamp))throw Error('Missing soccer trial');
 await remember(bucket,l,label(extra.get(l)),saved.release);
 return reply(summary(saved));
}
// ESPN groups evening US games by Eastern calendar date, even after midnight UTC.
export function scoreboardDate(league,start){
 const date=['NBA','NFL'].includes(league)
  ?new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York'}).format(new Date(start))
  :start.slice(0,10);
 return date.replaceAll('-','');
}
export async function winnerResponse(req,bucket,l){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 if(!bucket)return reply({unavailable:true},503);
 if(req.method==='GET'&&l==='alerts')return reply(await alerts(bucket));
 if(req.method==='GET'&&l==='catalog')return reply([...extra.keys()]);
 if(req.method==='GET'&&/^soccer-\d+$/.test(l)){
  const offset=Number(l.slice(7))*20;
  const entries=await Promise.all([...extra].slice(offset,offset+20).map(async ([k,s])=>{
   const doc=await get(bucket,k);
   return [k,{...report(doc,Date.now()),label:label(s),attempt:doc.attempt}];
  }));
  return reply(Object.fromEntries(entries));
 }
 if(req.method==='GET'&&l==='report'){
  const entries=await Promise.all(leagues.map(async k=>[k,report(await get(bucket,k),Date.now())]));
  return reply({...Object.fromEntries(entries),pages:Math.ceil(extra.size/20)});
 }
 if((!leagues.includes(l)&&!extra.has(l))||req.method!=='POST'||req.headers.has('Origin')||req.headers.get('X-Formline-Job')!=='results')return reply({},403);
 if(extra.has(l))return sweep(bucket,l,Date.now(),reply);
 const now=Date.now(),doc=await get(bucket,l);
 const pending=Object.values(doc.rows).filter(r=>!r.final&&ms(r.start)<now&&ms(r.start)>now-14*86400000);
 const dates=Object.groupBy(pending,r=>scoreboardDate(l,r.start));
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
  d.release=winnerRelease(d,checked);
  return true;
 });
 const saved=await get(bucket,l);
 if(saved.checked!==checked||Object.keys(results).some(id=>!saved.rows[id]?.final))throw Error('Winner readback');
 await remember(bucket,l,l==='EPL'?'Premier League':l,saved.release);
 return reply({stage:saved.release?.stage,checked,failed,records:Object.keys(saved.rows).length,settled:Object.keys(results).length});
}

export async function liveWinners(bucket,code){
 if(!bucket)return new Map();
 const league=code==='eng.1'?'EPL':code;
 const doc=await get(bucket,league).catch(()=>null);
 const rows=new Map();
 if(doc?.release?.stage!=='active'||doc.failed)return rows;
 for(const r of Object.values(doc.rows)){
  const f=r.latest;
  if(r.final||!f.enough||ms(r.start)<=Date.now()||!(ms(f.at)<ms(r.start))||Date.now()-ms(f.at)>3600000)continue;
  rows.set(JSON.stringify([String(r.provider),ms(r.start),...r.teams.map(String)]),f);
 }
 return rows;
}
export function findWinner(map,g){
 return map.get(JSON.stringify([String(g.providerId??g.id),ms(g.start),String(g.home.id),String(g.away.id)]));
}
