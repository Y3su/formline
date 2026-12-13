import fs from 'node:fs';
import {indexHistory} from '../dist/core/early-matchup.mjs';
import {firstGoalPair} from '../dist/core/first-goal.mjs';
import {clockData} from '../dist/core/clock-data.mjs';
import {openingExpansion} from '../dist/core/opening-competition.mjs';
import {openingPressure,pressureVersion} from '../dist/core/pressure.mjs';
import style from '../dist/data/early-style.json' with {type:'json'};
import {metric,paired} from './validate-team-opening-goals.mjs';
import {currentReports} from '../dist/live/pregame.mjs';
import previous from '../dist/data/uefa-previous-style.json' with {type:'json'};
import sheets from '../dist/data/lineup-archive.json' with {type:'json'};
import names from '../dist/data/style-names.json' with {type:'json'};
import {replayLineup} from './lineup-replay.mjs';
const exclusions=[];
const saved=process.argv.slice(2).flatMap(path=>{
 const doc=JSON.parse(fs.readFileSync(path,'utf8'));
 return Array.isArray(doc)?doc:doc.observations;
});
const samples=[],confirmed=[],leagues={};
function summary(rows){
 const scores=Object.fromEntries(['average','team','pace','tactics','full'].map(k=>[k,metric(rows,k)]));
 return {...scores,vsAverage:paired(rows,'full','average'),vsTeam:paired(rows,'full','team'),
  paceEffect:paired(rows,'pace','team'),shapeEffect:paired(rows,'tactics','pace'),xiEffect:paired(rows,'full','tactics')};
}
for(const [id,history] of Object.entries(indexHistory(clockData))){
 const phase=id.startsWith('uefa.')?'league-phase':'league';
 const newsArchive=sheets.sheets.filter(s=>s.league===id);
 const events=history.filter(r=>r[1]===2026&&r[6]===phase);
 let teamSamples=0;
 const make=(event,at,updates=[])=>{
  const [key,season,start,home,away,goals]=event;
  const fixture={season,start,home,away,phase,eventId:updates[0]?.eventId};
  const pair=firstGoalPair(history,fixture,at);
  if(!pair)return null;
  const state=openingPressure(season===2025?previous[id]:style[id],fixture,at,pair,updates);
  if(!state)return null;
  return {id,key,season,start,home,away,at,observed:Number(!!goals.length),average:pair.average,team:pair.yes,
   pace:state.pace,tactics:state.tactics,full:state.yes,clubs:state.clubs};
 };
 for(const sheet of newsArchive){
  const event=history.find(r=>r[0]===sheet.key);
  const replay=event&&replayLineup(sheet,id,event,sheet.year===2025?previous[id]:style[id],names);
  if(!replay)throw Error('Invalid archive '+sheet.url);
  const sameTime=make(event,replay.at),revision=make(event,replay.at,replay.updates);
  if(!sameTime||!revision?.clubs.every(c=>c.xi==='Confirmed')){
   exclusions.push({league:id,key:sheet.key,reason:sameTime?'Starter matching':'Prior history'});
   continue;
  }
  confirmed.push({...revision,proxy:sameTime.full,source:sheet.source,url:sheet.url,checked:sheet.checked});
 }
 for(const event of events){
  const [key,season,start,home,away]=event;
  const at=new Date(Date.parse(start)-90*60000).toISOString();
  if(!firstGoalPair(history,{season,start,home,away,phase},at))continue;
  teamSamples++;
  const row=make(event,at);
  if(row)samples.push(row);
  if(newsArchive.some(s=>s.key===key))continue;
  const league=id==='eng.1'?'EPL':'ph-soccer-'+openingExpansion[id].catalog;
  const archives=saved.filter(x=>x.event?.league===league&&String(x.event.providerId)===key&&
   x.event.home.id===home&&x.event.away.id===away&&Date.parse(x.event.start)===Date.parse(start)&&
   Date.parse(x.checkedAt)<Date.parse(start)&&Date.parse(x.checkedAt)>Date.parse(at)).sort((a,b)=>a.checkedAt.localeCompare(b.checkedAt));
  for(const x of archives){
   const news=currentReports([],x.updates.filter(u=>u.eventId===x.event.id),Date.parse(x.checkedAt));
   const revision=make(event,x.checkedAt,news);
   if(revision?.clubs.every(c=>c.xi==='Confirmed')){
    const sameTime=make(event,x.checkedAt);
    if(sameTime)confirmed.push({...revision,proxy:sameTime.full,source:'Formline snapshot',checked:x.checkedAt});
    break;
   }
  }
 }
 leagues[id]={name:openingExpansion[id].name,teamSamples,total:events.length,reports:style[id].length,...summary(samples.filter(x=>x.id===id))};
}
function comparison(rows){
 return {...summary(rows),proxy:metric(rows,'proxy'),vsProxy:paired(rows,'full','proxy')};
}
const by=key=>Object.fromEntries([...Map.groupBy(confirmed,x=>x[key])].map(([k,g])=>[k,comparison(g)]));
const audit=confirmed.map(({id,key,season,start,at,home,away,average,team,proxy,full,observed,source,url,checked,clubs})=>({
 id,key,season,start,at,home:clockData.names[home],away:clockData.names[away],average,team,proxy,full,observed,source,url,checked,
 matched:clubs.map(c=>c.matched)
})).sort((x,y)=>y.start.localeCompare(x.start));
if(new Set(audit.map(x=>x.id+'-'+x.key)).size!==audit.length)throw Error('Duplicate fixture');
const report={version:pressureVersion,protocol:{season:2026,minutesBefore:90,delayHours:6,window:12,minTeam:4,minReports:30},
 leagues,pooled:summary(samples),confirmed:{...comparison(confirmed),bySource:by('source'),byLeague:by('id'),bySeason:by('season'),reviewed:sheets.reviewed,excludedBeforeReplay:sheets.excluded.length,exclusions,audit}};
fs.mkdirSync('output',{recursive:true});
fs.writeFileSync('output/pressure-predictions.jsonl',[...samples,...confirmed].sort((a,b)=>a.start.localeCompare(b.start)).map(x=>JSON.stringify(x)).join('\n')+'\n');
fs.writeFileSync('dist/data/pressure-validation.json',JSON.stringify(report)+'\n');
for(const [id,v] of Object.entries({...leagues,pooled:report.pooled,confirmed:report.confirmed}))console.log(id,v.team.n,...['average','team','pace','tactics','full'].map(k=>v[k].brier?.toFixed(5)??'-'),v.vsAverage.improves,v.vsTeam.improves);

