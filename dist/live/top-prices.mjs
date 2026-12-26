import {upcomingFive} from '../core/outlook.mjs';
import {dayKey,ranks,byProb} from '../core/picks.mjs';
import {competitionProfiles,teamKey} from '../catalog/models.mjs';
const base='https://1xbet-ph-mobi.com/en/line/';
export function target(g){
 const s=competitionProfiles.find(x=>x.sport==='soccer'&&x.id===g.code);
 return {id:g.id,code:g.code,home:g.home,away:g.away,start:g.start,league:s?.path?base+s.path:null};
}
export function topGames(games,now){
 const day=dayKey(now);
 const list=ranks(games,now).filter(x=>x.m.market==='five'&&x.m.side==='no'&&(!x.g.dayLocked||x.g.fixed));
 const use=list.some(x=>dayKey(x.g.start)===day)?day:dayKey(now+86400000);
 return list.filter(x=>dayKey(x.g.start)===use&&(x.g.fixed?.rank??x.rank)<=10).sort((a,b)=>(a.g.fixed?.rank??a.rank)-(b.g.fixed?.rank??b.rank)).map(x=>target(x.g));
}
export function fixtureMatch(g,f){
 if(!g.league||typeof f?.url!=='string'||!f.url.startsWith(g.league+'/')||!/^\d+-[a-z0-9-]+$/.test(f.url.slice(g.league.length+1)))return false;
 return Date.parse(g.start)===Date.parse(f.start)&&['home','away'].every(s=>typeof f[s]==='string'&&
  teamKey(g[s],g.code)===teamKey(f[s],g.code));
}
const group='To Happen In First 5 Minutes';
export function parsePanel(text){
 const lines=text.split(/\n/).map(s=>s.trim()).filter(Boolean);
 const i=lines.indexOf(group);
 if(i<0||i!==lines.lastIndexOf(group)||!lines.includes('First To Happen')||!/1xbet philippines/i.test(text))return;
 const [yes,y,no,n]=lines.slice(i+1,i+5);
 if(yes!=='Goal - Yes'||no!=='Goal - No'||![y,n].every(d=>/^\d+(\.\d+)?$/.test(d)&&+d>1&&+d<10000))return;
 return {yes:+y,no:+n};
}
export function validate(g,item,now){
 const stamp=Date.parse(item.at),kick=Date.parse(g.start);
 if(!Number.isFinite(stamp)||stamp>now+3000||stamp<now-180000||stamp>=kick||now>=kick)return;
 const at=new Date(stamp).toISOString();
 if(['unavailable','ambiguous','no market','redirect','rate limited','no link','read failed'].includes(item.status))return {at,status:item.status};
 const f=item.fixture;
 if(!fixtureMatch(g,f)||typeof item.source!=='string'||!item.source.startsWith(g.league+'/')||!/^(\d+)-[a-z0-9-]+$/.test(item.source.slice(g.league.length+1))||
  item.source.replace(/\/\d+-([^/]+)$/,'/$1')!==f.url.replace(/\/\d+-([^/]+)$/,'/$1'))return;
 if(item.status==='suspended')return {at,status:'suspended',source:item.source};
 if(![item.yes,item.no].every(p=>Number.isFinite(p)&&p>1&&p<10000)||item.status!=='observed')return;
 return {at,board:f.url,source:item.source,yes:item.yes,no:item.no,status:'observed',rule:null,bookmaker:'1xBet Philippines',heading:'First To Happen / '+group};
}
// The quote feed has its own conditional journal. A schedule update cannot erase a quote.
const docKey=day=>'soccer-picks/ph-five/v1/'+day;
const reply=(obj,status=200)=>Response.json(obj,{status,headers:{'Cache-Control':'no-store'}});
async function read(bucket,day){
 const object=await bucket.get(docKey(day));
 return {object,records:await object?.json()??{}};
}
export function priceTargets(games,outlook,now){
 const rolling=ranks(upcomingFive(games,outlook,now),now).filter(r=>r.m.market==='five'&&r.m.side==='no').sort(byProb).slice(0,10).map(r=>target(r.g));
 return [...new Map([...topGames(games,now),...rolling].map(g=>[g.id,g])).values()];
}
export async function topResponse(request,bucket,games,now=Date.now(),outlook=[]){
 if(!bucket)return reply({error:'Shared storage unavailable'},503);
 const targets=priceTargets(games,outlook,now);
 const day=targets.length?dayKey(targets[0].start):dayKey(now);
 const groups=Object.entries(Object.groupBy(targets,g=>dayKey(g.start)));
 if(request.method==='GET'){
  const docs=new Map(await Promise.all(groups.map(async ([key])=>[key,(await read(bucket,key)).records])));
  return reply({day,targets:targets.map(g=>({...g,last:docs.get(dayKey(g.start))[g.id]?.at(-1)}))});
 }
 if(request.method!=='POST'||request.headers.has('Origin')||request.headers.get('X-Formline-Job')!=='ph-prices'||!request.headers.get('content-type')?.startsWith('application/json'))return reply({error:'Private job required'},403);
 const raw=await request.text();
 if(raw.length>24000)return reply({error:'Too large'},413);
 const items=JSON.parse(raw);
 if(!Array.isArray(items)||items.length>20)return reply({error:'Invalid batch'},400);
 const saved=[];
 for(const [day,group] of groups){
 const {object,records}=await read(bucket,day);
 const before=saved.length;
 for(const g of group){
  const rows=items.filter(x=>x?.id===g.id);
  if(rows.length!==1)continue;
  const valid=validate(g,rows[0],now);
  if(!valid)continue;
  const history=records[g.id]??=[];
  if(history.length&&history.at(-1).at>=valid.at)continue;
  history.push(valid);
  saved.push(g.id);
 }
 if(saved.length>before&&!await bucket.put(docKey(day),JSON.stringify(records),{onlyIf:object?{etagMatches:object.etag}:{etagDoesNotMatch:'*'}}))return reply({error:'Concurrent update'},409);
 }
 return reply({saved});
}
export function attachChecks(g,checks){
 if(!checks?.length)return g;
 const history=[],kick=Date.parse(g.start);
 let j=0,active;
 // Preserve the original publication and every actual price move without duplicating full forecasts on quiet checks.
 const advance=until=>{
  while(j<checks.length&&Date.parse(checks[j].at)<until){
   const c=checks[j++],prev=history.at(-1);
   if(c.status!=='observed'||Date.parse(c.at)>=kick)continue;
   active=c;
   if(prev&&(prev.observedFive?.yes!==c.yes||prev.observedFive?.no!==c.no))
    history.push({...prev,at:c.at,board:c.board,observedFive:c});
  }
 };
 for(const v of g.history){
  advance(Date.parse(v.at));
  history.push(active&&(!v.observedFive||v.observedFive.at<active.at)?{...v,board:active.board,observedFive:active}:v);
 }
 advance(kick);
 return {...g,history,priceCheck:checks.at(-1),lastPrice:active,priceChecks:checks.length};
}
// Include unchanged observations so a fresh price is never lost to UI deduplication.
export async function studyChecks(games,bucket){
 const output=[];
 for(const [day,group] of Object.entries(Object.groupBy(games,g=>dayKey(g.start)))){
  const {records}=await read(bucket,day);
  for(const g of group){
   const extra=(records[g.id]??[]).filter(c=>['observed','suspended'].includes(c.status)).map(c=>({at:c.at,observedFive:c}));
   output.push({...g,history:[...g.history,...extra].sort((a,b)=>a.at.localeCompare(b.at))});
  }
 }
 return output;
}
export async function enrichChecks(games,bucket){
 const groups=Object.groupBy(games,g=>dayKey(g.start));
 const docs=new Map();
 // Fetch a bounded set of recent price days. Older checks are folded into the saved game ledger by the hourly job.
 const days=Object.keys(groups).sort().reverse().slice(0,12);
 await Promise.all(days.map(async d=>docs.set(d,(await read(bucket,d)).records)));
 return games.map(g=>g.pricesFrozen?g:attachChecks(g,docs.get(dayKey(g.start))?.[g.id]));
}

