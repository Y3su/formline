import {lineupName} from '../core/opening-goal.mjs';
import {validXI} from '../core/xi-trial.mjs';
const root='https://scoutingstats.ai';
const specs={'aus.w.1':['a-league-women',1583,'A-League Women'],'afc.champions':['afc-champions-league-elite',1085,'AFC Champions League Elite']};
const team=(g,side)=>{
 const name=g[side].trim();
 return g.code==='aus.w.1'?(name==='Western Sydney'?'Western Sydney Wanderers':name)+' W':name;
};
export function scoutXI(g,h,url,at){
 const spec=specs[g.code];
 if(!spec||!h.match(/id="p11-board-h">(?:Predicted|Projected) line-ups</))return;
 const [slug,id,label]=spec;
 const events=[...h.matchAll(/<script type="application\/ld\+json">([^]*?)<\/script>/g)]
  .map(x=>JSON.parse(x[1])).filter(e=>e['@type']==='SportsEvent'&&e.url===url);
 if(events.length!==1)return;
 const event=events[0];
 if(event.sport!=='Soccer'||event.organizer?.url!==root+'/league/'+id+'/'+slug||event.organizer.name!==label||
   event.eventStatus!=='https://schema.org/EventScheduled'||Date.parse(event.startDate)!==Date.parse(g.start))return;
 const ids=new Set(),names=[];
 for(const side of ['home','away']){
  const club=event[side+'Team'];
  if(club?.['@type']!=='SportsTeam'||lineupName(club.name)!==lineupName(team(g,side))||club.athlete?.length!==11)return;
  for(const player of club.athlete){
   const key=player.url?.match(/^https:\/\/scoutingstats\.ai\/player\/[^/]+-(\d+)\/$/)?.[1];
   if(!key||ids.has(key)||player['@type']!=='Person')return;
   ids.add(key);
  }
  names.push(club.athlete.map(p=>p.name));
 }
 const report={kind:'predicted',at,url,names};
 if(validXI(report,g.start,Date.parse(at),g.code))return report;
}
export async function scouting(g,get){
 const spec=specs[g.code];if(!spec)return;
 if(g.savedPreview?.startsWith(root+'/'+spec[0]+'/')&&/^https:\/\/scoutingstats\.ai\/[a-z0-9-]+\/[a-z0-9-]+\/\d+$/.test(g.savedPreview)){
  const d=await get(g.savedPreview);
  const x=scoutXI(g,d.value,g.savedPreview,d.at);
  if(x)return x;
 }
 const day=new Date(g.start).toISOString().slice(0,10);
 const {value}=await get(root+'/fixtures/'+day);
 const fixture=lineupName(team(g,'home')+' v '+team(g,'away'));
 const matches=new Set([...value.matchAll(/href="(\/([a-z0-9-]+)\/([a-z0-9-]+)\/\d+)"/g)]
  .filter(m=>m[2]===spec[0]&&lineupName(m[3])===fixture).map(m=>m[1]));
 if(matches.size!==1)return;
 const url=root+[...matches][0],d=await get(url);
 return scoutXI(g,d.value,url,d.at);
}

// One directory request per UTC day per save. Never send job credentials upstream.
export function previewReader(){
 const cache=new Map();
 return url=>{
  if(!cache.has(url))cache.set(url,(async()=>{
   if(new URL(url).origin!==root||cache.size>=8)throw Error('Invalid preview request');
   const res=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(6000)});
   if(!res.ok)throw Error('Preview unavailable');
   const value=await res.text();
   return {value,at:new Date().toISOString()};
  })());
  return cache.get(url);
 };
}
