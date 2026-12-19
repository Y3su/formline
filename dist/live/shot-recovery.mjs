import {page,reportURL,getBoard} from '../catalog/fotmob.mjs';
import {sheetSource,competition} from './soccer-sheets.mjs';
import {sameClub} from './player-sources.mjs';
import links from '../data/shot-links.json' with {type:'json'};
import audited from '../data/shot-fixtures.json' with {type:'json'};
import seed from '../data/shot-history.json' with {type:'json'};

export const usesRecovery=code=>Object.hasOwn(links,code)||/^esp\.3[ab]$/.test(code);
const day=86400000,ms=Date.parse;
export function directory(d,code){
 const [id,country]=competition(code);
 if(d.details.id!==id||d.details.country!==country||d.details.gender!==(code.includes('.w.')?'female':'male'))throw Error('Wrong competition');
 return d.fixtures.allMatches;
}
export function identify(matches,g){
 const rows=matches.filter(m=>!m.status.started&&!m.status.finished&&ms(m.status.utcTime)===ms(g.start)&&!m.status.cancelled&&!m.status.awarded&&
  ['home','away'].every((side,i)=>{
   const mapped=links[g.code]?.[g.teams[i]];
   return mapped?mapped===m[side].id:sameClub(m[side],{name:g[side]});
  }));
 if(rows.length!==1)return;
 const {home,away}=rows[0];
 if(home.id!==away.id)return [home.id,away.id];
}
export function shotRow(p,m,code,seen){
 const g=p.general,s=p.header.status,teams=[m.home.id,m.away.id];
 const final=x=>x.finished&&!x.cancelled&&!x.awarded&&x.reason?.short==='FT';
 if(!final(s)||!final(m.status)||!/^\d+$/.test(m.id)||String(g.matchId)!==m.id||
  ![g.leagueId,g.parentLeagueId].includes(competition(code)[0])||String(g.homeTeam.id)!==teams[0]||
  String(g.awayTeam.id)!==teams[1]||ms(s.utcTime)!==ms(m.status.utcTime)||s.scoreStr!==m.status.scoreStr)return;
 const shots=p.content.shotmap?.shots;
 const totals=p.content.stats?.Periods?.All?.stats?.flatMap(x=>x.stats).find(x=>x.key==='total_shots')?.stats;
 if(!shots?.length||!totals||new Set(shots.map(x=>x.id)).size!==shots.length)return;
 const stats=[];
 for(const id of teams){
  const side=shots.filter(x=>String(x.teamId)===id);
  if(side.length!==totals[stats.length]||side.some(x=>!x.id||!Number.isInteger(x.min)||x.min<1||x.min>90||x.isOwnGoal))return;
  const early=side.filter(x=>x.min<=5);
  if(early.some(x=>x.period!=='FirstHalf'||typeof x.isFromInsideBox!=='boolean'))return;
  stats.push({shots:early.length,box:early.filter(x=>x.isFromInsideBox).length});
 }
 if(shots.length!==totals[0]+totals[1])return;
 return {id:m.id,start:s.utcTime,h:teams[0],a:teams[1],seen,stats};
}
async function read(url){
 const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(3500)});
 if(!r.ok)throw Error('HTTP '+r.status);
 return page(await r.text());
}
export function shotInput(state,g,now){
 const link=state.links?.[g.id];
 if(!link?.teams||link.code!==g.code||link.start!==g.start||link.ids.join()!==g.teams.join()||ms(link.seen)>now)return;
 return {teams:link.teams,rows:Object.values(state.rows[g.code]??{})};
}
// One competition per scheduled lab sweep. Failed attempts never replace good reports.
export async function recover(state,games,now){
 const at=new Date(now).toISOString();
 state.rows??={};state.links??={};state.checks??={};state.tried??={};
 for(const [code,rows] of Object.entries(seed)){
  const store=state.rows[code]??={};
  for(const r of rows)if(ms(r.start)>now-365*day)store[r.id]??=r;
 }
 for(const rows of Object.values(state.rows))for(const r of Object.values(rows))if(ms(r.start)<now-365*day)delete rows[r.id];
 for(const g of games){
  if(!Object.hasOwn(links,g.code)||!g.teams||g.result||g.missing||ms(g.start)<=now)continue;
  if(!audited.some(a=>a.code===g.code&&a.teams.join()===g.teams.join()&&ms(a.start)===ms(g.start)))continue;
  const known=links[g.code];
  const teams=g.teams.map(id=>known[id]);
  if(teams.length===2&&teams.every(Boolean)&&teams[0]!==teams[1]&&!state.links[g.id]){
   state.links[g.id]={teams,code:g.code,ids:g.teams,start:g.start,seen:at};
  }
 }
 for(const [id,x] of Object.entries(state.links))if(ms(x.start)<now)delete state.links[id];
 for(const [id,t] of Object.entries(state.tried))if(ms(t)<now-day)delete state.tried[id];
 if(!(ms(state.spain?.attempt)>now-day)){
  try{
   const d=new Date(now),groups=await getBoard('esp.3a',d.getUTCFullYear()-Number(d.getUTCMonth()<6));
   state.spain={attempt:at,success:at,counts:['esp.3a','esp.3b'].map(k=>groups[k].length)};
  }catch{state.spain={...state.spain,attempt:at,failed:true}}
 }
 const pending=games.filter(g=>Object.hasOwn(links,g.code)&&!g.result&&!g.missing&&ms(g.start)>now);
 const [code]=[...new Set(pending.map(g=>g.code))].sort((a,b)=>(ms(state.checks[a]?.attempt)||0)-(ms(state.checks[b]?.attempt)||0));
 if(!code||ms(state.checks[code]?.attempt)>now-3600000)return;
 const check=state.checks[code]??={};
 check.attempt=at;
 try{
  const matches=directory(await read(sheetSource(code).url),code);
  let matched=0;
  for(const g of pending.filter(g=>g.code===code)){
   const teams=identify(matches,g);
   if(teams){
    state.links[g.id]={code,teams,start:g.start,ids:g.teams,seen:at};
    matched++;
   }else if(matches.some(m=>ms(m.status.utcTime)===ms(g.start)&&m.status.cancelled&&identify([{...m,status:{utcTime:g.start}}],g)))state.links[g.id]={code,start:g.start,ids:[],seen:at};
  }
  if(!matched)throw Error('No matching fixtures');
  const store=state.rows[code]??={};
  const recent=matches.filter(m=>/^\d+$/.test(m.id)&&m.status.finished&&m.status.reason?.short==='FT'&&
   ms(m.status.utcTime)<now-21600000&&ms(m.status.utcTime)>now-180*day)
   .sort((a,b)=>ms(b.status.utcTime)-ms(a.status.utcTime)).slice(0,130);
  check.missing=0;
  for(const m of recent.filter(m=>!store[m.id]&&!state.tried[m.id]).slice(0,5)){
   state.tried[m.id]=at;
   const row=shotRow(await read(reportURL(m.id)),m,code,new Date().toISOString());
   if(row)store[m.id]=row;
   else check.missing++;
  }
  check.success=at;check.failed=false;check.total=Object.keys(store).length;
 }catch{check.failed=true}
}
