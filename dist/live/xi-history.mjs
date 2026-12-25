import {estimateXI} from '../core/xi-trial.mjs';
import {lineupName} from '../core/opening-goal.mjs';
import {sheetSource} from './soccer-sheets.mjs';

const ms=Date.parse,day=86400000;
const key=code=>'xi-shadow/v1/history/'+(code==='afc.champions'?'espn/':'')+code;
const numeric=n=>typeof n==='string'&&/^\d{1,14}$/.test(n);
export const validTeam=s=>Array.isArray(s?.names)&&s.names.length===11&&s.names.every(n=>typeof n==='string'&&n.length<100&&lineupName(n))&&
 new Set(s.names.map(lineupName)).size===11&&Number.isInteger(s.shots)&&s.shots>=0&&s.shots<=30&&Number.isInteger(s.box)&&s.box>=0&&s.box<=s.shots&&
 Array.isArray(s.shooters)&&s.shooters.length===s.shots&&s.shooters.every(n=>s.names.map(lineupName).includes(n));
export function addHistory(doc,batch,index,now){
 const stamp=new Date(now).toISOString();
 if(!Array.isArray(batch.links)||!Array.isArray(batch.rows)||!Array.isArray(batch.tried)||batch.rows.length>110||batch.tried.length>110)throw Error('Invalid batch');
 const rows=new Map((doc.rows??[]).filter(r=>ms(r.start)>now-365*day).map(r=>[r.id,r]));
 const links={...doc.links},tried={...doc.tried};
 for(const [id,l] of Object.entries(links))if(ms(l.start)<=now)delete links[id];
 for(const [id,time] of Object.entries(tried))if(now-time>7*day)delete tried[id];
 for(const id of batch.tried)if(numeric(id))tried[id]=now;
 for(const l of batch.links){
  const g=index.get(l.id);
  if(!g||g.code!==batch.code||ms(g.start)!==ms(l.start)||ms(g.start)<=now)continue;
  if(!numeric(l.fixture)||l.teams?.length!==2||!l.teams.every(numeric)||l.teams[0]===l.teams[1])throw Error('Invalid link');
  if(g.code==='afc.champions'&&(String(g.provider)!==l.fixture||g.teams.join()!==l.teams.join()))throw Error('Incorrect ESPN fixture');
  if(links[g.id]&&links[g.id].teams.join()!==l.teams.join())throw Error('Conflicting link');
  links[g.id]={teams:l.teams,start:g.start,fixture:l.fixture};
 }
 const unique=new Set([...rows.values()].map(r=>[ms(r.start),r.h,r.a].join()));
 for(const r of batch.rows){
  if(![r.id,r.h,r.a].every(numeric)||r.h===r.a||!(ms(r.start)+21600000<=now&&ms(r.start)>now-365*day)||
    r.stats?.length!==2||!r.stats.every(validTeam)||batch.code==='afc.champions'&&!r.stats.every(s=>Number.isInteger(s.corners)&&s.corners>=0&&s.corners<=30))throw Error('Invalid match');
  const k=[ms(r.start),r.h,r.a].join();
  if(rows.has(r.id)||unique.has(k))continue;
  unique.add(k);
  rows.set(r.id,{id:r.id,start:r.start,h:r.h,a:r.a,seen:stamp,stats:r.stats.map(s=>({...s,xi:s.names.map(lineupName)}))});
 }
 return {at:stamp,links,tried,rows:[...rows.values()].sort((a,b)=>ms(b.start)-ms(a.start)).slice(0,350)};
}
export async function historyPlan(bucket,index,records,now){
 const leagues=new Map();
 for(const g of index.values()){
  if(g.missing||g.result||!g.history.at(-1)?.early||!(ms(g.start)>now&&ms(g.start)<=now+3*day)||!sheetSource(g.code))continue;
  const r=records[g.id],x=r?.confirmed??r?.predicted??r?.reported;
  if(!x||x.estimate||r.conflict)continue;
  if(!leagues.has(g.code))leagues.set(g.code,[]);
  leagues.get(g.code).push({id:g.id,code:g.code,start:g.start,home:g.home,away:g.away,...(g.code==='afc.champions'?{teams:g.teams,fixture:String(g.provider)}:{})});
 }
 const groups=[];
 for(const [code,games] of [...leagues].slice(0,12)){
  const doc=await (await bucket.get(key(code)))?.json()??{};
  groups.push({code,games,known:(doc.rows??[]).map(r=>[r.id,r.h,r.a]),tried:Object.keys(doc.tried??{}).filter(id=>now-doc.tried[id]<7*day)});
 }
 return {groups:groups.sort((a,b)=>a.known.length-b.known.length||a.games.length-b.games.length)};
}
export async function saveHistory(bucket,index,batch){
 const code=batch.code;
 if(!/^[a-z0-9_.]+$/.test(code)||!sheetSource(code)||![...index.values()].some(g=>g.code===code))throw Error('Missing league');
 const entry=await bucket.get(key(code)),doc=await entry?.json()??{};
 const next=addHistory(doc,batch,index,Date.now());
 const ok=await bucket.put(key(code),JSON.stringify(next),{onlyIf:entry?{etagMatches:entry.etag}:{etagDoesNotMatch:'*'}});
 return ok?{code,count:next.rows.length,links:Object.keys(next.links).length}:null;
}
export function resolveNames(names,team,rows){
 const pool=new Map();
 for(const r of rows.filter(r=>r.h===team||r.a===team).slice(0,12)){
  for(const n of r.stats[Number(r.a===team)].names)pool.set(lineupName(n),n);
 }
 const result=names.map(raw=>{
  const name=lineupName(raw);
  if(pool.has(name))return raw;
  const matches=[...pool.values()].filter(n=>{
   const parts=n.split(/\s+/);
   return parts.some((_,i)=>i>0&&lineupName(parts.slice(i).join(' '))===name);
  });
  return matches.length===1?matches[0]:raw;
 });
 return new Set(result.map(lineupName)).size===11?result:names;
}
export function supplement(g,r,doc,now){
 const x=r.confirmed??r.predicted??r.reported,v=g.history.at(-1),link=doc.links[g.id];
 if(!link||!x||x.estimate||r.conflict||g.result||g.missing||!v?.early||!(ms(x.saved)<=now&&now+2000<ms(g.start)&&ms(g.start)===ms(link.start)))return;
 const rows=doc.rows.filter(t=>ms(t.seen)<=now&&ms(t.start)+21600000<=now&&ms(g.start)-ms(t.start)<=365*day);
 const names=(x.printed??x.names).map((list,i)=>resolveNames(list,link.teams[i],rows));
 const espn=g.code==='afc.champions';
 const estimate=estimateXI({...g,teams:link.teams},v,{...x,names},rows,now,!espn);
 if(!estimate)return;
 const at=new Date(now).toISOString();
 const ids=rows.filter(t=>link.teams.some(id=>t.h===id||t.a===id)).map(t=>t.id);
 // Store a separate first usable comparison. Never backdate it to the original article.
 x.estimate={...estimate,historySource:espn?'ESPN':'FotMob',historyAt:at,baselineAt:v.at,historyCount:rows.length,example:ids[0]};
 x.historyEvidence={names,teams:link.teams,matchIds:ids};
 (r.revisions??=[]).push({kind:x.kind,saved:at,source:x.estimate.historySource+' match history',p:estimate.q});
}
export async function applyHistory(bucket,state,index){
 const cache=new Map();
 for(const r of Object.values(state.records)){
  const g=index.get(r.id),x=r.confirmed??r.predicted??r.reported;
  if(!g||!x||x.estimate||g.result||g.missing||ms(g.start)<=Date.now()||r.conflict)continue;
  if(!cache.has(g.code)){
   if(cache.size>=12)continue;
   cache.set(g.code,await (await bucket.get(key(g.code)))?.json());
  }
  const doc=cache.get(g.code);
  if(doc)supplement(g,r,doc,Date.now());
 }
}

