import archives from '../data/additional-clocks.json' with {type:'json'};
import {firstGoalPair} from '../core/first-goal.mjs';
import {openingMinimum} from '../core/opening-competition.mjs';
import {women} from '../core/womens-soccer.mjs';
const catalog={'esp.copa_del_rey':'119243','eng.league_cup':'119237','ned.cup':'1987921','ita.coppa_italia':'127759','eng.4':'24637','ksa.1':'16819','jpn.1':'118737','aus.1':'2905446'};
export const extraClock=id=>Object.hasOwn(archives,id);
export const extraHistory=id=>archives[id]?.rows;
export function extraForecast(event,id,at){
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
 const pair=firstGoalPair(past,{season,start:event.start,phase:'competition',home:event.home.id,away:event.away.id,neutral:event.neutral},at);
 return {id,at,asOf,seasons,sample:rows.length,noGoals,average,phase:'competition',sheets:[],stage:'provisional',
  kind:pair?'matchup':'average',pair,yes:pair?.yes??average,limited:!pair,scope,method:(pair?'Team matchup · Experimental':'Competition average')+(scope?' · '+scope:''),
  version:'scoreboard-seconds-1',extra:true};
}
