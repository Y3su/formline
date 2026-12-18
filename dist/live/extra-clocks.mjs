import {historyIndex} from './opening-archive.mjs';
import {openingLineups} from '../core/opening-goal.mjs';
import archives from '../data/additional-clocks.json' with {type:'json'};
import {firstGoalPair} from '../core/first-goal.mjs';
import {openingMinimum} from '../core/opening-competition.mjs';
import {women} from '../core/womens-soccer.mjs';
const catalog={'esp.copa_del_rey':'119243','eng.league_cup':'119237','ned.cup':'1987921','ita.coppa_italia':'127759','eng.4':'24637','ksa.1':'16819','jpn.1':'118737','aus.1':'2905446'};
export const extraClock=id=>Object.hasOwn(archives,id);
export const extraAsOf=id=>archives[id]?.sources.map(s=>s.checkedAt).sort().at(-1);
export const extraHistory=id=>archives[id]?.rows;
export function extraForecast(event,id,at,updates=[]){
 const data=archives[id],now=Date.parse(at);
 const w=women[id],league=w?(w[1]?'ph-soccer-'+w[1].split('-')[0]:'feed-soccer-'+id):'ph-soccer-'+catalog[id];
 if(!data||event.league!==league||!event.providerId||event.providerFeed!=='soccer/'+id||!(now<Date.parse(event.start)))return null;
 const asOf=data.sources.map(s=>s.checkedAt).sort().at(-1);
 if(!(Date.parse(asOf)<=now))return null;
 const season=event.openingSeason??data.rows[0]?.[1];
 const scope=id==='uefa.wchampions'?'League phase and knockouts':undefined;
 const past=data.rows.filter(r=>Date.parse(r[2])+21600000<=now&&r[1]<=season&&r[1]>=season-(w?1:2));
 const seasons=[],rows=[];
 for(const year of [season,season-1,season-2]){
  const group=past.filter(r=>r[1]===year);
  if(group.length){seasons.push({season:year,n:group.length});rows.push(...group)}
  if(rows.length>=openingMinimum)break;
 }
 if(rows.length<openingMinimum)return null;
 const noGoals=rows.filter(r=>!r[5].length).length,average=1-noGoals/rows.length;
 const fixture={season,start:event.start,phase:'competition',home:event.home.id,away:event.away.id,neutral:event.neutral};
 let pair=firstGoalPair(past,fixture,at),support=[],sheets=[];
 if(id==='esp.copa_del_rey'){
  sheets=openingLineups(updates,at);
  if(!pair){
   const ids=[String(event.home.id),String(event.away.id)];
   // Keep the prior entirely cup-specific. Each league game contributes half weight.
   support=['esp.1','esp.2'].flatMap(code=>(historyIndex[code]??[]).filter(r=>
    r[6]==='league'&&r[1]===season&&ids.some(i=>r[3]===i||r[4]===i)&&
    Date.parse(r[2])+21600000<=now&&Date.parse(r[9]??r[8])<=now
   ).map(r=>{const row=r.slice();row[6]='competition';return row}));
   pair=firstGoalPair(past,fixture,at,support);
  }
 }
 const domestic=pair?.clubs.some(c=>c.supplemental);
 const confirmed=sheets.length===2&&sheets.every(Boolean);
 return {id,at,asOf,seasons,sample:rows.length,noGoals,average,phase:'competition',sheets,stage:confirmed?'confirmed':'provisional',support:domestic?support:undefined,
  kind:pair?'matchup':'average',pair,yes:pair?.yes??average,limited:!pair,scope,method:(domestic?'Cup + domestic history · Experimental':pair?'Team matchup · Experimental':'Competition average')+(scope?' · '+scope:''),
  version:'scoreboard-seconds-1',extra:true};
}
