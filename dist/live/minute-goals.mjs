import {firstGoalPair,minuteIndex,firstGoalVersion} from '../core/first-goal.mjs';
import archive from '../data/minute-archive.json' with {type:'json'};
import {minuteTeam} from '../catalog/fotmob.mjs';
import {resultFeeds} from '../catalog/lower-results.mjs';
import {openingSeason,openingMinimum} from '../core/opening-competition.mjs';

export const minuteChecks=new Map();
export function minuteLeague(event,id){
 const spec=resultFeeds[id];
 return !!spec&&Object.hasOwn(archive,id)&&event.sport==='soccer'&&event.providerFeed==='soccer/'+id&&
  event.league===(spec.catalog?'ph-soccer-'+spec.catalog:'feed-soccer-'+id)&&/^(eg|bl3|as|stv|fm)-/.test(event.providerId);
}
export function minuteRows(id,at){
 const check=minuteChecks.get(id),rows=new Map();
 const limit=Date.parse(at);
 for(const r of [...archive[id].rows,...Object.values(check?.records??{})]){
  if(Date.parse(r[2])+21600000<=limit&&Date.parse(r[7])<=limit)rows.set(r[0],r);
 }
 return [...rows.values()].sort((a,b)=>b[2].localeCompare(a[2]));
}
export function minuteHistory(id,event,previous,at){
 const season=openingSeason(event.start)-Number(previous);
 const eligible=minuteRows(id,at).filter(r=>parseInt(r[1])===season);
 const names={...archive[id].teams,...minuteChecks.get(id)?.names};
 const clubs=[event.home,event.away].map(t=>{
  const team=minuteTeam(id,t.id);
  const games=eligible.filter(r=>r[6]&&(r[3]===team||r[4]===team));
  return {team,name:t.name,games};
 });
 return {season,clubs,names,previousAvailable:archive[id].rows.some(r=>parseInt(r[1])===openingSeason(event.start)-1)};
}
export function precisionRows(id,at){
 const year=openingSeason(at),all=minuteRows(id,at).filter(r=>[year,year-1].includes(parseInt(r[1])));
 const exact=all.filter(r=>Array.isArray(r[8])||r[5]==='0 - 0');
 if(exact.length<openingMinimum||exact.length<.9*all.length||exact.filter(r=>r[5]!=='0 - 0').length<50)return [];
 return exact.map(r=>[r[0],parseInt(r[1]),r[2],r[3],r[4],r[8]??[],'league','https://www.fotmob.com/match/'+r[0],r[7],r[7]]);
}
export function minuteForecast(event,id,at){
 if(!minuteLeague(event,id)||!(Date.parse(at)<Date.parse(event.start)))return null;
 const year=openingSeason(event.start),all=minuteRows(id,at);
 const current=all.filter(r=>parseInt(r[1])===year);
 const previous=current.filter(r=>r[6]).length<openingMinimum?all.filter(r=>parseInt(r[1])===year-1):[];
 const selected=[...current,...previous],rows=selected.filter(r=>r[6]),sample=rows.length;
 const asOf=rows.map(r=>r[7]).sort().at(-1);
 const scope={id,at,sample,asOf,missing:selected.length-sample,previous:previous.filter(r=>r[6]).length,version:'minute-v1'};
 if(sample<openingMinimum||sample<.9*selected.length)return {...scope,kind:'minute-gap'};
 // The same match may have several goals. Count the match once at each boundary.
 const scored=rows.filter(r=>r[6].length).length;
 const certain=rows.filter(r=>r[6].some(g=>g[1]<5)).length;
 const fixture={home:minuteTeam(id,event.home.id),away:minuteTeam(id,event.away.id),season:year,
  phase:'league',start:event.start,neutral:event.neutral};
 const exact=precisionRows(id,at);
 if(fixture.home&&fixture.away&&fixture.home!==fixture.away&&exact.length){
  const team=firstGoalPair(exact,fixture,at);
  const noGoals=exact.filter(r=>!r[5].length).length,average=1-noGoals/exact.length;
  return {...scope,phase:'league',kind:team?'matchup':'average',sample:exact.length,version:'fotmob-elapsed-v1',
   sheets:[],stage:'provisional',pair:team,yes:team?.yes??average,average,noGoals,method:'Verified elapsed time',exactFotmob:true};
 }
 const pair=firstGoalPair(minuteIndex(all),fixture,at);
 const strict=pair&&firstGoalPair(minuteIndex(all,4),fixture,at);
 return {...scope,kind:'minute',pair,yes:pair?.yes??scored/sample,lower:strict?.yes??certain/sample,
  average:scored/sample,ambiguous:scored-certain,version:firstGoalVersion,
  noGoals:sample-scored,stage:'provisional',method:pair?'Team matchup · Experimental':'Competition average by reported minute'};
}
export function refreshMinutes(id,changed){
 const saved=minuteChecks.get(id);
 if(saved?.pending||Date.now()-saved?.requestedAt<1800000)return;
 const check={...saved,requestedAt:Date.now(),pending:true};
 minuteChecks.set(id,check);
 fetch('./api/soccer-opening/'+id,{cache:'no-store'}).then(async r=>{
  if(!r.ok)throw Error();
  const update=await r.json();
  if(!update.attemptedAt)throw Error();
  Object.assign(check,update);
 }).catch(()=>{check.error='FotMob check failed.';check.attemptedAt=new Date().toISOString()})
 .finally(()=>{check.pending=false;changed()});
}
