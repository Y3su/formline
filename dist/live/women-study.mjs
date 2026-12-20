import {women} from '../core/womens-soccer.mjs';
import {compareGame,evaluate} from '../core/women-trial.mjs';
import seed from '../data/women-study.json' with {type:'json'};
import {extraHistory} from './extra-clocks.mjs';
import {readStyle,styleURL} from '../core/opening-style.mjs';
import {savedGame} from './lineup-service.mjs';
import {divisionView,refreshDivision} from './women-divisions.mjs';

const root='women-comparison/v1/',codes=[...Object.keys(women),'wsl2','dfb2'];
const read=async (b,k)=>await (await b.get(k))?.json();
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const iso=()=>new Date().toISOString();
async function update(id,doc,group,bucket){
 const clocks=extraHistory(id);
 doc.records??={};doc.style??={};doc.attempt=iso();
 if(!group||group.failed||Date.now()-Date.parse(group.checked)>7200000){doc.failed=true;return}
 const fixtures=[...group.games,...group.outlook??[]];
 const now=Date.now();
 let budget=4;
 for(const g of fixtures){
  const r=doc.records[g.id];
  if(!r||Date.parse(g.start)>=now||g.result?.status!=='Final'||!g.result.clock||typeof g.result.early!=='boolean')continue;
  r.early=g.result.early;r.resultSource=g.result.source;r.graded=g.result.at;
  if(!doc.style[g.provider]&&budget>0&&(!r.styleAttempt||now-Date.parse(r.styleAttempt)>21600000)&&Date.parse(g.start)+21600000<now&&now-Date.parse(g.start)<7*86400000){
   budget--;r.styleAttempt=iso();
   try{
    const res=await fetch(styleURL(id,g.provider),{redirect:'error',signal:AbortSignal.timeout(6000)});
    if(!res.ok)throw Error();
    const raw=await res.json();
    const goals=(raw.keyEvents??[]).filter(p=>p.scoringPlay&&p.period?.number===1&&p.clock?.value<300).map(p=>[String(p.team?.id),p.clock.value]);
    if(!!goals.length!==r.early)continue;
    const row=[g.provider,r.season,g.start,...g.teams,goals,'competition'];
    const style=readStyle(raw,id,row,iso());
    if(style)doc.style[g.provider]={...style,available:style.seen};
   }catch{break}
  }
 }
 const styles=[...seed.styles[id],...Object.values(doc.style)];
 const active=[];
 for(const g of fixtures){
  if(g.code!==id||g.missing||g.result||!/^\d+$/.test(g.provider)||Date.parse(g.start)<=Date.now())continue;
  const event={sport:'soccer',league:g.league,providerFeed:'soccer/'+id,providerId:g.provider,start:g.start,home:{id:g.teams[0]},away:{id:g.teams[1]}};
  const saved=Date.parse(g.start)-Date.now()<100*60000?await savedGame(event,bucket):null;
  const series=saved?.announcement&&saved.series?.at(-1)?.status!=='confirmed'?[saved.announcement]:saved?.series;
  const v=compareGame(g,clocks,styles,series,iso());
  if(!v||Date.now()>=Date.parse(g.start))continue;
  if(doc.records[g.id]?.versions.at(-1)?.confirmed&&!v.confirmed&&!saved){active.push(g.id);continue}
  const r=doc.records[g.id]??={id:g.id,home:g.home,away:g.away,start:g.start,season:g.openingSeason??clocks[0][1],versions:[]};
  r.teams=g.teams;
  const signature=({at,referenceAt,...rest})=>JSON.stringify(rest);
  if(!r.versions.length||signature(v)!==signature(r.versions.at(-1)))r.versions.push(v);
  active.push(g.id);
 }
 doc.active=active;doc.checked=iso();doc.failed=false;
}
export async function womenResponse(request,bucket){
 const code=new URL(request.url).searchParams.get('women');
 if(request.method==='POST'){
  if(!bucket||request.headers.has('Origin')||request.headers.get('X-Formline-Job')!=='women-study'||!codes.includes(code))return reply({error:'Invalid study request'},403);
  const key=root+code,stored=await bucket.get(key),doc=await stored?.json()??(code==='dfb2'?structuredClone(seed.germany):{});
  if(women[code]){
   // Read the singleton ledger only. Trial records never feed ranking, training or settlement.
   const group=(await read(bucket,'soccer-picks/v1/'+code))?.groups?.find(g=>g.code===code);
   await update(code,doc,group,bucket);
  }else if(code==='wsl2'&&request.body&&request.headers.get('Content-Length')!=='0'){
   if(!doc.failed||!request.headers.get('Content-Type')?.startsWith('application/json')||Number(request.headers.get('Content-Length'))>450000)return reply({},400);
   const data=await request.json();
   if(!(Math.abs(Date.now()-Date.parse(data.at))<120000)||!data.schedule||!data.reports)return reply({},400);
   await refreshDivision(code,doc,undefined,data);
  }else await refreshDivision(code,doc);
  const relayDue=code==='wsl2'&&doc.failed&&(!doc.relayAt||Date.now()-Date.parse(doc.relayAt)>3600000);
  if(relayDue)doc.relayAt=iso();
  doc.run=iso();
  if(!await bucket.put(key,JSON.stringify(doc),{onlyIf:stored?{etagMatches:stored.etag}:{etagDoesNotMatch:'*'}}))return reply({error:'Concurrent update'},409);
  const saved=await read(bucket,key);
  const known=relayDue?
   Object.fromEntries([...seed.wsl,...Object.values(doc.extra??{})].filter(r=>r.teams).map(r=>[r.id,r.score])):undefined;
  return reply({verified:saved?.run===doc.run,failed:!!doc.failed,at:doc.run,known});
 }
 if(request.method!=='GET')return reply({},405);
 const docs=Object.fromEntries(await Promise.all(codes.map(async id=>[id,bucket?await read(bucket,root+id)??{}:{}])));
 const matches=[],leagues=[];
 for(const id in women){
  const d=docs[id],records=Object.values(d.records??{});
  const metrics=evaluate(records);
  leagues.push({id,name:women[id][2],...metrics,at:d.checked,attempt:d.attempt,failed:d.failed,archived:records.filter(r=>r.versions.some(v=>v.sheet)).length});
  for(const key of d.active??[]){
   const r=d.records[key],v=r?.versions.at(-1);
   if(!v||Date.parse(r.start)<=Date.now())continue;
   const [competition,provider,home,away,start]=key.split(':');
   const teams=r.teams??(competition===id&&Number(start)===Date.parse(r.start)&&[provider,home,away].every(x=>/^\d+$/.test(x))?[home,away]:undefined);
   matches.push({code:id,teams,season:r.season,id:key,name:women[id][2],start:r.start,home:r.home,away:r.away,confidence:v.confidence,level:v.level,risk:v.risk,studyValue:v[metrics.selected],flags:v.flags,at:v.at,current:v.current,clubs:v.clubs,selected:metrics.selected});
  }
 }
 return reply({matches:matches.sort((a,b)=>a.start.localeCompare(b.start)),leagues,divisions:divisionView(docs.wsl2,docs.dfb2),replay:seed.replay});
}
