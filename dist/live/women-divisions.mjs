import seed from '../data/women-study.json' with {type:'json'};
import {page} from '../catalog/fotmob.mjs';
const dfb='https://datencenter.dfb.de/datencenter/2-frauen-bundesliga/';
const fot='https://www.fotmob.com/';
const iso=()=>new Date().toISOString();
async function html(url){
 const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('Unavailable source');
 return r.text();
}
export function checkWSL(p,m){
 const g=p.general,s=p.header.status;
 if(String(g.leagueId)!=='9294'||String(g.matchId)!==m.id||String(g.homeTeam.id)!==m.home.id||String(g.awayTeam.id)!==m.away.id||
 Date.parse(s.utcTime)!==Date.parse(m.status.utcTime)||!s.finished||s.reason?.short!=='FT'||s.cancelled||s.awarded||s.scoreStr!==m.status.scoreStr)return;
 const goals=p.content.matchFacts.events.events.filter(e=>e.type==='Goal'&&!e.isPenaltyShootoutEvent);
 if(!goals.every(g=>Number.isInteger(g.time)&&g.time>0&&typeof g.isHome==='boolean')||
 [true,false].map(h=>goals.filter(e=>e.isHome===h).length).join(' - ')!==s.scoreStr)return;
 return {id:m.id,teams:[m.home.id,m.away.id],names:[m.home.name,m.away.name],
  early:goals.filter(g=>g.time<=5).map(g=>[g.isHome?m.home.id:m.away.id,g.time]),score:s.scoreStr,start:m.status.utcTime,minutes:goals.map(e=>e.time),checked:iso()};
}
export function germanReport(body,score){
 const items=body.split('class="m-MatchDetails-history-item">').slice(1);
 if(!items.length)return;
 // DFB repeats a goal in the timeline and the team-specific list.
 const goals=[...new Map(items.filter(t=>t.includes('icon-goal--')).map(t=>[
  t.match(/history-minute">\s*([^<]+)/)?.[1].trim()+'@'+t.match(/(?:&nbsp;|\s)(\d+:\d+)(?:&nbsp;|\s)/)?.[1],t])).values()];
 const minutes=goals.map(t=>Number(t.match(/history-minute">\s*(\d+)(?:\+\d+)?'/)?.[1]));
 const scores=goals.map(t=>t.match(/(?:&nbsp;|\s)(\d+):(\d+)(?:&nbsp;|\s)/)?.slice(1).map(Number));
 if(minutes.some(n=>!(n>=1&&n<=90))||scores.some(x=>!x))return;
 scores.sort((a,b)=>a[0]+a[1]-b[0]-b[1]);
 let prev=[0,0];
 for(const next of scores){
  if(next[0]<prev[0]||next[1]<prev[1]||next[0]+next[1]!==prev[0]+prev[1]+1)return;
  prev=next;
 }
 if(prev.join(':')===score)return minutes;
}
export async function refreshDivision(code,doc,get=html,evidence=null){
 const now=Date.now();
 if(!evidence&&now-Date.parse(doc.attempt)<(doc.failed?1:code==='wsl2'?6:4)*3600000)return;
 doc.attempt=iso();
 try{
 if(code==='wsl2'){
  const p=evidence?evidence.schedule:page(await get(fot+'leagues/9294/fixtures/wsl-2'));
  const games=p.fixtures.allMatches;
  if(String(p.details.id)!=='9294'||p.details.gender!=='female'||games.length<50||new Set(games.map(m=>m.id)).size!==games.length)throw Error();
  if(!games.every(m=>typeof m.id==='string'&&/^\d+$/.test(m.id)&&[m.home,m.away].every(t=>typeof t.name==='string'&&t.name.length<=120&&/^\d+$/.test(t.id))&&Number.isFinite(Date.parse(m.status.utcTime))))throw Error();
  const available=games.filter(m=>!m.status.cancelled&&!m.status.awarded&&/^\d+$/.test(m.id));
  const previous=new Map([...seed.wsl,...Object.values(doc.extra??{})].map(r=>[r.id,r]));
  const complete=available.filter(m=>m.status.finished&&m.status.reason?.short==='FT'&&(previous.get(m.id)?.score!==m.status.scoreStr||!previous.get(m.id)?.teams));
  const fresh=available.filter(m=>!m.status.started&&!m.status.finished&&Date.parse(m.status.utcTime)>now)
    .map(m=>({id:m.id,start:m.status.utcTime,teams:[m.home.id,m.away.id],home:m.home.name,away:m.away.name}));
  const extra={};
  doc.extra??={};
  for(const m of complete.slice(0,6)){
   const row=checkWSL(evidence?evidence.reports[m.id]:page(await get(fot+'match/'+m.id)),m);
   if(!row)throw Error();
   extra[m.id]=row;
  }
  doc.schedule=fresh;Object.assign(doc.extra,extra);
  doc.locked??={};
  const view=divisionView(doc);
  if(view.yes!=null)for(const f of view.games){
   if(Date.now()<Date.parse(f.start))doc.locked[f.id+'-'+f.start]??={start:f.start,id:f.id,at:iso(),yes:view.yes};
  }
  doc.backlog=Math.max(0,complete.length-6);
 }else{
  const round=doc.next??14;
  const season='2026-2027',url=dfb+season+'/'+round;
  const body=await get(url);
  if(!body.includes('c-MatchTable-score')||!body.includes(url+'-spieltag/'))throw Error();
  const matches=[...body.matchAll(/class="c-MatchTable-score">\s*<a href="([^"]+)">\s*(\d+)\s*:\s*(\d+)/g)];
  doc.reports??={};
  for(const [,u,h,a] of matches){
   if(!u.startsWith(url+'-spieltag/')||!/^[a-z0-9-]+-\d+$/.test(u.slice((url+'-spieltag/').length)))continue;
   const score=h+':'+a;
   if(doc.reports[u]?.score===score)continue;
   const minutes=germanReport(await get(u),score);
   if(minutes)doc.reports[u]={score,minutes,checked:iso()};
  }
  doc.round=round;
  doc.next=round===1?26:round-1;
 }
 doc.checked=iso();doc.failed=false;
 }catch{doc.failed=true}
}
export function divisionView(w={},g={},now=Date.now()){
 const rows=[...new Map([...seed.wsl,...Object.values(w.extra??{})].map(r=>[r.id,r])).values()].filter(r=>Date.parse(r.start)+21600000<now).sort((a,b)=>b.start.localeCompare(a.start)).slice(0,240);
 const no=rows.filter(r=>!r.minutes.some(m=>m<=5)).length;
 const games=(w.schedule??seed.schedule).filter(m=>Date.parse(m.start)>now&&Date.parse(m.start)<Date.parse(new Date(now+28800000).toISOString().slice(0,10)+'T00:00:00+08:00')+8*86400000);
 const graded=Object.values(w.locked??{}).flatMap(f=>{
  const r=rows.find(x=>x.id===f.id&&x.start===f.start);
  return r&&Date.parse(f.at)<Date.parse(f.start)?[(f.yes-Number(r.minutes.some(m=>m<=5)))**2]:[];
 });
 return {reports:rows.filter(r=>r.teams&&r.early&&r.checked),graded:graded.length,brier:graded.length?graded.reduce((a,b)=>a+b)/graded.length:null,n:rows.length,no,yes:rows.length>=100?1-no/rows.length:null,games,checked:w.checked??seed.at,attempt:w.attempt,failed:w.failed,backlog:w.backlog,
 germany:{n:Object.keys(g.reports??{}).length,round:g.round,checked:g.checked,attempt:g.attempt,failed:g.failed}};
}
