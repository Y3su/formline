import fs from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {codes} from './extend-clocks.mjs';
import {clockIds,clockURL} from '../dist/core/clock-audit.mjs';
import {women,womenPhase} from '../dist/core/womens-soccer.mjs';
import {openingExpansion,openingSeason} from '../dist/core/opening-competition.mjs';
import {clockData} from '../dist/core/clock-data.mjs';
import {page,schedule,scheduleURL,minutes,reportURL} from '../dist/catalog/fotmob.mjs';
import {competition,sheetSource} from '../dist/live/soccer-sheets.mjs';
import {exactGoals} from '../dist/live/minute-updates.mjs';
import fm from '../dist/data/minute-archive.json' with {type:'json'};
import {sameClub} from '../dist/live/player-sources.mjs';

const ids={...codes,...clockIds,...Object.fromEntries(Object.entries(openingExpansion).map(([id,s])=>[id,s.espnId]))};
export const groups=[...Object.keys(ids),...Object.keys(fm)];
const num=s=>/^\d+$/.test(String(s));
const ms=Date.parse,day=86400000;
const source=id=>'https://www.espn.com/soccer/match/_/gameId/'+id;
const final=s=>s?.finished&&!s.awarded&&!s.cancelled&&s.reason?.short==='FT';
const period=(now,n)=>new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-n,1)).toISOString().slice(0,7).replace('-','');
export function scoreboard(code,board,now){
 const league=String(ids[code]);
 if(!board.leagues?.some(l=>l.slug===code&&String(l.id)===league)||!Array.isArray(board.events)||board.events.length>=1000)throw Error('incomplete directory');
 const rows=[],missing=[],seen=new Set();
 for(const event of board.events){
  const c=event.competitions?.[0],year=event.season?.year;
  if(!c?.status?.type?.completed||c.status.type.name!=='STATUS_FULL_TIME'||!(ms(c.date)+21600000<=now))continue;
  if(women[code]&&!womenPhase(code,event.season?.slug))continue;
  if(!num(c.id)||!c.uid?.includes('~l:'+league+'~')||!Number.isInteger(year)||seen.has(c.id))throw Error('ambiguous match');
  seen.add(c.id);
  const teams=['home','away'].map(s=>c.competitors?.find(t=>t.homeAway===s));
  if(!teams.every(t=>num(t?.id)&&num(t.score)&&t.team?.displayName)||teams[0].id===teams[1].id)continue;
  const names=teams.map(t=>t.team.displayName),clubs=teams.map(t=>String(t.id)),score=teams.map(t=>+t.score);
  const goals=(c.details??[]).filter(g=>g.scoringPlay&&!g.shootout);
  const row=[String(c.id),year,c.date,...clubs,[],'competition',source(c.id),null,false,...names];
  if(!score.every((n,i)=>goals.filter(g=>String(g.team?.id)===clubs[i]).length===n)||
    goals.some(g=>!clubs.includes(String(g.team?.id))||!Number.isInteger(g.clock?.value)||g.clock.value<=0||g.clock.value>=9000||/disallow|overturn/i.test(g.type?.text??'')||
     (g.clock.value<=300&&g.clock.value%60===0))){
   missing.push({row,score});continue;
  }
  row[5]=goals.filter(g=>g.clock.value<300).map(g=>[String(g.team.id),g.clock.value]);
  rows.push(row);
 }
 return {rows,missing};
}
const hosts=new Map(),blocked=new Set();
async function get(url){
 const host=new URL(url).host;
 if(blocked.has(host))throw Error('source paused');
 await new Promise(done=>setTimeout(done,Math.max(0,(hosts.get(host)??0)+750-Date.now())));
 hosts.set(host,Date.now());
 const res=await fetch(url,{signal:AbortSignal.timeout(12000),redirect:host==='www.fotmob.com'?'follow':'error'});
 if([429,403].includes(res.status))blocked.add(host);
 if(!res.ok||new URL(res.url).host!==host)throw Error('source HTTP '+res.status);
 return res.text();
}
export function report(p,m,code,clubs){
 const g=p.general,s=p.header.status;
 if(!final(s)||!final(m.status)||String(g.matchId)!==m.id||![g.leagueId,g.parentLeagueId].includes(competition(code)[0])||
   String(g.homeTeam.id)!==m.home.id||String(g.awayTeam.id)!==m.away.id||ms(m.status.utcTime)!==ms(s.utcTime)||s.scoreStr!==m.status.scoreStr)throw Error('identity');
 const score=[0,0],early=[];
 for(const e of p.content.matchFacts.events.events){
  if(e.type!=='Goal'||e.isPenaltyShootoutEvent)continue;
  if(typeof e.isHome!=='boolean'||!Number.isInteger(e.time)||e.time<1||e.time>90)throw Error('invalid time');
  const i=e.isHome?0:1;
  score[i]++;
  if(score.join()!==e.newScore?.join())throw Error('goal sequence');
  if(e.time<=5)early.push([clubs[i],e.time]);
 }
 if(score.join(' - ')!==s.scoreStr)throw Error('final score mismatch');
 const exact=exactGoals(p.content.matchFacts.events.events,m);
 return exact?{goals:exact.map(([t,v])=>[clubs[t===m.home.id?0:1],v]),minute:false}:{goals:early,minute:true};
}
const dfb='https://datencenter.dfb.de/datencenter/2-bundesliga/2025-2026/1-spieltag/spvgg-greuther-fuerth-dynamo-dresden-2398315';
export function officialReport(html){
 const r=clockData.competitions['ger.2'].rows.find(r=>r[0]==='747027');
 if(!html.includes('<title>SpVgg Greuther Fürth - Dynamo Dresden, 3:2, 2. Bundesliga 2025/26')||
   !html.includes('03. August 2025, 13:30 Uhr')||ms(r[2])!==ms('2025-08-03T13:30+02:00')||r[3]!=='3070'||r[4]!=='7017')throw Error('DFB mismatch');
 const seen=new Map();
 for(const item of html.split('class="m-MatchDetails-history-item">').slice(1)){
  if(!item.includes('icon-goal--'))continue;
  const score=item.match(/(?:&nbsp;|\s)(\d+):(\d+)(?:&nbsp;|\s)/)?.slice(1).map(Number);
  const minute=Number(item.match(/history-minute">\s*(\d+)(?:\+\d+)?'/)?.[1]);
  if(!score||!(minute>=1&&minute<=90))throw Error('DFB timeline');
  const n=score[0]+score[1];
  if(seen.has(n)&&seen.get(n).join()!==[...score,minute].join())throw Error('DFB conflict');
  seen.set(n,[...score,minute]);
 }
 let h=0,a=0,last=0;
 const early=[];
 for(let i=1;i<=seen.size;i++){
  const [x,y,t]=seen.get(i);
  if(x<h||y<a||t<last)throw Error('DFB sequence');
  if(t<=5)early.push([r[x>h?3:4],t]);
  h=x;a=y;last=t;
 }
 if(h!==3||a!==2)throw Error('DFB final');
 return [...r.slice(0,5),early,'competition',dfb,null,true,'SpVgg Greuther Fürth','Dynamo Dresden'];
}
const boards=new Map();
async function collect(code,known){
 const now=new Date(),rows=[],missing=[];
 let failed=false;
 if(fm[code]){
  const year=openingSeason(now),season=year+'/'+(year+1),key=code.slice(0,5);
  if(!boards.has(key))boards.set(key,schedule(page(await get(scheduleURL(code))),key,season));
  const saved=new Set(fm[code].rows.filter(r=>r[6]).map(r=>r[0]));
  for(const m of boards.get(key)[code].filter(m=>final(m.status)&&ms(m.status.utcTime)+21600000<=now&&!saved.has(m.id)&&!known.has(m.id)).reverse().slice(0,6)){
   try{
    const url=reportURL(m.id),p=page(await get(url));
    minutes(p,m,code);
    const ids=[m.home.id,m.away.id],r=report(p,m,code,ids);
    rows.push([m.id,year,m.status.utcTime,...ids,r.goals,'competition',url,null,r.minute,m.home.name,m.away.name]);
   }catch{failed=true}
  }
 }else{
  if(code==='ger.2'&&!known.has('747027'))try{rows.push(officialReport(await get(dfb)))}catch{failed=true}
  const months=new Set([period(now,0),period(now,1),period(now,2+Math.floor(+now/day)%16)]);
  for(const r of clockData.competitions[code]?.rows??[])if(r[5]===null&&!known.has(r[0]))months.add(r[2].slice(0,7).replace('-',''));
  for(const stamp of months){
   try{
    const data=scoreboard(code,JSON.parse(await get(clockURL(code,stamp))),+now);
    rows.push(...data.rows.filter(r=>!known.has(r[0])));
    missing.push(...data.missing.filter(m=>!known.has(m.row[0])));
   }catch{failed=true}
  }
  if(missing.length&&competition(code))try{
   const p=page(await get(sheetSource(code).url)),[id,country]=competition(code);
   if(p.details.id!==id||p.details.country!==country||p.details.gender!==(women[code]?'female':'male'))throw Error('wrong league');
   let limit=4;
   for(const {row,score} of missing){
    const hits=p.fixtures.allMatches.filter(m=>final(m.status)&&ms(m.status.utcTime)===ms(row[2])&&m.status.scoreStr===score.join(' - ')&&
     ['home','away'].every((s,i)=>sameClub(m[s],{name:row[10+i]})));
    if(hits.length!==1||!num(hits[0].id)||!limit)continue;
    limit--;
    const m=hits[0],url=reportURL(m.id),r=report(page(await get(url)),m,code,row.slice(3,5));
    rows.push([...row.slice(0,5),r.goals,'competition',url,null,r.minute,...row.slice(10)]);
   }
  }catch{failed=true}
 }
 return {rows:rows.slice(0,500),failed};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const known=JSON.parse(fs.readFileSync(process.argv[2]));
 const out={};
 for(const code of groups){
  if(!Object.hasOwn(known,code))continue;
  try{out[code]=await collect(code,new Set(known[code]))}catch{out[code]={rows:[],failed:true}}
  const {rows,failed}=out[code];
  console.log(code,rows.length,'records,',rows.filter(r=>r[9]).length,'minute-only',failed?'partial check':'');
 }
 fs.writeFileSync(process.argv[3],JSON.stringify(out));
}
