import {openingFeed} from './opening-goal.mjs';
export const clockIds={
 'uefa.nations':2395,'fifa.world':606,'uefa.euro':781,'conmebol.america':780,'concacaf.gold':4004,
 'afc.asian.cup':20219,'caf.nations':3908,'fifa.worldq.uefa':786,'fifa.worldq.conmebol':787,
 'sco.1':735,'tur.1':3946,'bel.1':3901,'aut.1':3907,'mex.1':760,'usa.1':770,'bra.1':630,'arg.1':745,
 'afc.champions':3902,'conmebol.libertadores':783,'eng.fa':3918
};
export const clockURL=(code,month)=>openingFeed+code+'/scoreboard?dates='+month+'&limit=1000';
export const tournament=code=>/^(uefa\.|fifa\.|conmebol\.america|concacaf\.|afc\.asian|caf\.)/.test(code);
export function auditMonth(code,month,data,at){
 const id=clockIds[code];
 if(!id||!/^\d{6}$/.test(month)||!data.leagues?.some(l=>l.slug===code&&String(l.id)===String(id))||
  !Array.isArray(data.events)||data.events.length>=1000)throw Error('Incomplete or mismatched soccer board');
 const rows=[],seen=new Set();let total=0,seconds=0,goals=0;
 for(const e of data.events){
  const c=e.competitions?.[0],status=c?.status?.type;
  if(!status?.completed||!['STATUS_FULL_TIME','STATUS_FINAL_ET','STATUS_FINAL_AET','STATUS_FINAL_PEN','STATUS_FINAL_PENALTIES'].includes(status.name)||
    !(Date.parse(c.date)+21600000<=Date.parse(at)))continue;
  if(!c.uid?.includes('~l:'+id+'~')||!/^\d+$/.test(c.id)||!Number.isInteger(e.season?.year)||seen.has(String(c.id)))throw Error('Fixture identity failed');
  seen.add(String(c.id));total++;
  const teams=['home','away'].map(s=>c.competitors?.find(t=>t.homeAway===s));
  if(!teams.every(t=>/^\d+$/.test(t?.id)&&/^\d+$/.test(t.score)))continue;
  const ids=teams.map(t=>String(t.id)),events=(c.details??[]).filter(d=>d.scoringPlay&&!d.shootout);
  if(ids[0]===ids[1]||!teams.every((t,i)=>+t.score===events.filter(g=>String(g.team?.id)===ids[i]).length)||
    !events.every(g=>ids.includes(String(g.team?.id))&&Number.isInteger(g.clock?.value)&&g.clock.value>0&&g.clock.value<9000&&
     !/overturn|disallow|no goal/i.test(g.type?.text??'')))continue;
  for(const g of events){goals++;if(g.clock.value%60)seconds++}
  // A rounded 5' may stand for any instant in that minute.
  if(events.some(g=>g.clock.value===300))continue;
  rows.push([String(c.id),e.season.year,c.date,...ids,events.filter(g=>g.clock.value<300).map(g=>[String(g.team.id),g.clock.value]),'competition']);
 }
 return {url:clockURL(code,month),checkedAt:at,total,seconds,goals,rows};
}
export function verifiedSample(id,months,check,at){
 const now=Date.parse(at),cut=now-(tournament(id)?6*365:730)*86400000;
 const qualified=[],seen=new Map();let total=0,goals=0,seconds=0;
 for(const m of Object.values(months)){
  if(!(Date.parse(m.checkedAt)<=now)||!m.total||!m.rows.some(r=>Date.parse(r[2])>=cut))continue;
  if(m.goals>=10&&m.seconds/m.goals<.65)continue;
  qualified.push(m);total+=m.total;goals+=m.goals;seconds+=m.seconds;
  for(const r of m.rows){
   if(Date.parse(r[2])<cut||Date.parse(r[2])+21600000>now)continue;
   const old=seen.get(r[0]);
   if(old&&JSON.stringify(old.slice(0,7))!==JSON.stringify(r)){seen.set(r[0],null);continue}
   if(!seen.has(r[0]))seen.set(r[0],[...r,m.url,m.checkedAt,m.checkedAt]);
  }
 }
 const rows=[...seen.values()].filter(Boolean).sort((a,b)=>Date.parse(b[2])-Date.parse(a[2]));
 const proof=check&&Date.parse(check.checkedAt)<=now&&check.seconds%60!==0&&Math.ceil(check.seconds/60)===check.minute;
 const ready=!!proof&&rows.length>=100&&rows.length>=.9*total&&goals>=50&&seconds>=.7*goals;
 return {ready,rows,total,seconds,goals,asOf:qualified.map(m=>m.checkedAt).sort().at(-1)};
}
