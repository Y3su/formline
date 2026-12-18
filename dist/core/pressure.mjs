import {lineupName} from './opening-goal.mjs';
import labelsByClub from '../data/style-names.json' with {type:'json'};
import {formation} from './opening-style.mjs';

export const pressureVersion='opening-pressure-1';
const sum=xs=>xs.reduce((x,y)=>x+y,0);
const pressure=s=>s.shots+0.5*s.box+0.25*s.corners;
const smooth=(xs,baseline,n)=>(sum(xs)+n*baseline)/(xs.length+n);
const clip=x=>Math.max(-.35,Math.min(.35,x));

function club(rows,id,side,updates,mean){
 const last=rows.filter(r=>r.h===id||r.a===id).slice(0,12).map(r=>{
  const i=Number(r.a===id);
  return {match:r,team:r.stats[i],opp:r.stats[1-i]};
 });
 if(last.length<4)return null;
 const base=last.find(r=>r.team.xi.length===11&&r.team.shape);
 if(!base)return null;
 const news=updates.filter(u=>u.side===side);
 const report=news.filter(u=>u.type==='lineup'&&u.players?.filter(p=>p.starter).length===11)
   .sort((a,b)=>Number(b.confirmed===true)-Number(a.confirmed===true)||Number(!!b.officialSheet)-Number(!!a.officialSheet)||
    Date.parse(b.observedAt??b.at)-Date.parse(a.observedAt??a.at))[0];
 const confirmed=report?.confirmed===true;
 const out=new Set(news.filter(u=>u.type==='availability'&&u.confirmed===true&&['out','suspended'].includes(u.status)).map(u=>lineupName(u.player)));
 const known=new Set(last.flatMap(x=>x.team.xi));
 const identity=p=>{
  const raw=lineupName(p.name);
  if(known.has(raw))return raw;
  if(report?.officialSheet){
   const ids=[...new Set((p.aliases??[]).map(lineupName).filter(k=>known.has(k)&&k.length>=5))];
   if(ids.length===1)return ids[0];
  }
  if(!report?.pressXI)return raw;
  const possible=[...known].filter(key=>{
   const parts=labelsByClub[id]?.[key]?.split(' ')??[];
   return parts.some((_,i)=>i>0&&lineupName(parts.slice(i).join(' '))===raw);
  });
  return possible.length===1?possible[0]:raw;
 };
 const list=report?.players.filter(p=>p.starter).map(identity)??base.team.xi;
 const labels=Object.fromEntries((report?.players??[]).filter(p=>p.starter).map(p=>[identity(p),p.name]));
 const names=[...new Set(list.filter(n=>n&&(confirmed||!out.has(n))))];
 if(names.length<7||(confirmed||report?.pressXI)&&names.length!==11)return null;
 const reportedShape=formation(report?.formation);
 const shape=reportedShape??base.team.shape;
 const similar=last.filter(x=>x.team.shape===shape);
 const attack=smooth(last.map(x=>pressure(x.team)),mean,8);
 const defence=smooth(last.map(x=>pressure(x.opp)),mean,8);
 const tactics=[smooth(similar.map(x=>pressure(x.team)),attack,8)-attack,
   smooth(similar.map(x=>pressure(x.opp)),defence,8)-defence];
 // Shooting contributions relative to a typical starting place at this club.
 // Unmatched players contribute no change. Overlap also adjusts shots allowed.
 const complete=last.filter(x=>x.team.xi.length===11);
 const rate=smooth(complete.map(x=>x.team.shooters.length),mean*.65,4)/11;
 let matched=0;
 const contributions=names.map(name=>{
  const starts=complete.filter(x=>x.team.xi.includes(name));
  if(starts.length)matched++;
  return (sum(starts.map(x=>x.team.shooters.filter(n=>n===name).length))-rate*starts.length)/(starts.length+8);
 });
 if(matched<6)return null;
 const overlap=complete.map(x=>x.team.xi.filter(n=>names.includes(n)).length/11);
 const shared=sum(overlap)/complete.length;
 const personnel=[sum(contributions),sum(complete.map((x,i)=>(overlap[i]-shared)*(pressure(x.opp)-defence)))/(complete.length+6)];
 const totals=key=>sum(last.map(x=>x.team[key]));
 return {id,n:last.length,shots:totals('shots'),box:totals('box'),corners:totals('corners'),
  allowed:sum(last.map(x=>x.opp.shots)),names,matched,shape,shapeMatches:similar.length,
  xi:confirmed?'Confirmed':report?'Reported':'Last XI',shapeFromReport:!!reportedShape,
  labels,reportURL:base.match.url,source:report?.source?.url,observed:report?.observedAt??report?.at,lastId:base.match.id,lastStart:base.match.start,
  seen:base.match.seen,attack,defence,tactics,personnel};
}

export function openingPressure(history,fixture,at,pair,updates=[]){
 const time=Date.parse(at);
 if(!pair||!(time<Date.parse(fixture.start)))return null;
 const news=updates.filter(u=>u.source?.url?.startsWith('https://')&&Date.parse(u.observedAt??u.at)<=time&&
   (!u.sourceUpdatedAt||Date.parse(u.sourceUpdatedAt)<=time)&&(!u.eventId||u.eventId===fixture.eventId));
 const rows=history.filter(r=>r.phase===fixture.phase&&r.season===fixture.season&&
  Date.parse(r.start)+21600000<=time&&(!r.available||Date.parse(r.available)<=time)).sort((a,b)=>Date.parse(b.start)-Date.parse(a.start));
 if(rows.length<30)return null;
 const mean=sum(rows.map(r=>pressure(r.stats[0])+pressure(r.stats[1])))/(2*rows.length);
 if(!mean)return null;
 const clubs=['home','away'].map(side=>club(rows,String(fixture[side]),side,news,mean));
 if(!clubs.every(Boolean))return null;
 // Fixed conservative effects on first-goal odds. Re-normalise all three outcomes.
 const adjust=(useShape,useXI)=>{
  const weights=clubs.map((c,i)=>{
   const rival=clubs[1-i];
   const pace=(c.attack+rival.defence-2*mean)*.25;
   const tactics=useShape?(c.tactics[0]+rival.tactics[1])*.15:0;
   const xi=useXI?(c.personnel[0]+rival.personnel[1])*.35:0;
   return (i?pair.awayFirst:pair.homeFirst)*Math.exp(clip(pace+tactics+xi));
  });
  return sum(weights)/(1-pair.yes+sum(weights));
 };
 return {version:pressureVersion,clubs,pace:adjust(false,false),tactics:adjust(true,false),yes:adjust(true,true)};
}
