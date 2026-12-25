import {lineupName} from '../dist/core/opening-goal.mjs';
import {validXI} from '../dist/core/xi-trial.mjs';
const root='https://mediapronos.com/';
const aliases={'Club Brugge':'Club Brugge KV','Royal Charleroi SC':'RC Sporting Charleroi','Cercle Brugge KSV':'Cercle Brugge',
 'OH Leuven':'Oud-Heverlee Leuven','Union St.-Gilloise':'Royale Union Saint-Gilloise','Racing Genk':'KRC Genk',
 'Antwerp':'Royal Antwerp FC','Zulte-Waregem':'SV Zulte Waregem','Waasland-Beveren':'SK Beveren',
 'Anderlecht':'RSC Anderlecht','Sint-Truidense':'Sint-Truidense VV'};
const same=(name,s)=>[name,aliases[name]].some(x=>x&&lineupName(x)===lineupName(s));
export function belgianXI(g,h,url,at){
 if(g.code!=='bel.1'||!h.includes('Composition probable')||!h.includes('"sport":"Football"')||
    !h.includes('"organizer":{"@type":"SportsOrganization","name":"Pro League"')||
    !h.includes('"eventStatus":"https://schema.org/EventScheduled"'))return;
 const teams=h.match(/"homeTeam":\{"@type":"SportsTeam","name":"([^"]+)"\},"awayTeam":\{"@type":"SportsTeam","name":"([^"]+)"\},"startDate":"([^"]+)"/);
 if(!teams||!same(g.home,teams[1])||!same(g.away,teams[2])||Date.parse(teams[3])!==Date.parse(g.start))return;
 const updated=h.match(/"dateModified":"([^"]+)"/)?.[1];
 if(!(Date.parse(updated)>Date.parse(g.start)-7*86400000))return;
 const names=[[],[]],roles=[[],[]],ids=new Set();
 for(const m of h.matchAll(/aria-label="([^"]+?) · [^"]+" href="#player-(home|away)-(\d+)"/g)){
  const [,name,side,id]=m,i=Number(side==='away');
  if(ids.has(id))return;
  ids.add(id);
  const profile=h.split('id="player-'+side+'-'+id+'"')[1]?.split('</details>')[0];
  const pos=profile?.match(/<dt>Poste<\/dt><dd>([^<]+)/)?.[1]??'';
  roles[i].push(pos==='Gardien'?'keeper':/^(Défenseur|Latéral)/.test(pos)?'defence':/^(Attaquant|Ailier)/.test(pos)?'attack':'other');
  names[i].push(name.replace(/&#0?39;|&apos;|&rsquo;/g,"'"));
 }
 const x={kind:'predicted',names,roles,at,updated,url};
 if(roles.every(a=>a.filter(r=>r==='keeper').length===1)&&validXI(x,g.start,Date.parse(at),g.code))return x;
}
export async function belgium(g,get){
 const index=await get(root+'sitemap_index.xml');
 const maps=[...index.value.matchAll(/<loc>(https:\/\/mediapronos\.com\/post-sitemap\d*\.xml)<\/loc>\s*<lastmod>([^<]+)/g)]
  .filter(m=>Date.parse(m[2])>Date.parse(g.start)-7*86400000).slice(-3);
 const day=new Intl.DateTimeFormat('fr-BE',{day:'2-digit',month:'2-digit',timeZone:'Europe/Brussels'}).format(new Date(g.start)).replace(/\D/g,'');
 for(const m of maps.reverse()){
  const doc=await get(m[1]);
  for(const row of doc.value.matchAll(/<loc>(https:\/\/mediapronos\.com\/pronostic-([a-z0-9-]+)-compo-probable-(\d\d)-(\d\d)\/)<\/loc>/g)){
   if(row[3]+row[4]!==day||![g.home,aliases[g.home]].some(x=>x&&lineupName(row[2]).startsWith(lineupName(x))))continue;
   const d=await get(row[1]),x=belgianXI(g,d.value,row[1],d.at);
   if(x)return x;
  }
 }
}
