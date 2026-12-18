import {uefaFixture,read,european} from './player-sources.mjs';
const sides=['home','away'];
export function qualifyingRows(games,identity,year,source,seen,competition='2019'){
 const result=new Map();
 for(const m of games){
  const start=m.kickOffTime?.dateTime,teams=sides.map(s=>String(m[s+'Team']?.id));
  if(m.status!=='FINISHED'||m.round?.phase!=='QUALIFYING'||String(m.competition?.id)!==competition||
   Number(m.seasonYear)!==year||!/^\d+$/.test(m.id)||!teams.every(t=>/^\d+$/.test(t))||teams[0]===teams[1]||
   !teams.some(t=>identity.has(t))||!(Date.parse(start)+21600000<=Date.parse(seen)))continue;
  const ids=teams.map(t=>identity.get(t)??'uefa-'+t);
  const goals=[],counts=[0,0],scorers=m.playerEvents?.scorers;
  if(!Array.isArray(scorers)||!scorers.every(g=>{
   if(['EXTRA_TIME_FIRST_HALF','EXTRA_TIME_SECOND_HALF'].includes(g.phase))return true;
   const i=teams.indexOf(String(g.teamId)),minute=g.time?.minute;
   if(i<0||!['FIRST_HALF','SECOND_HALF'].includes(g.phase)||!Number.isInteger(minute)||minute<1)return false;
   counts[i]++;
   // UEFA displays an ordinal minute. Do not infer exact boundary seconds.
   if(minute===5)return false;
   if(minute<5){
    if(g.phase!=='FIRST_HALF'||!Number.isInteger(g.time.second)||g.time.second<0||g.time.second>59)return false;
    goals.push([ids[i],(minute-1)*60+g.time.second]);
   }
   return true;
  })||!sides.every((s,i)=>counts[i]===m.score?.regular?.[s]))continue;
  result.set(m.id,['qual-'+m.id,year-1,start,...ids,goals,'league-phase',source,seen,seen]);
 }
 return [...result.values()];
}
export async function qualifierSupport(event,get=read){
 const code=event.providerFeed?.split('/')[1];
 if(!Object.hasOwn(european,code))return [];
 if(event.providerFeed!=='soccer/'+code||event.openingPhase!=='league-phase')return [];
 const m=await uefaFixture(event,code,get);
 const ids=new Map(sides.map(s=>[String(m[s].id),String(event[s].id)]));
 if(ids.size!==2)return [];
 const rows=await Promise.all([...ids.keys()].map(async team=>{
  const url='https://match.uefa.com/v5/matches?competitionId='+european[code][0]+'&teamId='+team+'&seasonYear='+m.year+'&limit=50&offset=0';
  const {value,at}=await get(url,86400000);
  if(!Array.isArray(value)||value.length>=50||!value.some(g=>String(g.id)===String(m.id)))throw Error('Incomplete UEFA history');
  return qualifyingRows(value.filter(g=>sides.some(s=>String(g[s+'Team']?.id)===team)),ids,m.year,url,at,european[code][0]);
 }));
 return [...new Map(rows.flat().map(r=>[r[0],r])).values()];
}
