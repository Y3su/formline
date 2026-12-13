import {lineupName} from '../dist/core/opening-goal.mjs';

// Reconstruct the earliest conservative cutoff supported by the archived edition.
// This is publication evidence, never a live Formline observation.
export function sheetTime(s){
 const start=Date.parse(s.start);
 if(!Array.isArray(s.players)||s.players.length!==2||!s.players.every(x=>Array.isArray(x)&&x.length===11&&
   x.every(p=>typeof p==='string'&&lineupName(p))&&new Set(x.map(lineupName)).size===11))return null;
 const uefa=s.source==='UEFA';
 if(uefa){
  const dir={'uefa.champions':'UCL','uefa.europa':'uefacup','uefa.europa.conf':'uefaeuropaconferenceleague'}[s.league];
  if(!dir||!/^\d+$/.test(s.id)||s.url!=='https://www.uefa.com/newsfiles/'+dir+'/'+(s.year+1)+'/'+s.id+'_LU.pdf'||
    !/^[a-f0-9]{64}$/.test(s.sha256))return null;
 }else if(s.source!=='Guardian'||s.league!=='eng.1'||!/^https:\/\/www\.theguardian\.com\/football\/live\/[^?#]+premier-league[^?#]*\?page=with:block-([a-f0-9]{24})#block-\1$/.test(s.url)||
   Date.parse(s.modified)<Date.parse(s.published))return null;
 const dates=(uefa?[s.printed,s.created,s.revised,s.modified]:[s.published,s.modified]).map(Date.parse);
 if(!dates.every(t=>start-t>0&&start-t<=5400000&&t<=Date.parse(s.checked)))return null;
 return new Date(Math.max(...dates)).toISOString();
}

export function replayLineup(s,league,event,history,labels){
 const [key,year,start,home,away,,phase]=event;
 const at=sheetTime(s);
 if(!at||league!==s.league||s.key!==key||s.year!==year||s.home!==home||s.away!==away||
    Date.parse(start)!==Date.parse(s.start)||phase!==(league==='eng.1'?'league':'league-phase'))return null;
 const updates=s.players.map((players,i)=>{
  const id=i?away:home;
  const past=history.filter(r=>r.phase===phase&&r.season===year&&(r.h===id||r.a===id)&&
    Date.parse(r.start)+21600000<=Date.parse(at)&&(!r.available||Date.parse(r.available)<=Date.parse(at)))
    .sort((a,b)=>Date.parse(b.start)-Date.parse(a.start)).slice(0,12);
  const known=new Set(past.flatMap(r=>r.stats[Number(r.a===id)].xi));
  // Only resolve short newspaper names against unique surnames in the prior XI pool.
  const resolve=raw=>{
   const name=lineupName(raw);
   if(known.has(name)||s.source!=='Guardian')return raw;
   const matches=[...known].filter(n=>{
    const words=labels[id]?.[n]?.split(' ')??[];
    return words.some((_,k)=>k>0&&lineupName(words.slice(k).join(' '))===name);
   });
   return matches.length===1?matches[0]:raw;
  };
  return {side:i?'away':'home',eventId:key,type:'lineup',confirmed:true,officialSheet:s.source==='UEFA',
   source:{url:s.url,name:s.source},at,sourceUpdatedAt:s.modified,players:players.map(p=>({name:resolve(p),starter:true}))};
 });
 return {at,updates};
}
