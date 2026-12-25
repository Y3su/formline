import {validXI} from '../dist/core/xi-trial.mjs';
import {lineupName} from '../dist/core/opening-goal.mjs';
import {formation} from '../dist/core/opening-style.mjs';
const root='https://ninjascore.com',directory=root+'/league/a-league-women-245';
const team=(g,s)=>(g[s].trim()==='Western Sydney'?'Western Sydney Wanderers':g[s].trim())+' W';
export function ninjaReport(g,h,url,at){
 if(g.code!=='aus.w.1'||!h.includes('ns-probable__badge">Our projection</span>'))return;
 const events=[...h.matchAll(/<script type="application\/ld\+json">([^]*?)<\/script>/g)].map(m=>JSON.parse(m[1])).filter(x=>x['@type']==='SportsEvent');
 const [event]=events;
 if(events.length!==1||event.url!==url||event.sport!=='Soccer'||event.organizer?.url!==directory||
  event.eventStatus!=='https://schema.org/EventScheduled'||Date.parse(event.startDate)!==Date.parse(g.start))return;
 const lists=[...h.matchAll(/<ul class="ns-lineup__list" aria-label="([^"]+): Starting XI">([^]*?)<\/ul>/g)];
 if(lists.length!==2)return;
 const names=[],roles=[];
 for(const [i,s] of ['home','away'].entries()){
  const expected=lineupName(team(g,s));
  if(lineupName(event[s+'Team']?.name)!==expected||lineupName(lists[i][1])!==expected)return;
  const players=[...lists[i][2].matchAll(/ns-lineup__player">([^<]+)<\/span><span class="ns-lineup__pos">([GDMF])<\/span>/g)];
  if(players.length!==11||players.filter(p=>p[2]==='G').length!==1)return;
  names.push(players.map(p=>p[1].replaceAll('&#x27;',"'").trim()));
  roles.push(players.map(p=>({G:'keeper',D:'defence',M:'other',F:'attack'})[p[2]]));
 }
 const formations=[...h.matchAll(/ns-lineup__formation ns-num">([\d-]+)<\/span>/g)].map(m=>formation(m[1]));
 const report={kind:'predicted',url,at,names,roles,...(formations.length===2&&formations.every(Boolean)?{formations}:{})};
 if(validXI(report,g.start,Date.parse(at),g.code))return report;
}
export async function ninja(g,get){
 if(g.code!=='aus.w.1')return;
 const h=(await get(directory)).value,pair=lineupName(team(g,'home')+' '+team(g,'away'));
 const paths=new Set([...h.matchAll(/href="(\/match\/([a-z0-9-]+)-\d+)"/g)].filter(m=>lineupName(m[2])===pair).map(m=>m[1]));
 if(paths.size!==1)return;
 const url=root+[...paths][0],d=await get(url);
 return ninjaReport(g,d.value,url,d.at);
}
