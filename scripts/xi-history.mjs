import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {page} from '../dist/catalog/fotmob.mjs';
import {directory,shotRow} from '../dist/live/shot-recovery.mjs';
import {sheetSource} from '../dist/live/soccer-sheets.mjs';
import {sameClub} from '../dist/live/player-sources.mjs';
import {lineupName} from '../dist/core/opening-goal.mjs';
import {validTeam} from '../dist/live/xi-history.mjs';
import {formation,readStyle,styleURL} from '../dist/core/opening-style.mjs';
import {alternatives} from './xi-sources.mjs';
const ms=Date.parse,day=86400000;
export function historyRow(p,m,code,now){
 const row=shotRow(p,m,code,new Date(now).toISOString()),line=p.content.lineup;
 if(!row||!['standard','confirmed'].includes(line?.lineupType)||line.source==='lastStartingLineups'||
  String(line.matchId)!==row.id||!(ms(row.start)+21600000<=now))return;
 const ids=new Set();
 for(const [i,side] of ['home','away'].entries()){
  const t=line[side+'Team'],team=[row.h,row.a][i];
  if(String(t?.id)!==team||t.starters?.length!==11)return;
  const players=new Map();
  for(const player of t.starters){
   const id=String(player.id);
   if(!/^\d+$/.test(id)||ids.has(id)||!lineupName(player.name))return;
   ids.add(id);players.set(id,player.name);
  }
  const names=[...players.values()];
  if(new Set(names.map(lineupName)).size!==11)return;
  const shooters=p.content.shotmap.shots.filter(s=>String(s.teamId)===team&&s.min<=5).map(s=>players.get(String(s.playerId)));
  if(shooters.some(n=>!n))return;
  Object.assign(row.stats[i],{names,shooters:shooters.map(lineupName),shape:formation(t.formation)});
 }
 return row;
}
export function linksFor(games,matches){
 return games.flatMap(g=>{
  const list=matches.filter(m=>ms(m.status.utcTime)===ms(g.start)&&!m.status.started&&!m.status.cancelled&&!m.status.awarded&&!m.status.finished&&
   ['home','away'].every(s=>sameClub(m[s],{name:g[s],aliases:alternatives(g,s)})));
  if(list.length!==1)return [];
  const m=list[0];
  return [{id:g.id,start:g.start,fixture:m.id,teams:[m.home.id,m.away.id]}];
 });
}
let limited=false;
async function read(url){
 await new Promise(r=>setTimeout(r,650));
 const res=await fetch(url,{signal:AbortSignal.timeout(9500),redirect:'follow'});
 if(res.status===429||res.status===403)limited=true;
 if(!res.ok||new URL(res.url).origin!=='https://www.fotmob.com')throw Error('Source unavailable');
 return page(await res.text());
}
export function espnRow(p,fixture,now){
 const row=readStyle(p,'afc.champions',fixture,new Date(now).toISOString());
 if(!row||!(ms(row.start)+21600000<=now))return;
 for(const [i,id] of [row.h,row.a].entries()){
  const side=row.stats[i];
  side.names=p.rosters?.find(t=>String(t.team.id)===id)?.roster?.filter(t=>t.starter===true).map(t=>t.athlete?.displayName);
  if(!validTeam(side))return;
 }
 return row;
}
async function espnHistory({code,games,known,tried},stop){
 const archive=JSON.parse(fs.readFileSync(new URL('../dist/data/verified-clocks.json',import.meta.url)));
 const links=games.map(({id,start,fixture,teams})=>({id,start,fixture,teams}));
 const teams=new Set(links.flatMap(l=>l.teams));
 const relevant=r=>teams.has(r[3])||teams.has(r[4]);
 const skip=new Set([...tried,...known.map(r=>r[0])]);
 const rows=[],batch={code,links,rows,tried:[]};
 const pool=Object.values(archive[code].months).flatMap(m=>m.rows)
  .filter(r=>ms(r[2])+21600000<=Date.now()&&ms(r[2])>Date.now()-300*day)
  .sort((a,b)=>Number(relevant(b))-Number(relevant(a))||ms(b[2])-ms(a[2]));
 let attempts=0;
 for(const r of pool){
  if(limited||Date.now()>stop||attempts>=110)break;
  if(skip.has(r[0])||known.length+rows.length>=36&&!relevant(r))continue;
  skip.add(r[0]);attempts++;
  await new Promise(done=>setTimeout(done,650));
  try{
   const res=await fetch(styleURL(code,r[0]),{redirect:'error',signal:AbortSignal.timeout(9500)});
   if(res.status===429||res.status===403)limited=true;
   if(!res.ok)throw Error('Source unavailable');
   const row=espnRow(await res.json(),r,Date.now());
   if(row)rows.push(row);else batch.tried.push(r[0]);
  }catch{batch.errors=(batch.errors??0)+1}
 }
 return batch;
}
async function collect({code,games,known,tried},stop){
 if(code==='afc.champions')return espnHistory({code,games,known,tried},stop);
 const batch={code,links:[],rows:[],tried:[]};
 const matches=directory(await read(sheetSource(code).url),code);
 const links=batch.links=linksFor(games,matches);
 if(!links.length)return batch;
 const ids=new Set(links.flatMap(x=>x.teams));
 const coverage=new Map([...ids].map(t=>[t,known.filter(r=>r.slice(1).includes(t)).length]));
 const skipped=new Set([...tried,...known.map(r=>r[0])]);
 const pool=matches.filter(m=>m.status.finished&&!m.status.awarded&&!m.status.cancelled&&m.status.reason?.short==='FT'&&
   ms(m.status.utcTime)+21600000<=Date.now()&&ms(m.status.utcTime)>Date.now()-300*day&&/^\d+$/.test(m.id)&&!skipped.has(m.id))
   .sort((a,b)=>ms(b.status.utcTime)-ms(a.status.utcTime));
 const target=known.length?11:7;
 let count=0;
 for(const m of pool){
  if(limited||Date.now()>stop||count>=110)break;
  const teams=[m.home.id,m.away.id];
  if(known.length+batch.rows.length>=32&&!teams.some(id=>coverage.has(id)&&coverage.get(id)<target))continue;
  count++;
  try{
   const row=historyRow(await read('https://www.fotmob.com/match/'+m.id),m,code,Date.now());
   if(!row){batch.tried.push(m.id);continue}
   batch.rows.push(row);
   teams.forEach(id=>{if(coverage.has(id))coverage.set(id,coverage.get(id)+1)});
  }catch{batch.errors=(batch.errors??0)+1}
 }
 return batch;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [input,output]=process.argv.slice(2),plan=JSON.parse(fs.readFileSync(input)),batches=[];
 const stop=Date.now()+22*60000;
 for(const group of plan.groups){
  if(limited||Date.now()>stop)break;
  try{
   const b=await collect(group,stop);batches.push(b);
   console.log(group.code,'linked',b.links.length,'reports',b.rows.length,'incomplete',b.tried.length,'unavailable',b.errors??0);
  }catch{console.log('::warning::Directory unavailable for '+group.code)}
  fs.writeFileSync(output,JSON.stringify(batches));
 }
 if(limited)console.log('::warning::Source limit reached, paused until next scheduled run.');
 fs.writeFileSync(output,JSON.stringify(batches));
}
