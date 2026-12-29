import {remember} from './release-alerts.mjs';
import {fiveRelease} from '../core/release.mjs';
import {exposure,candidate,riskReport} from '../core/opening-risk.mjs';
import {relayKey} from './shot-relay.mjs';
import {recover,shotInput,usesRecovery} from './shot-recovery.mjs';
import australian from '../data/aus-pressure.json' with {type:'json'};
import {evaluate,measure,shortlist,collectShortlist} from '../core/match-lab.mjs';
import {savedGame,monitorSummary} from './lineup-service.mjs';
import {dayKey} from '../core/picks.mjs';
import {readStyle,styleURL} from '../core/opening-style.mjs';
import styles from '../data/early-style.json' with {type:'json'};
import women from '../data/women-study.json' with {type:'json'};

export const labKey='soccer-picks/v1/shadow-v1';
const ms=Date.parse,day=86400000;
const get=async(b,k)=>await (await b.get(k))?.json();
async function collect(games,state,now){
 const recent=games.filter(g=>/^\d+$/.test(g.provider)&&/^[a-z0-9.]+$/.test(g.code)&&g.result?.clock&&g.result.status==='Final'&&
  ms(g.start)<now-21600000&&ms(g.start)>now-90*day&&!state.style[g.id]&&!(ms(state.attempt[g.id])>now-day))
  .sort((a,b)=>Number(!!state.attempt[a.id])-Number(!!state.attempt[b.id])||ms(b.start)-ms(a.start)).slice(0,4);
 for(const g of recent){
  state.attempt[g.id]=new Date(now).toISOString();
  try{
   let url=styleURL(g.code,g.provider);
   const read=u=>fetch(u,{redirect:'manual',signal:AbortSignal.timeout(3500)});
   let res=await read(url);
   const backup=[403,404].includes(res.status);
   if(backup){
    url='https://www.espn.com/core/soccer/match/_/gameId/'+g.provider+'?xhr=1';
    res=await read(url);
   }
   if(res.status===429)break;
   if(!res.ok)continue;
   const body=await res.json(),d=backup?body.gamepackageJSON:body,c=d.header?.competitions?.[0];
   if(!['home','away'].every((s,i)=>Number(c?.competitors?.find(t=>t.homeAway===s)?.score)===g.result.score?.[i]))continue;
   const goals=d.keyEvents.filter(p=>p.scoringPlay&&p.period?.number===1&&p.clock?.value<300).map(p=>[String(p.team?.id),p.clock.value]);
   if(!!goals.length!==g.result.early)continue;
   const r=readStyle(d,g.code,[g.provider,d.header.season?.year,g.start,...g.teams,goals,'competition'],new Date().toISOString());
   if(r)state.style[g.id]={...r,url,code:g.code};
  }catch{}
 }
}
export function gradeLab(state,games,log,now){
 const byId=new Map(games.map(g=>[g.id,g])),graded=[],chosen=[],published=[];
 for(const [id,record] of Object.entries(state.records)){
  const g=byId.get(id),v=record.last,r=g?.result;
  if(!g||ms(v.start)!==ms(g.start)||v.code!==g.code||v.home!==g.home||v.away!==g.away)continue;
  if(!g||r?.status!=='Final'||!r.clock||typeof r.early!=='boolean'||!(ms(v.at)<ms(g.start)&&ms(g.start)<ms(r.at)&&ms(r.at)<=now)||
   (Number.isFinite(r.seconds)&&(r.seconds<0||r.early!==(r.seconds<300))))continue;
  const y=+!r.early;
  graded.push({...v,y,settled:r.at});
  if(v.qualified)chosen.push({...v,y});
  if(log?._daily?.[v.day]?.some(t=>t.id===id&&!t.reconstructed&&ms(t.at)<=ms(v.at)))published.push({...v,y,settled:r.at});
 }
 const lists=Object.values(state.lists).flatMap(list=>list.flatMap(r=>{
  const match=graded.find(x=>x.id===r.id);
  return match&&ms(r.at)<ms(match.start)?[{...r,y:match.y,settled:match.settled}]:[];
 }));
 const partial=graded.filter(r=>r.model?.kind==='shots');
 return {sets:{all:graded,published,locked:lists,shots:partial},graded,summary:{all:measure(graded),partial:measure(partial),published:measure(published),qualified:measure(chosen),locked:measure(lists)}};
}
export async function runLab(bucket,groups,log){
 const obj=await bucket.get(labKey),state=await obj?.json()??{records:{},lists:{},attempt:{},style:{}};
 const games=groups.flatMap(x=>x.games),start=Date.now();
 await collect(games,state,start);
 const recovery=state.recovery??={};
 for(const [code,batch] of Object.entries(await get(bucket,relayKey)??{})){
  const rows=(recovery.rows??={})[code]??={};
  for(const row of Object.values(batch.rows))rows[row.id]??=row;
  for(const [id,link] of Object.entries(batch.links)){
   const map=recovery.links??={};
   if(!map[id]||ms(map[id].seen)<ms(link.seen))map[id]=link;
  }
  const check=(recovery.checks??={})[code]??={};
  check.relay=batch.at;check.total=Object.keys(rows).length;
 }
 if(groups.some(group=>usesRecovery(group.code)))await recover(recovery,games,start);
 const pending=games.filter(g=>!g.result&&!g.missing&&g.history.at(-1)?.early&&ms(g.start)>start&&ms(g.start)-start<=6000000)
  .sort((a,b)=>ms(a.start)-ms(b.start)).slice(0,30);
 const docs=new Map();
 for(let i=0;i<pending.length;i+=5)await Promise.all(pending.slice(i,i+5).map(async g=>{
  try{
   const d=await savedGame({sport:'soccer',league:g.league,providerFeed:'soccer/'+g.code,providerId:g.provider,start:g.start,home:{id:g.teams[0]},away:{id:g.teams[1]}},bucket);
   if(d)docs.set(g.id,d);
  }catch{}
 }));
 const monitor=monitorSummary(await get(bucket,'lineup-service/v1/directory')??{});
 const now=Date.now(),at=new Date(now).toISOString(),today=dayKey(now);
 const {sets,summary,graded}=gradeLab(state,games,log,now);
 const current=[],issues=[];
 for(const group of groups){
  const code=group.code;
  const history=[...new Map([...(code==='aus.1'?australian:[]),...(styles[code]??women.styles[code]??[]),...Object.values(state.style).filter(x=>x.code===code)].map(x=>[x.id,x])).values()];
  const prior=graded.filter(x=>x.code===code);
  if(group.failed||group.clockInfo?.error||!(ms(group.checked)>now-2700000))issues.push({code,at:group.checked,reason:group.failed?'Schedule failed':group.clockInfo?.error??'Schedule stale'});
  for(const g of group.games){
   const row=evaluate(g,group,history,docs.get(g.id),prior,now,shotInput(recovery,g,now));
   if(!row||ms(g.start)<=Date.now()+5000)continue;
   const input=shotInput(recovery,g,now);
   row.exposure=exposure(history,g.teams,now,ms(g.start))??
    (input?exposure(input.rows,input.teams,now,ms(g.start),true):null);
   Object.assign(row,candidate(row,row.exposure));
   const record=state.records[g.id]??={first:row};
   const versions=record.evidence??=[];
   const source=docs.get(g.id);
   const evidence={at:row.at,versionAt:row.versionAt,confirmed:row.confirmed,conflict:row.conflict,
    reports:(source?.series??[]).filter(x=>ms(x.at)<=now&&ms(x.at)<ms(g.start)).at(-1)?.players??[],
    sources:row.sources,attack:row.attack,reliable:row.reliable};
   const signature=({at,...rest})=>JSON.stringify(rest);
   if(!versions.length||signature(versions.at(-1))!==signature(evidence))versions.push(evidence);
   record.last=row;
   current.push(row);
  }
 }
 const ranked=shortlist(current.filter(r=>r.day===today));
 const collection=collectShortlist(current,state.lists,log,groups,Date.now());
 for(const [id,r] of Object.entries(state.style))if(ms(r.start)<now-365*day)delete state.style[id];
 const checks=[...docs.values()];
 const provider=key=>checks.filter(d=>d.sources?.[key]==='failed').length;
 const health={spain:recovery.spain,recovery:recovery.checks,checked:checks.length,espnFailed:provider('summary'),fallbackFailed:provider('supplement'),
  monitor:monitor.completedAt,verified:monitor.verified,total:monitor.competitions,gaps:monitor.gaps,
  sources:groups.length,issues,boardGaps:groups.filter(g=>g.issue).length,clockGaps:groups.filter(g=>g.clockInfo&&!g.clockInfo.ready).length,
  near:pending.length,sheets:pending.filter(g=>state.records[g.id]?.last.confirmed).length,
  conflicts:current.filter(r=>r.conflict).length,styles:Object.keys(state.style).length,
  missing:games.filter(g=>g.result?.status==='Final'&&!g.result.clock&&ms(g.start)>now-7*day).length};
 const risk=riskReport(state.riskV1??={},current,games,Date.now());
 state.release=fiveRelease(state.release,sets,at);
 const published=state.published??={};
 if(state.release.stage==='active')for(const r of current){
  if(r.conflict||!Number.isFinite(r.enhanced)||!(ms(r.checked)>now-2700000)||ms(r.start)<=Date.now()||groups.some(g=>g.code===r.code&&g.failed))continue;
  const list=published[r.id]??=[];
  if(list.at(-1)?.p!==r.enhanced||list.at(-1)?.versionAt!==r.versionAt||list.at(-1)?.at<state.release.at)
   list.push({at,versionAt:r.versionAt,p:r.enhanced});
 }
 state.report={at,collection,release:state.release,health,summary,risk,current,locked:(state.lists[today]??[]).map(r=>r.id)};
 const saved=await bucket.put(labKey,JSON.stringify(state),{onlyIf:obj?{etagMatches:obj.etag}:{etagDoesNotMatch:'*'}});
 if(!saved)throw Error('Concurrent lab update');
 const check=await get(bucket,labKey);
 if(check?.report?.at!==at||check.lists[collection.day]?.length!==state.lists[collection.day]?.length)throw Error('Lab readback failed');
 await remember(bucket,'five','No goal before 05:00',check.release);
 return {at,collection:check.report.collection,stage:check.release?.stage,riskDays:risk.days,riskField:risk.field,recoveryIssues:Object.values(recovery.checks??{}).filter(x=>x.failed).length+Number(!!recovery.spain?.failed),partial:current.filter(x=>x.model?.kind==='shots').length,full:current.filter(x=>x.model&&!x.model.kind).length,games:current.length,qualified:ranked.length,issues:issues.length,monitor:monitor.completedAt};
}