// Match the club's short spelling to its verified ESPN player record.
// https://wswanderersfc.com.au/player/talia-younis/
// https://www.espn.com/soccer/player/_/id/3144820/talia-marie-younis
export function retryRoster(g,r,history,now){
 const x=r.confirmed??r.predicted??r.reported,v=g.history.at(-1);
 if(!x||x.estimate||r.conflict||!v?.early||g.code!=='aus.w.1'||!g.teams.includes('20283')||
   !(ms(x.saved)<=now&&now+2000<ms(g.start))||g.missing||g.result)return;
 const side=g.teams.indexOf('20283'),team=x.names[side];
 if(!team.some(n=>lineupName(n)==='taliayounis'))return;
 const names=x.names.map((list,i)=>i===side?list.map(n=>lineupName(n)==='taliayounis'?'Talia Marie Younis':n):list);
 if(new Set(names[side].map(lineupName)).size!==11)return;
 const rows=history.filter(t=>ms(t.seen)<=now&&(!t.available||ms(t.available)<=now)&&ms(t.start)+21600000<=now&&ms(g.start)-ms(t.start)<=365*day);
 const example=rows.find(t=>(t.h==='20283'||t.a==='20283')&&t.stats[Number(t.a==='20283')].xi.includes('taliamarieyounis'));
 if(!example)return;
 const estimate=estimateXI(g,v,{...x,names},rows,now);
 if(!estimate)return;
 const at=new Date(now).toISOString();
 x.estimate={...estimate,historyAt:at,baselineAt:v.at,historySource:'ESPN',historyCount:rows.length,example:example.id};
 x.historyEvidence={names,teams:g.teams,playerId:'3144820',matchIds:rows.filter(t=>g.teams.includes(t.h)||g.teams.includes(t.a)).map(t=>t.id)};
 (r.revisions??=[]).push({kind:x.kind,saved:at,source:'ESPN roster reconciliation',p:estimate.q});
}
