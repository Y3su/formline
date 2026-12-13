import {openingSample,openingMinimum} from './opening-competition.mjs';
import {DAYS,HOURS} from './math.mjs';

// An observation stores only valid goals strictly before 05:00.
// Unknown timing cannot count as a goalless start.
export function cleanRows(rows){
  const seen=new Map(),conflicts=new Set();
  for(const row of rows){
    const [key,season,start,h,a,goals]=row;
    if(!key||!h||!a||h===a||!Number.isInteger(season)||!Number.isFinite(Date.parse(start)))continue;
    if(!Array.isArray(goals)||!goals.every(g=>Array.isArray(g)&&(g[0]===h||g[0]===a)&&Number.isInteger(g[1])&&g[1]>=0&&g[1]<300))continue;
    const old=seen.get(key);
    if(old&&JSON.stringify(old.slice(0,7))!==JSON.stringify(row.slice(0,7)))conflicts.add(key);
    if(!old||(Date.parse(row[9])||0)>(Date.parse(old[9])||0))seen.set(key,row);
  }
  return [...seen.values()].filter(r=>!conflicts.has(r[0]));
}
export function indexHistory(archive){
  return Object.fromEntries(Object.entries(archive.competitions).map(([id,c])=>[id,cleanRows(c.rows).sort((a,b)=>Date.parse(b[2])-Date.parse(a[2]))]));
}
const involves=(r,id)=>r[3]===id||r[4]===id;
function past(rows,year,phase,at){
  return rows.filter(r=>r[1]===year&&r[6]===phase&&Date.parse(r[2])+6*HOURS<=at&&(!r[9]||Date.parse(r[9])<=at));
}
export function previousTier(index,league,id,year,at){
  if(!/^[a-z]{3}\.[123]$/.test(league)||!/^\d+$/.test(id))return null;
  const found=Object.keys(index).filter(k=>k.startsWith(league.slice(0,4))&&
    past(index[k],year-1,'league',at).some(r=>involves(r,id)));
  if(found.length!==1||Math.abs(Number(found[0].at(-1))-Number(league.at(-1)))!==1)return null;
  return found[0];
}
function sideRates(rows){
  return [3,4].map(col=>(rows.reduce((n,r)=>n+Number(r[5].some(g=>g[0]===r[col])),0)+0.7)/(rows.length+10));
}
// Shrink each club's relative attack and defence toward 1. Adjust for venue,
// recency and the scoring environment of the division where it played.
function relative(rows,id,side,at,rates,prior=null){
  let n=0,score=0,concede=0,expectedFor=0,expectedAgainst=0;
  for(const r of rows){
    if(!involves(r,id)||at-Date.parse(r[2])>540*DAYS)continue;
    const home=r[3]===id,venue=home?0:1;
    const w=(side===venue?1:0.55)*2**(-(at-Date.parse(r[2]))/(240*DAYS));
    score+=w*Number(r[5].some(g=>g[0]===id));
    concede+=w*Number(r[5].some(g=>g[0]!==id));
    expectedFor+=w*rates[venue]; expectedAgainst+=w*rates[1-venue];
    if(++n===30)break;
  }
  const carry=prior?0.5*Math.max(0,1-n/20):0;
  const factor=(hits,expected,rate,key)=>(hits+12*rate*(1+carry*((prior?.[key]??1)-1)))/(expected+12*rate);
  return {n,attack:factor(score,expectedFor,rates[side],'attack'),defence:factor(concede,expectedAgainst,rates[1-side],'defence')};
}
export function attackPair(average,rates,teams){
  // Competing first-goal hazards avoid double-counting games where both score.
  const weights=teams.map((club,i)=>rates[i]*Math.sqrt(club.attack*teams[1-i].defence));
  return 1-Math.pow(1-average,(weights[0]+weights[1])/(rates[0]+rates[1]));
}
export function estimateEarly(index,league,{season,phase,home,away,start},at){
  const t=Date.parse(at);
  if(!(t<Date.parse(start))||!phase||!index[league])return null;
  const {rows,seasons}=openingSample(index[league],season,phase,at);
  if(rows.length<openingMinimum)return null;
  const early=rows.filter(r=>r[5].length).length,average=early/rows.length;
  const history=[...past(index[league],season,phase,t),...past(index[league],season-1,phase,t)];
  const rates=sideRates(rows);
  const ids=[String(home),String(away)];
  const clubs=ids.map((id,i)=>relative(history,id,i,t,rates));
  const moves=[];
  const adjusted=clubs.map((c,i)=>{
    if(c.n>=20)return c;
    const old=previousTier(index,league,ids[i],season,t);
    if(!old)return c;
    const oldRows=past(index[old],season-1,'league',t);
    if(oldRows.length<openingMinimum)return c;
    const prior=relative(oldRows,ids[i],i,t,sideRates(oldRows));
    if(prior.n<4)return c;
    moves.push({side:i,from:old,to:league,group:old.at(-1)+'→'+league.at(-1),n:prior.n});
    return relative(history,ids[i],i,t,rates,prior);
  });
  const team=clubs.every(c=>c.n>=4)?attackPair(average,rates,clubs):null;
  const transfer=moves.length&&clubs.every((c,i)=>c.n>=4||moves.some(m=>m.side===i))?attackPair(average,rates,adjusted):null;
  return {average,sample:rows.length,noGoals:rows.length-early,seasons,team,transfer,moves,clubs};
}
export function releasedEstimate(result,report){
  const groups=[...new Set(result.moves.map(m=>m.group))];
  if(report?.selected==='adjusted'&&result.transfer!=null&&groups.length===1&&report.allowed.includes(groups[0]))
    return {yes:result.transfer,method:'Adjusted division history'};
  if(report?.teamVsAverage?.improves&&result.team!=null)return {yes:result.team,method:'Team matchup'};
  return {yes:result.average,method:'Competition average'};
}
