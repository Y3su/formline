import {belgium} from './xi-belgium.mjs';
import {lineupName} from '../dist/core/opening-goal.mjs';
import {formation} from '../dist/core/opening-style.mjs';
const ms=Date.parse;
const feeds={'eng.2':['english-championship','championship'],'eng.3':['english-league-one','league-one'],
 'eng.4':['english-league-two','league-two'],'sco.1':['scottish-premiership','scottish-premiership'],
 'aus.1':['australian-a-league','a-league'],'afc.champions':['afc-champions-league','afc-champions-league'],
 'por.1':[null,'primeira-liga'],'bel.1':[null,'belgian-pro-league'],'aus.w.1':[null,'a-league-women']};
const aliases={
 'eng.2':{'Bolton Wanderers':'Bolton','Sheffield United':'Sheffield Utd|Sheff Utd','Blackburn Rovers':'Blackburn','Birmingham City':'Birmingham','Cardiff City':'Cardiff','Charlton Athletic':'Charlton','Lincoln City':'Lincoln','West Bromwich Albion':'West Brom','Preston North End':'Preston','Derby County':'Derby','Queens Park Rangers':'QPR','Stoke City':'Stoke','West Ham United':'West Ham','Norwich City':'Norwich','Wolverhampton Wanderers':'Wolves','Swansea City':'Swansea'},
 'eng.3':{'Bradford City':'Bradford','Stockport County':'Stockport','Burton Albion':'Burton','Sheffield Wednesday':'Sheffield Wed|Sheff Weds','Doncaster Rovers':'Doncaster','Wigan Athletic':'Wigan','Huddersfield Town':'Huddersfield','Leicester City':'Leicester','Luton Town':'Luton','Mansfield Town':'Mansfield','Milton Keynes Dons':'MK Dons','Cambridge United':'Cambridge Utd|Cambridge','Oxford United':'Oxford Utd','Plymouth Argyle':'Plymouth','Peterborough United':'Peterborough','Wycombe Wanderers':'Wycombe'},
 'eng.4':{'Colchester United':'Colchester','Cheltenham Town':'Cheltenham','Northampton Town':'Northampton','Crawley Town':'Crawley','Exeter City':'Exeter','Newport County':'Newport','Fleetwood Town':'Fleetwood','Crewe Alexandra':'Crewe','Oldham Athletic':'Oldham','Rotherham United':'Rotherham','Salford City':'Salford','Grimsby Town':'Grimsby','Shrewsbury Town':'Shrewsbury','Swindon Town':'Swindon','Tranmere Rovers':'Tranmere','Accrington Stanley':'Accrington'},
 'sco.1':{'Heart of Midlothian':'Hearts','Dundee United':'Dundee Utd'},
 'ita.2':{'US Avellino':'Avellino','Hellas Verona':'Verona'},
 'aus.1':{'Western Sydney Wanderers FC':'Western Sydney Wanderers','Macarthur FC':'Macarthur','Melbourne City FC':'Melbourne City','Adelaide United FC':'Adelaide United','Central Coast Mariners FC':'Central Coast Mariners'},
 'aus.w.1':{'Western Sydney':'Western Sydney Wanderers FC (W)','Melbourne City':'Melbourne City FC (W)','Sydney FC':'Sydney FC (W)','Adelaide United':'Adelaide United (W)','Central Coast Mariners':'Central Coast Mariners (W)','Canberra United':'Canberra United FC (W)'},
 'bel.1':{'Royal Charleroi SC':'Sporting Charleroi','KV Kortrijk':'Kortrijk','Cercle Brugge KSV':'Cercle Brugge','KVC Westerlo':'Westerlo','Waasland-Beveren':'SK Beveren','Sint-Truidense':'St.Truiden','KAA Gent':'Gent','Antwerp':'Royal Antwerp'},
 'por.1':{'Estrela':'Estrela da Amadora'}
};
export const alternatives=(g,side)=>(aliases[g.code]?.[g[side].trim()]??'').split('|').filter(Boolean);
const clean=x=>x.replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/&#0?39;|&apos;|&rsquo;/g,"'").replace(/\s+/g,' ').trim();
const pair=(g,names)=>names.length===2&&['home','away'].every((s,i)=>[g[s],...alternatives(g,s)].some(a=>lineupName(a)===lineupName(clean(names[i]))));
const roles=lines=>lines.flatMap((a,i)=>a.map(()=>i===0?'keeper':i===1?'defence':i===lines.length-1?'attack':'other'));
function preview(g,teams,url,at,dates){
 if(!pair(g,teams.map(x=>x.club))||!dates.length||!dates.every(d=>ms(d)<=ms(at)&&ms(d)>ms(g.start)-7*86400000)||ms(at)>=ms(g.start))return;
 const names=teams.map(t=>t.lines.flat());
 if(!names.every(a=>a.length===11&&a.every(n=>lineupName(n)&&n.length<90&&!/[\/?&]/.test(n))&&new Set(a.map(lineupName)).size===11))return;
 return {kind:'predicted',names,url,at,updated:new Date(Math.max(...dates.map(ms))).toISOString(),roles:teams.map(t=>t.roles??roles(t.lines)),formations:teams.map(t=>formation(t.shape))};
}
function lines(text){return clean(text).split(';').map(s=>s.split(',').map(n=>n.trim()))}
export function stats(g,h,url,at){
 const league=feeds[g.code]?.[0]?.replaceAll('-',' ');
 const desc=h.match(/<meta name="description" content="([^"]*)"/i)?.[1]?.toLowerCase();
 const kick=h.match(/kick-off date\/time:[^]*?<time datetime="([^"]+)"/i);
 if(!league||!desc?.replaceAll('-',' ').includes(league)||!kick||ms(kick[1])!==ms(g.start))return;
 const dates=[...h.slice(0,kick.index).matchAll(/<time datetime="([^"]+)"/g)].map(x=>x[1]);
 const teams=[...h.matchAll(/<h2>([^<]+) team news<\/h2>((?:(?!<h2>)[^])*?)<strong>Predicted XI\s*\(([\d-]+)\):\s*<\/strong>([^]*?)<\/p>/gi)]
  .map(m=>({club:m[1],shape:m[3],lines:lines(m[4])}));
 return preview(g,teams,url,at,dates);
}
function local(start,zone){
 return Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:zone,month:'short',day:'numeric',year:'numeric',hourCycle:'h23',hour:'2-digit',minute:'2-digit'}).formatToParts(ms(start)).map(p=>[p.type,p.value]));
}
export function mole(g,h,url,at){
 const league=feeds[g.code]?.[1];
 if(!league||!h.includes('href="/football/'+league+'/')||!h.includes('_game_'))return;
 const {month,day,year,hour,minute}=local(g.start,'Europe/London');
 if(!h.includes('<div class="date">'+month+' '+day+', '+year+' '+(+hour%12||12)+'.'+minute+(+hour>=12?'pm':'am')+'</div>'))return;
 const dates=[...h.matchAll(/"date(?:Modified|Published)":\s*"([^"]+)"/g)].map(m=>m[1]);
 const teams=[...h.matchAll(/<strong>([^<]+) possible starting lineup:<\/strong><\/p><p>([^]*?)<\/p>/gi)].map(m=>({club:m[1],lines:lines(m[2])}));
 return preview(g,teams,url,at,dates);
}
export const italy='https://www.fiuh.it/probabili-formazioni/serie-b/';
export function serieB(g,h,at){
 if(g.code!=='ita.2'||!h.includes('Probabili formazioni Serie B')||!(ms(g.start)>ms(at)&&ms(g.start)-ms(at)<72*3600000))return;
 const {day,hour,minute}=local(g.start,'Europe/Rome');
 const month=new Intl.DateTimeFormat('en',{timeZone:'Europe/Rome',month:'2-digit'}).format(ms(g.start));
 const tag=day.padStart(2,'0')+'/'+month+' '+hour+':'+minute;
 const matches=[];
 for(const block of h.matchAll(/<section class="card prob-partita"[^>]*>([^]*?)<\/section>/g)){
  if(!block[1].includes(tag+'</small>'))continue;
  const teams=[...block[1].matchAll(/<h3>([^<]+)<\/h3><ol class="prob-undici">([^]*?)<\/ol>/g)].map(m=>{
   const players=[...m[2].matchAll(/<li><span class="ruolo r([PDCA])">.<\/span>\s*<a [^>]+>([^<]+)<\/a>/g)];
   return {club:m[1],lines:[players.map(p=>clean(p[2]))],roles:players.map(p=>({P:'keeper',D:'defence',C:'other',A:'attack'})[p[1]])};
  });
  const result=preview(g,teams,italy,at,[at]);
  if(result){delete result.updated;matches.push(result)}
 }
 if(matches.length===1)return matches[0];
}
export async function secondary(g,get){
 let failed=false;
 if(g.code==='ita.2'){const d=await get(italy);return serieB(g,d.value,d.at)}
 if(g.code==='bel.1'){try{const x=await belgium(g,get);if(x)return x}catch{failed=true}}
 const feed=feeds[g.code];if(!feed)return;

 if(feed[0])try{
  const h=(await get('https://www.thestatszone.com/football/'+feed[0])).value;
  for(const u of new Set([...h.matchAll(/href="(https:\/\/www\.thestatszone\.com\/([a-z0-9-]+)-vs-([a-z0-9-]+)-preview-[a-z0-9-]+-\d+)"/g)].filter(m=>pair(g,m.slice(2))).map(m=>m[1])).values().take(2)){
   const d=await get(u),report=stats(g,d.value,u,d.at);if(report)return report;
  }
 }catch{failed=true}
 const h=(await get('https://www.sportsmole.co.uk/football/preview/')).value;
 for(const m of h.matchAll(/href="(\/football\/[a-z0-9-]+\/preview\/[a-z0-9-]+_\d+\.html)" title="([^"]+)"/g)){
  if(!pair(g,m[2].split(/ vs\.? /i)))continue;
  const url='https://www.sportsmole.co.uk'+m[1],d=await get(url),report=mole(g,d.value,url,d.at);
  if(report)return report;
 }
 if(failed)throw Error('Directory unavailable');
}
