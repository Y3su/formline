import {openingSample,openingMinimum} from './opening-competition.mjs';
import {DAYS,HOURS} from './math.mjs';

export const firstGoalVersion='first-goal-pair-v2';
export const settings={minClub:4,priorMatches:36,halfLifeDays:180,oppositeVenue:0.65,delayHours:6,maxHistoryDays:540};
// Three mutually exclusive outcomes. A tie in clock precision divides credit,
// never the match count. Minute markers stay in their own competition index.
function outcome(row){
 const goals=row[5];
 if(!goals.length)return [0,0,1];
 const first=Math.min(...goals.map(g=>g[1]));
 const sides=new Set(goals.filter(g=>g[1]===first).map(g=>g[0]));
 return [Number(sides.has(row[3]))/sides.size,Number(sides.has(row[4]))/sides.size,0];
}
export function minuteIndex(rows,maxMinute=5){
 return rows.filter(r=>Array.isArray(r[6])).map(([key,season,start,h,a,,goals])=>
  [key,parseInt(season),start,h,a,goals.filter(g=>g[1]<=maxMinute),'league']);
}
export function firstGoalPair(history,{season,phase,home,away,start,neutral=false},at,support=[]){
 const cutoff=Date.parse(at),kickoff=Date.parse(start);
 if(!(cutoff<kickoff)||!home||!away||String(home)===String(away)||!phase)return null;
 const ids=[String(home),String(away)];
 const {rows}=openingSample(history,season,phase,at);
 if(rows.length<openingMinimum)return null;
 const prior=[0,0,0];
 for(const r of rows)outcome(r).forEach((value,i)=>prior[i]+=value);
 if(neutral)prior[0]=prior[1]=(prior[0]+prior[1])/2;
 const clubs=ids.map(()=>({n:0,previous:0,scoredFirst:0,concededFirst:0,weight:0,
   counts:prior.map(x=>settings.priorMatches*x/rows.length)}));
 const domestic=new Set(support);
 for(const r of [...history,...support]){
  if(r[6]!==phase||![season,season-1].includes(r[1])||!Array.isArray(r[5]))continue;
  const end=Date.parse(r[2]);
  if(!(end+settings.delayHours*HOURS<=cutoff)||kickoff-end>settings.maxHistoryDays*DAYS||
    (r[9]&&!(Date.parse(r[9])<=cutoff)))continue;
  const venues=ids.map(id=>r[3]===id?0:r[4]===id?1:-1);
  if(venues.every(v=>v<0))continue;
  const result=outcome(r);
  const shared=venues.every(v=>v>=0);
  venues.forEach((venue,side)=>{
   if(venue<0)return;
   const c=clubs[side];
   const w=(domestic.has(r)?0.5:1)*(shared ? 0.5 : 1)*(neutral||venue===side?1:settings.oppositeVenue)*
     2**(-(kickoff-end)/(settings.halfLifeDays*DAYS));
   c.n++;c.weight+=w;
   if(domestic.has(r))c.supplemental=(c.supplemental??0)+1;
   c.previous+=Number(r[1]!==season);
   c.scoredFirst+=result[venue];c.concededFirst+=result[1-venue];
   c.counts[side]+=w*result[venue];
   c.counts[1-side]+=w*result[1-venue];
   c.counts[2]+=w*result[2];
  });
 }
 if(clubs.some(c=>c.n<settings.minClub))return null;
 // Pool attack and opposing defence by geometric mean. Normalising the
 // three scores also accounts for matches in which neither side scored.
 const raw=prior.map((_,i)=>Math.sqrt(clubs[0].counts[i]*clubs[1].counts[i]));
 const total=raw.reduce((a,b)=>a+b);
 const [homeFirst,awayFirst]=raw.map(x=>x/total);
 return {version:firstGoalVersion,homeFirst,awayFirst,yes:homeFirst+awayFirst,
  average:(prior[0]+prior[1])/rows.length,clubs:clubs.map(({counts,...club})=>club)};
}
