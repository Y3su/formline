import {sameClub,read} from './player-sources.mjs';
import {lineupName} from '../core/opening-goal.mjs';
const root='https://www.laliga.com/es-US/';
export const spanish={'esp.1':['laliga-easports','LALIGA EA SPORTS'],'esp.2':['laliga-hypermotion','LALIGA HYPERMOTION'],'esp.copa_del_rey':['copa-del-rey','Copa del Rey']};
const sides=['home','away'];
const club=(name,t)=>!!name&&sameClub({name:name.replaceAll('-',' ').replace(/\s+(?:BP|Balompié SAD)$/i,'')},t);
export async function spanishMatch(e,id,past,get=read){
 const [token,league]=spanish[id];
 const dirs=await Promise.allSettled((id==='esp.copa_del_rey'?['laliga-hypermotion','laliga-easports']:[token]).map(x=>get(root+x+'/clubes',86400000,'text')));
 const clubs=[...new Set(dirs.flatMap(r=>[...(r.value?.value??'').matchAll(/clubes\/([a-z0-9-]+)/g)].map(m=>m[1])))];
 for(const side of sides){
  const hits=clubs.filter(c=>club(c,e[side]));
  if(hits.length!==1)continue;
  const list=await get(root+'clubes/'+hits[0]+'/'+(past?'resultados':'proximos-partidos'),600000,'text');
  const urls=new Set();
  for(const [,json] of list.value.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)){
   let g;try{g=JSON.parse(json)}catch{continue}
   if(g?.['@type']==='SportsEvent'&&Date.parse(g.startDate)===Date.parse(e.start)&&sides.every(s=>club(g[s+'Team']?.name,e[s]))&&
    /^https:\/\/www\.laliga\.com\/partido\/temporada-[a-z0-9-]+$/.test(g.url)&&g.url.includes('-'+token+'-'))urls.add(g.url);
  }
  if(urls.size!==1)continue;
  const url=root+[...urls][0].split('.com/')[1];
  const {value,at}=await get(url,past?86400000:45000,'text');
  const props=JSON.parse(value.match(/<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s)?.[1]).props.pageProps;
  const m=props.match;
  if(m.competition.name!==league||Date.parse(m.date)!==Date.parse(e.start)||!sides.every(s=>club(m[s+'_team'].name,e[s])||club(m[s+'_team'].slug,e[s])))throw Error('LaLiga fixture mismatch');
  return {props,url,at};
 }
 throw Error('LaLiga match unavailable');
}
export function spanishXI({props,url,at},start){
 if(props.match.status!=='PreMatch'||!(Date.parse(at)<Date.parse(start)))return null;
 const ids=new Set();
 const names=sides.map(s=>(props.data?.lineups?.[s]?.starts??[]).map(p=>{
  if(p.status!=='start'||!p.id||ids.has(String(p.id)))throw Error('Invalid starter');
  ids.add(String(p.id));return p.person.name;
 }));
 if(!names.every(ns=>ns.length===11&&ns.every(n=>n&&lineupName(n))&&new Set(ns.map(lineupName)).size===11))return null;
 return {source:{url,name:'LaLiga · starting lineups'},observedAt:at,official:true,confirmed:true,untimed:true,names};
}
export async function spanishClock(f,id,get=read){
 const {props:{match:m,events},url}=await spanishMatch({start:f.start,home:{name:f.homeName},away:{name:f.awayName}},id,true,get);
 if(m.status!=='FullTime'||!f.score||!events?.length||!sides.every((s,i)=>m[s+'_score']===f.score[i]))return null;
 const counts=[0,0],openingGoals=[];
 for(const g of events.filter(g=>g.match_event_kind?.collection==='goal')){
  const i=sides.findIndex(s=>m[s+'_team'].id===g.lineup?.team?.id);
  if(i<0||!['FirstHalf','SecondHalf'].includes(g.period)||!Number.isInteger(g.minute)||g.minute<0||!Number.isInteger(g.second)||g.second<0||g.second>=60)return null;
  counts[i]++;
  if(g.period==='FirstHalf'&&g.minute<5)openingGoals.push({teamId:f[sides[i]],seconds:g.minute*60+g.second});
 }
 return counts.every((n,i)=>n===f.score[i])?{url,openingGoals}:null;
}
